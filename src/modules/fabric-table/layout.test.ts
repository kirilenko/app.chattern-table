import { describe, expect, it } from 'vitest'

import {
  addObject,
  type CellObject,
  cellRange,
  createTable,
  mergeCells,
  setStyle,
  setText,
  type TableData,
} from '@/modules/table-model'

import {
  CELL_PADDING,
  FIT_MAX_COLUMN_WIDTH,
  OBJECT_GAP,
  OBJECT_MAX_HEIGHT,
} from './constants'
import {
  columnAt,
  computeLayout,
  findCellLayout,
  fitColumnWidth,
  type Measure,
  rowAt,
} from './layout'

const LINE = 20
/** Fake measure: every `\n`-separated line is 20px, objects report their own width/height. */
const measure: Measure = {
  object: (object) => ({
    height: Number(object.height),
    width: Number(object.width),
  }),
  text: (text) => text.split('\n').length * LINE,
}

const shape = (width: number, height: number): CellObject => ({
  height,
  type: 'rect',
  width,
})

const table = (rows = 2, cols = 2): TableData =>
  createTable(rows, cols, { columnWidth: 100, rowHeight: 40 })

describe('computeLayout', () => {
  it('uses column widths and min row heights for an empty table', () => {
    const layout = computeLayout(table(), measure)
    expect(layout.colX).toEqual([0, 100, 200])
    expect(layout.rowY).toEqual([0, 40, 80])
    expect(layout.width).toBe(200)
    expect(layout.height).toBe(80)
    expect(layout.cells).toHaveLength(4)
  })

  it('grows a row to fit wrapped text', () => {
    const data = setText(table(), { col: 1, row: 0 }, 'a\nb\nc')
    const layout = computeLayout(data, measure)
    expect(layout.rowY[1]).toBe(3 * LINE + 2 * CELL_PADDING)
  })

  it('adds missing height of a vertical merge to its last row', () => {
    let data = setText(table(3, 1), { col: 0, row: 0 }, 'a\nb\nc\nd\ne')
    data = mergeCells(data, cellRange({ col: 0, row: 0 }, { col: 0, row: 1 }))
    const layout = computeLayout(data, measure)
    const needed = 5 * LINE + 2 * CELL_PADDING
    expect(layout.rowY[1]).toBe(40)
    expect(layout.rowY[2]).toBe(needed)
    expect(layout.cells.map((cell) => cell.address)).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 2 },
    ])
  })

  it('aligns text vertically inside the cell', () => {
    let data = setText(table(1, 2), { col: 0, row: 0 }, 'a\nb\nc')
    data = setText(data, { col: 1, row: 0 }, 'x')
    data = setStyle(data, cellRange({ col: 1, row: 0 }), { valign: 'bottom' })
    const layout = computeLayout(data, measure)
    const cell = findCellLayout(layout, { col: 1, row: 0 })!
    expect(cell.text!.y + cell.text!.height).toBe(
      cell.box.height - CELL_PADDING,
    )
  })

  describe('objects', () => {
    it('scales an object down to the content width', () => {
      const data = addObject(table(1, 1), { col: 0, row: 0 }, shape(300, 60))
      const [slot] = computeLayout(data, measure).cells[0]!.objects
      const contentWidth = 100 - 2 * CELL_PADDING
      expect(slot!.scale).toBeCloseTo(contentWidth / 300)
      expect(slot!.width).toBeCloseTo(contentWidth)
    })

    it('limits the height of a tall object', () => {
      const data = addObject(
        createTable(1, 1, { columnWidth: 1000 }),
        { col: 0, row: 0 },
        shape(100, 1000),
      )
      const [slot] = computeLayout(data, measure).cells[0]!.objects
      expect(slot!.height).toBeCloseTo(OBJECT_MAX_HEIGHT)
    })

    it('flows objects in a row and wraps them, text goes below', () => {
      let data = createTable(1, 1, { columnWidth: 100 + 2 * CELL_PADDING })
      for (let i = 0; i < 3; i++)
        data = addObject(data, { col: 0, row: 0 }, shape(40, 30))
      data = setText(data, { col: 0, row: 0 }, 'caption')
      const cell = computeLayout(data, measure).cells[0]!
      const [a, b, c] = cell.objects
      expect(b!.x - a!.x).toBe(40 + OBJECT_GAP)
      expect(b!.y).toBe(a!.y)
      expect(c!.x).toBe(a!.x)
      expect(c!.y).toBe(a!.y + 30 + OBJECT_GAP)
      expect(cell.text!.y).toBe(c!.y + 30 + OBJECT_GAP)
    })

    it('centers an object line with align = center', () => {
      let data = addObject(table(1, 1), { col: 0, row: 0 }, shape(20, 20))
      data = setStyle(data, cellRange({ col: 0, row: 0 }), { align: 'center' })
      const [slot] = computeLayout(data, measure).cells[0]!.objects
      expect(slot!.x + slot!.width / 2).toBe(50)
    })
  })
})

describe('hit-test helpers', () => {
  const layout = computeLayout(table(), measure)

  it('finds the column and row under a point', () => {
    expect(columnAt(layout, 0)).toBe(0)
    expect(columnAt(layout, 150)).toBe(1)
    expect(columnAt(layout, 200)).toBe(1)
    expect(rowAt(layout, 79)).toBe(1)
  })

  it('returns -1 outside the table', () => {
    expect(columnAt(layout, -1)).toBe(-1)
    expect(rowAt(layout, 81)).toBe(-1)
  })
})

describe('fitColumnWidth', () => {
  /** Fake text width: 10px per character of the longest line. */
  const textWidth = (text: string) =>
    Math.max(...text.split('\n').map((line) => line.length)) * 10

  it('fits the longest text line, without wrapping', () => {
    let data = setText(table(2, 1), { col: 0, row: 0 }, 'abc\nabcdef')
    data = setText(data, { col: 0, row: 1 }, 'ab')
    expect(fitColumnWidth(data, 0, measure, textWidth)).toBe(
      60 + 2 * CELL_PADDING + 1,
    )
  })

  it('fits objects in one row, at their in-cell size', () => {
    let data = addObject(table(1, 1), { col: 0, row: 0 }, shape(40, 30))
    data = addObject(data, { col: 0, row: 0 }, shape(40, 2 * OBJECT_MAX_HEIGHT))
    // The tall one is shown at half size: 20px wide.
    expect(fitColumnWidth(data, 0, measure, textWidth)).toBe(
      40 + OBJECT_GAP + 20 + 2 * CELL_PADDING + 1,
    )
  })

  it('skips merges spanning several columns and returns null for an empty column', () => {
    let data = setText(table(1, 2), { col: 0, row: 0 }, 'a long merged title')
    data = mergeCells(data, cellRange({ col: 0, row: 0 }, { col: 1, row: 0 }))
    expect(fitColumnWidth(data, 0, measure, textWidth)).toBeNull()
  })

  it('never goes wider than the limit', () => {
    const data = setText(table(1, 1), { col: 0, row: 0 }, 'x'.repeat(200))
    expect(fitColumnWidth(data, 0, measure, textWidth)).toBe(
      FIT_MAX_COLUMN_WIDTH,
    )
  })
})
