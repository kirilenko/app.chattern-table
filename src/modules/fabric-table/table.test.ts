import { fabric } from 'fabric'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import {
  addObject,
  cellRange,
  createTable,
  mergeCells,
  setText,
  type TableData,
} from '@/modules/table-model'

import { registerTable, type SerializedTable, Table } from './table'

beforeAll(registerTable)

const sample = (): TableData => {
  let data = createTable(2, 3, { columnWidth: 100, rowHeight: 40 })
  data = setText(data, { col: 0, row: 0 }, 'x')
  data = mergeCells(data, cellRange({ col: 1, row: 0 }, { col: 2, row: 1 }))
  return addObject(
    data,
    { col: 1, row: 0 },
    new fabric.Rect({ height: 20, width: 20 }).toObject() as never,
  )
}

const loadInto = (canvas: fabric.StaticCanvas, json: object) =>
  new Promise<void>((resolve) => canvas.loadFromJSON(json, resolve))

describe('Table', () => {
  it('sizes itself from the layout', () => {
    const table = new Table({ left: 10, model: sample(), top: 20 })
    expect(table.width).toBe(300)
    expect(table.height).toBe(80)
    expect(table.left).toBe(10)
  })

  it('scales by a corner control like any fabric object', () => {
    // fabric's controls call toLocalPoint(point, originX, originY): the table must not shadow it.
    const canvas = new fabric.Canvas(document.createElement('canvas'), {
      height: 800,
      width: 800,
    })
    const table = new Table({
      left: 100,
      model: sample(),
      scaleX: 1.5,
      scaleY: 1.5,
      top: 100,
    })
    canvas.add(table)
    const transform = {
      corner: 'br',
      original: { scaleX: 1.5, scaleY: 1.5 },
      originX: 'left',
      originY: 'top',
      signX: 1,
      signY: 1,
      target: table,
    } as unknown as fabric.Transform
    // Not in @types/fabric: the action handler behind the corner controls.
    const { controlsUtils } = fabric as unknown as {
      controlsUtils: {
        scalingEqually: (
          event: MouseEvent,
          transform: fabric.Transform,
          x: number,
          y: number,
        ) => boolean
      }
    }
    const scaleTo = (x: number, y: number) =>
      controlsUtils.scalingEqually(new MouseEvent('mousemove'), transform, x, y)
    // 300 × 80 at scale 1.5: the corner is at (550, 220); dragging it to (700, 260) makes scale 2.
    scaleTo(700, 260)
    expect(table.scaleX).toBeCloseTo(2, 2)
    scaleTo(700, 260)
    expect(table.scaleX).toBeCloseTo(2, 2)
    expect(table.left).toBe(100)
    expect(table.top).toBe(100)
    expect(table.flipX).toBe(false)
    // Past the opposite corner: no mirrored table.
    scaleTo(50, 50)
    expect(table.flipX).toBe(false)
    expect(table.flipY).toBe(false)
  })

  it('round-trips through canvas.toJSON / loadFromJSON like any object', async () => {
    const canvas = new fabric.StaticCanvas(null, { height: 400, width: 400 })
    const table = new Table({ left: 10, model: sample(), top: 20 })
    canvas.add(table)
    const json = JSON.parse(JSON.stringify(canvas.toJSON())) as {
      objects: SerializedTable[]
    }
    expect(json.objects[0]?.type).toBe('table')
    expect(json.objects[0]).not.toHaveProperty('selection')

    const target = new fabric.StaticCanvas(null, { height: 400, width: 400 })
    await loadInto(target, json)
    const [loaded] = target.getObjects()
    expect(loaded).toBeInstanceOf(Table)
    expect((loaded as Table).model).toEqual(table.model)
    expect((loaded as Table).tableId).toBe(table.tableId)
    expect(loaded!.left).toBe(10)
  })

  it('clones with its own id-independent copy of the data', () => {
    const table = new Table({ model: sample() })
    let clone: Table | undefined
    table.clone((copy: Table) => (clone = copy))
    expect(clone).toBeInstanceOf(Table)
    expect(clone?.model).toEqual(table.model)
  })

  it('finds the cell under a scene point, also when rotated and scaled', () => {
    const table = new Table({ left: 100, model: sample(), top: 100 })
    expect(table.cellAt(new fabric.Point(150, 110))).toEqual({ col: 0, row: 0 })
    // Inside the 2×2 merge, bottom-right part → its top-left cell.
    expect(table.cellAt(new fabric.Point(380, 170))).toEqual({ col: 1, row: 0 })
    expect(table.cellAt(new fabric.Point(50, 50))).toBeNull()

    table.set({ angle: 90, scaleX: 2, scaleY: 2 })
    table.setCoords()
    // Rotated 90° around the top-left corner: x of the table goes down the screen, y goes left.
    expect(table.cellAt(new fabric.Point(100 - 10, 100 + 2 * 50))).toEqual({
      col: 0,
      row: 0,
    })
  })

  it('grows when the data changes and keeps the top-left corner', () => {
    const table = new Table({ left: 10, model: sample(), top: 20 })
    table.setModel(setText(table.model, { col: 0, row: 1 }, 'a\nb\nc\nd'))
    expect(table.height).toBeGreaterThan(80)
    expect(table.left).toBe(10)
    expect(table.top).toBe(20)
  })

  it('renders texts, cell objects and selection without touching the canvas object list', () => {
    const canvas = new fabric.StaticCanvas(null, { height: 400, width: 400 })
    const table = new Table({ model: sample(), objectCaching: false })
    canvas.add(table)
    table.setSelection({
      cursor: { col: 0, row: 0 },
      range: cellRange({ col: 0, row: 0 }, { col: 2, row: 1 }),
    })
    const strokeRect = vi.spyOn(canvas.getContext(), 'strokeRect')
    canvas.renderAll()
    expect(strokeRect).toHaveBeenCalled()
    expect(canvas.getObjects()).toHaveLength(1)
  })
})

describe('long words', () => {
  it('a word longer than the cell is broken by letters, not drawn into the next cell', () => {
    let model = createTable(1, 2, { columnWidth: 80, rowHeight: 40 })
    model = setText(model, { col: 0, row: 0 }, 'Супердлинноеслово')
    const table = new Table({ model })
    const text = table.tableLayout.cells[0]!.text!
    expect(text.height).toBeGreaterThan(30)
    // Grows down, not sideways.
    expect(table.width).toBe(160)
  })
})
