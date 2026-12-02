import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cellRange,
  createTable,
  getCell,
  mergeCells,
  setColumnWidth,
  setText,
  type TableData,
} from '@/modules/table-model'

import { Table } from './table'
import { TableController } from './table-controller'

// 3×3 table, 100×40 cells, top-left at (0, 0); cells (0,1)-(1,2) merged.
const model = (): TableData =>
  mergeCells(
    createTable(3, 3, { columnWidth: 100, rowHeight: 40 }),
    cellRange({ col: 1, row: 0 }, { col: 2, row: 1 }),
  )

/** Center of cell (row, col) in scene coordinates. */
const cellPoint = (row: number, col: number) =>
  new fabric.Point(col * 100 + 50, row * 40 + 20)

let canvas: fabric.Canvas
let controller: TableController
let table: Table
let other: Table

const down = (
  target: fabric.Object | undefined,
  point: fabric.Point,
  shiftKey = false,
) =>
  canvas.fire('mouse:down', {
    absolutePointer: point,
    e: new MouseEvent('mousedown', { shiftKey }),
    pointer: point,
    target,
  })

const moveTo = (point: fabric.Point) =>
  canvas.fire('mouse:move', {
    absolutePointer: point,
    e: new MouseEvent('mousemove'),
    pointer: point,
    target: table,
  })

const key = (name: string, shiftKey = false) =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey }))

const doubleTap = (target: Table, point: fabric.Point) => {
  down(target, point)
  canvas.fire('mouse:up', {})
  down(target, point)
  canvas.fire('mouse:up', {})
}

beforeEach(() => {
  canvas = new fabric.Canvas(document.createElement('canvas'), {
    height: 600,
    width: 800,
  })
  table = new Table({ left: 0, model: model(), top: 0 })
  other = new Table({ left: 400, model: createTable(2, 2), top: 300 })
  canvas.add(table, other)
  controller = new TableController(canvas)
})

afterEach(() => {
  controller.dispose()
  canvas.dispose()
})

describe('entering and leaving table mode', () => {
  it('a single click only selects the table as an object', () => {
    down(table, cellPoint(2, 0))
    expect(controller.state.table).toBeNull()
    expect(table.selection).toBeNull()
  })

  it('a double click / double tap enters table mode at the cell under the pointer', () => {
    const listener = vi.fn()
    controller.subscribe(listener)
    doubleTap(table, cellPoint(2, 0))
    expect(controller.state.table).toBe(table)
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    expect(table.lockMovementX).toBe(true)
    expect(table.hasControls).toBe(false)
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ editing: false, table }),
    )
  })

  it('Esc leaves table mode, the table stays selected and movable', () => {
    doubleTap(table, cellPoint(0, 0))
    key('Escape')
    expect(controller.state.table).toBeNull()
    expect(table.selection).toBeNull()
    expect(table.lockMovementX).toBe(false)
    expect(table.hasControls).toBe(true)
    expect(canvas.getActiveObject()).toBe(table)
  })

  it('a click on empty board or another object leaves table mode', () => {
    doubleTap(table, cellPoint(0, 0))
    down(undefined, new fabric.Point(700, 50))
    expect(controller.state.table).toBeNull()
  })

  it('only one table is in table mode at a time', () => {
    doubleTap(table, cellPoint(0, 0))
    doubleTap(other, new fabric.Point(450, 320))
    expect(controller.state.table).toBe(other)
    expect(table.selection).toBeNull()
    expect(other.selection?.cursor).toEqual({ col: 0, row: 0 })
  })

  it('removing the table leaves table mode', () => {
    doubleTap(table, cellPoint(0, 0))
    canvas.remove(table)
    expect(controller.state.table).toBeNull()
  })
})

describe('in table mode', () => {
  beforeEach(() => doubleTap(table, cellPoint(0, 0)))

  it('arrows move the cursor and jump over merged cells', () => {
    key('ArrowRight')
    expect(table.selection?.cursor).toEqual({ col: 1, row: 0 })
    key('ArrowDown')
    expect(table.selection?.cursor).toEqual({ col: 1, row: 2 })
  })

  it('Shift+arrows extend the range, expanded to whole merges', () => {
    key('ArrowDown', true)
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 0 }, { col: 0, row: 1 }),
    )
    key('ArrowRight', true)
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 0 }, { col: 2, row: 1 }),
    )
    expect(table.selection?.cursor).toEqual({ col: 0, row: 0 })
  })

  it('Tab goes right and wraps, skipping covered cells', () => {
    key('Tab')
    expect(table.selection?.cursor).toEqual({ col: 1, row: 0 })
    key('Tab')
    expect(table.selection?.cursor).toEqual({ col: 0, row: 1 })
    key('Tab', true)
    expect(table.selection?.cursor).toEqual({ col: 1, row: 0 })
  })

  it('click moves the cursor, Shift+click extends, drag selects a range', () => {
    down(table, cellPoint(2, 2))
    expect(table.selection?.cursor).toEqual({ col: 2, row: 2 })
    down(table, cellPoint(2, 0), true)
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 2 }, { col: 2, row: 2 }),
    )
    canvas.fire('mouse:up', {})

    down(table, cellPoint(2, 0))
    moveTo(cellPoint(1, 0))
    canvas.fire('mouse:up', {})
    moveTo(cellPoint(0, 0))
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 1 }, { col: 0, row: 2 }),
    )
  })

  it('ignores keys typed into inputs', () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowRight' }),
    )
    expect(table.selection?.cursor).toEqual({ col: 0, row: 0 })
    input.remove()
  })
})

/** The hidden textarea fabric types into while a cell is edited. */
const textarea = () => {
  const element = document.querySelector('textarea')
  if (!element) throw new Error('no editor textarea')
  return element
}

/** Types like the browser does: change the textarea value, then fire `input`. */
const type = (text: string) => {
  const element = textarea()
  element.value = element.value.slice(0, element.selectionStart) + text
  element.selectionStart = element.selectionEnd = element.value.length
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

const editorKey = (name: string, init: KeyboardEventInit = {}) =>
  textarea().dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, key: name, ...init }),
  )

const textOf = (row: number, col: number) =>
  getCell(table.model, { col, row }).text

describe('editing a cell', () => {
  let modified: ReturnType<typeof vi.fn<(opt: fabric.IEvent) => void>>

  beforeEach(() => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'old'))
    doubleTap(table, cellPoint(2, 0))
    modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
  })

  it('Enter starts editing with the caret at the end, Enter saves and stays on the cell', () => {
    key('Enter')
    expect(controller.state.editing).toBe(true)
    type('er')
    expect(textOf(2, 0)).toBe('older')
    editorKey('Enter')
    expect(controller.state.editing).toBe(false)
    expect(controller.state.table).toBe(table)
    expect(textOf(2, 0)).toBe('older')
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    expect(modified).toHaveBeenCalledTimes(1)
  })

  it('typing a letter replaces the content (Excel behaviour)', () => {
    key('n')
    expect(textOf(2, 0)).toBe('n')
    type('ew')
    editorKey('Escape')
    expect(textOf(2, 0)).toBe('new')
    expect(controller.state.table).toBe(table)
  })

  it('Esc keeps the text too', () => {
    key('F2')
    type('!')
    editorKey('Escape')
    expect(textOf(2, 0)).toBe('old!')
  })

  it('the row grows while typing several lines', () => {
    const before = table.height!
    key('Enter')
    editorKey('Enter', { altKey: true })
    type('second line')
    expect(textOf(2, 0)).toBe('old\nsecond line')
    expect(table.height).toBeGreaterThan(before)
  })

  it('Shift+Enter is left to the textarea (new line), it does not finish editing', () => {
    key('Enter')
    editorKey('Enter', { shiftKey: true })
    expect(controller.state.editing).toBe(true)
  })

  it('Tab saves and moves right; in the last cell it adds a row', () => {
    key('Enter')
    editorKey('Tab')
    expect(controller.state.editing).toBe(false)
    expect(table.selection?.cursor).toEqual({ col: 1, row: 2 })

    key('ArrowRight')
    key('Enter')
    editorKey('Tab')
    expect(table.model.rows).toHaveLength(4)
    expect(table.selection?.cursor).toEqual({ col: 0, row: 3 })
  })

  it('a click on empty board saves the text and leaves table mode', () => {
    key('Enter')
    type('?')
    down(undefined, new fabric.Point(700, 50))
    expect(textOf(2, 0)).toBe('old?')
    expect(controller.state).toMatchObject({ editing: false, table: null })
    expect(table.editingCell).toBeNull()
  })

  it('leaving the page saves the text being typed', () => {
    key('Enter')
    type('!')
    window.dispatchEvent(new Event('pagehide'))
    expect(controller.state.editing).toBe(false)
    expect(textOf(2, 0)).toBe('old!')
    expect(modified).toHaveBeenCalledTimes(1)
  })

  it('a double click on the cursor cell starts editing', () => {
    down(table, cellPoint(2, 0))
    canvas.fire('mouse:up', {})
    down(table, cellPoint(2, 0))
    expect(controller.state.editing).toBe(true)
  })

  it('Delete clears the selected range in one step', () => {
    key('ArrowUp', true)
    key('Delete')
    expect(textOf(2, 0)).toBe('')
    expect(modified).toHaveBeenCalledTimes(1)
  })

  it('the edited cell text is hidden from the table while the editor draws it', () => {
    key('Enter')
    expect(table.editingCell).toEqual({ col: 0, row: 2 })
    editorKey('Enter')
    expect(table.editingCell).toBeNull()
  })
})

describe('toolbar actions', () => {
  beforeEach(() => doubleTap(table, cellPoint(2, 0)))

  it('insert row above/below and column left/right move the cursor to the new line', () => {
    controller.insertRow('above')
    expect(table.model.rows).toHaveLength(4)
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    controller.insertRow('below')
    expect(table.selection?.cursor).toEqual({ col: 0, row: 3 })
    controller.insertColumn('right')
    expect(table.model.columns).toHaveLength(4)
    expect(table.selection?.cursor).toEqual({ col: 1, row: 3 })
  })

  it('deletes the rows and columns of the selection, never the last one', () => {
    key('ArrowUp', true)
    controller.deleteRows()
    expect(table.model.rows).toHaveLength(1)
    controller.deleteRows()
    expect(table.model.rows).toHaveLength(1)
    controller.deleteColumns()
    expect(table.model.columns).toHaveLength(2)
  })

  it('aligns the whole selection and keeps it', () => {
    key('ArrowRight', true)
    controller.setStyle({ align: 'center' })
    expect(getCell(table.model, { col: 0, row: 2 }).align).toBe('center')
    expect(getCell(table.model, { col: 1, row: 2 }).align).toBe('center')
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 2 }, { col: 1, row: 2 }),
    )
  })

  it('merges and unmerges the selection', () => {
    key('ArrowRight', true)
    controller.merge()
    expect(table.model.merges).toContainEqual(
      cellRange({ col: 0, row: 2 }, { col: 1, row: 2 }),
    )
    controller.unmerge()
    expect(table.model.merges).toHaveLength(1)
  })

  it('every action is one object:modified and notifies the UI', () => {
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    const listener = vi.fn()
    canvas.on('object:modified', modified)
    controller.subscribe(listener)
    controller.insertRow('below')
    expect(modified).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenLastCalledWith(
      expect.objectContaining({ model: table.model, table }),
    )
  })
})

describe('"+" handles and column resize', () => {
  beforeEach(() => doubleTap(table, cellPoint(2, 0)))

  const up = () => canvas.fire('mouse:up', {})
  const hover = (point: fabric.Point) =>
    canvas.fire('mouse:move', {
      absolutePointer: point,
      e: new MouseEvent('mousemove'),
    })

  it('highlights the "+" under the pointer', () => {
    hover(new fabric.Point(100, -14))
    expect(table.insertHover).toEqual({ axis: 'col', index: 1 })
    hover(new fabric.Point(-14, 80))
    expect(table.insertHover).toEqual({ axis: 'row', index: 2 })
    hover(new fabric.Point(250, 250))
    expect(table.insertHover).toBeNull()
  })

  it('a click on a "+" above a border inserts a column there, left of the table a row', () => {
    down(undefined, new fabric.Point(100, -14))
    expect(table.model.columns).toHaveLength(4)
    expect(table.selection?.cursor).toEqual({ col: 1, row: 2 })
    expect(controller.state.table).toBe(table)
    expect(canvas.getActiveObject()).toBe(table)

    down(undefined, new fabric.Point(-14, 120))
    expect(table.model.rows).toHaveLength(4)
    expect(table.selection?.cursor).toEqual({ col: 1, row: 3 })
  })

  it('"+" at the outer edges appends', () => {
    down(undefined, new fabric.Point(300, -14))
    expect(table.model.columns).toHaveLength(4)
    expect(table.selection?.cursor.col).toBe(3)
  })

  it('dragging a column border resizes the column live, one undo step on release', () => {
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    down(table, new fabric.Point(101, 100))
    moveTo(new fabric.Point(161, 100))
    expect(table.model.columns[0]?.width).toBe(160)
    expect(table.width).toBe(360)
    expect(modified).not.toHaveBeenCalled()
    up()
    expect(modified).toHaveBeenCalledTimes(1)
    // The cell under the border was not selected by the drag.
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
  })

  it('dragging a row border sets the row height live, one undo step on release', () => {
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    down(table, new fabric.Point(50, 41))
    moveTo(new fabric.Point(50, 101))
    expect(table.model.rows[0]?.minHeight).toBe(100)
    expect(table.height).toBe(180)
    expect(modified).not.toHaveBeenCalled()
    up()
    expect(modified).toHaveBeenCalledTimes(1)
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
  })

  it('a row never gets shorter than its content', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'a\nb\nc\nd'))
    const contentHeight =
      table.tableLayout.rowY[3]! - table.tableLayout.rowY[2]!
    expect(contentHeight).toBeGreaterThan(40)
    const bottom = table.tableLayout.rowY[3]!
    down(table, new fabric.Point(50, bottom))
    moveTo(new fabric.Point(50, bottom - 60))
    up()
    expect(table.tableLayout.rowY[3]! - table.tableLayout.rowY[2]!).toBe(
      contentHeight,
    )
  })

  it('dragging starts from the drawn height, so a tall row does not jump', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'a\nb\nc\nd'))
    const top = table.tableLayout.rowY[2]!
    const bottom = table.tableLayout.rowY[3]!
    down(table, new fabric.Point(50, bottom))
    moveTo(new fabric.Point(50, bottom + 10))
    // Sizes are stored in whole pixels.
    expect(table.tableLayout.rowY[3]! - top).toBeCloseTo(bottom - top + 10, 0)
    up()
  })

  const doubleClick = (point: fabric.Point) => {
    down(table, point)
    up()
    down(table, point)
    up()
  }

  it('double click on a column border fits the column to its widest cell', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'hi'))
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    doubleClick(new fabric.Point(100, 100))
    const width = table.model.columns[0]!.width
    expect(width).toBeLessThan(100)
    expect(width).toBeGreaterThanOrEqual(32)
    expect(modified).toHaveBeenCalledTimes(1)
    // The text still fits on one line.
    expect(table.tableLayout.rowY[3]! - table.tableLayout.rowY[2]!).toBe(40)
  })

  it('fitting an already fitted column adds no undo step', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'hi'))
    doubleClick(new fabric.Point(100, 100))
    const fitted = table.model.columns[0]!.width
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    doubleClick(new fabric.Point(fitted, 100))
    expect(modified).not.toHaveBeenCalled()
  })

  it('double click on an empty column border restores the default width', () => {
    down(table, new fabric.Point(301, 100))
    moveTo(new fabric.Point(400, 100))
    up()
    expect(table.model.columns[2]!.width).toBeGreaterThan(150)
    doubleClick(new fabric.Point(table.width!, 100))
    expect(table.model.columns[2]!.width).toBe(120)
  })

  it('double click on a row border drops the manual height and fits the content', () => {
    down(table, new fabric.Point(50, 41))
    moveTo(new fabric.Point(50, 141))
    up()
    expect(table.model.rows[0]!.minHeight).toBe(140)
    doubleClick(new fabric.Point(50, 140))
    expect(table.model.rows[0]!.minHeight).toBe(40)
    expect(table.tableLayout.rowY[1]).toBe(40)
  })

  it('handles and borders keep their screen size when zoomed', () => {
    canvas.setZoom(2)
    // 14 screen px above the table at zoom 2 is 7 scene units.
    down(undefined, new fabric.Point(100, -7))
    expect(table.model.columns).toHaveLength(4)
  })
})

/** A paste/copy/cut event with a plain object standing in for the clipboard (jsdom has none). */
const clipboardEvent = (type: string, data: Record<string, string> = {}) => {
  const store = { ...data }
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      files: [] as File[],
      getData: (format: string) => store[format] ?? '',
      setData: (format: string, value: string) => {
        store[format] = value
      },
    },
  })
  document.dispatchEvent(event)
  return { event, store }
}

describe('clipboard', () => {
  const SHEET =
    '<table><tr><td colspan="2" style="text-align:center">Title</td></tr><tr><td>a</td><td>b</td></tr></table>'

  it('pastes a table into table mode at the cursor, growing the table and selecting the pasted area', () => {
    doubleTap(table, cellPoint(2, 2))
    const { event } = clipboardEvent('paste', { 'text/html': SHEET })
    expect(event.defaultPrevented).toBe(true)
    expect(table.model.rows).toHaveLength(4)
    expect(table.model.columns).toHaveLength(4)
    expect(getCell(table.model, { col: 2, row: 2 })).toMatchObject({
      align: 'center',
      text: 'Title',
    })
    expect(table.model.merges).toContainEqual(
      cellRange({ col: 2, row: 2 }, { col: 3, row: 2 }),
    )
    expect(table.selection?.range).toEqual(
      cellRange({ col: 2, row: 2 }, { col: 3, row: 3 }),
    )
  })

  it('pastes plain text into the cursor cell', () => {
    doubleTap(table, cellPoint(2, 0))
    clipboardEvent('paste', { 'text/plain': 'hello' })
    expect(getCell(table.model, { col: 0, row: 2 }).text).toBe('hello')
  })

  it('creates a new table from a pasted table when no table is in table mode', () => {
    const { event } = clipboardEvent('paste', { 'text/plain': 'a\tb\nc\td\n' })
    expect(event.defaultPrevented).toBe(true)
    const created = canvas.getObjects().at(-1)
    expect(created).toBeInstanceOf(Table)
    expect((created as Table).model.rows).toHaveLength(2)
    expect(canvas.getActiveObject()).toBe(created)
  })

  it('leaves plain text alone when no table is in table mode', () => {
    const { event } = clipboardEvent('paste', { 'text/plain': 'hello' })
    expect(event.defaultPrevented).toBe(false)
    expect(canvas.getObjects()).toHaveLength(2)
  })

  it('does not take over paste while a cell is being edited', () => {
    doubleTap(table, cellPoint(2, 0))
    key('Enter')
    const { event } = clipboardEvent('paste', { 'text/html': SHEET })
    expect(event.defaultPrevented).toBe(false)
    expect(table.model.rows).toHaveLength(3)
  })

  it('copies the selection as HTML and TSV; cut also clears it', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'x'))
    doubleTap(table, cellPoint(2, 0))
    const copy = clipboardEvent('copy')
    expect(copy.event.defaultPrevented).toBe(true)
    expect(copy.store['text/plain']).toBe('x')
    expect(copy.store['text/html']).toContain('<table>')

    const cut = clipboardEvent('cut')
    expect(cut.store['text/plain']).toBe('x')
    expect(getCell(table.model, { col: 0, row: 2 }).text).toBe('')
  })
})

describe('objects in cells', () => {
  const rectIn = (cell: { col: number; row: number }) => {
    const rect = new fabric.Rect({
      fill: 'red',
      height: 20,
      strokeWidth: 0,
      width: 40,
    })
    controller.addObjectToCell(table, cell, rect)
    return rect
  }

  const objectMoving = (object: fabric.Object, point: fabric.Point) =>
    canvas.fire('object:moving', {
      absolutePointer: point,
      e: new MouseEvent('mousemove'),
      pointer: point,
      target: object,
    })

  it('a board object held over a cell lights it up and goes into it on release', () => {
    vi.useFakeTimers()
    const rect = new fabric.Rect({ height: 20, left: 500, top: 500, width: 40 })
    canvas.add(rect)
    objectMoving(rect, cellPoint(2, 0))
    expect(table.dropCell).toBeNull()
    vi.advanceTimersByTime(600)
    expect(table.dropCell).toEqual({ col: 0, row: 2 })
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    expect(canvas.getObjects()).not.toContain(rect)
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
    expect(table.dropCell).toBeNull()
  })

  it('the target cell frame is drawn over the board, above the dragged object', () => {
    vi.useFakeTimers()
    const rect = new fabric.Rect({
      height: 80,
      left: 500,
      top: 500,
      width: 120,
    })
    canvas.add(rect)
    const frame = vi.spyOn(table, 'renderDropFrame')
    objectMoving(rect, cellPoint(2, 0))
    vi.advanceTimersByTime(600)
    canvas.renderAll()
    expect(frame).toHaveBeenCalled()
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    frame.mockClear()
    canvas.renderAll()
    expect(frame).not.toHaveBeenCalled()
  })

  it('an object only moved across a table (no pause) stays on the board', () => {
    vi.useFakeTimers()
    const rect = new fabric.Rect({ height: 20, left: 500, top: 500, width: 40 })
    canvas.add(rect)
    objectMoving(rect, cellPoint(2, 0))
    vi.advanceTimersByTime(100)
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    expect(canvas.getObjects()).toContain(rect)
  })

  it('a table is never dropped into itself', () => {
    vi.useFakeTimers()
    objectMoving(table, cellPoint(2, 0))
    vi.advanceTimersByTime(600)
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    expect(canvas.getObjects()).toContain(table)
    expect(table.dropCell).toBeNull()
  })

  it('in table mode an object is dragged out of its cell onto the board as one step', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    const onObject = new fabric.Point(
      slot.x + slot.width / 2,
      slot.y + slot.height / 2,
    )

    // First click selects the object, the next press drags it.
    down(table, onObject)
    canvas.fire('mouse:up', {})
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    expect(table.selectedObject).toEqual({ cell: { col: 0, row: 2 }, index: 0 })
    down(table, onObject)
    moveTo(new fabric.Point(600, 500))
    canvas.fire('mouse:up', {})

    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(0)
    const onBoard = canvas.getObjects().find((object) => object.type === 'rect')
    expect(onBoard).toBeDefined()
    expect(onBoard?.excludeFromExport).toBe(false)
    expect(onBoard?.getCenterPoint().x).toBeCloseTo(600)
    expect(canvas.getActiveObject()).toBe(onBoard)
    expect(controller.state.table).toBeNull()
    expect(modified).toHaveBeenCalled()
  })

  it('an object dragged out of one cell can be dropped into another cell', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    down(
      table,
      new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2),
    )
    canvas.fire('mouse:up', {})
    down(
      table,
      new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2),
    )
    moveTo(cellPoint(2, 2))
    expect(table.dropCell).toEqual({ col: 2, row: 2 })
    canvas.fire('mouse:up', {})
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(0)
    expect(getCell(table.model, { col: 2, row: 2 }).objects).toHaveLength(1)
    expect(canvas.getObjects().some((object) => object.type === 'rect')).toBe(
      false,
    )
    expect(controller.state.table).toBe(table)
  })

  const slotPoint = () => {
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    return new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2)
  }

  it('dragging from an unselected object selects cells, it does not pull the object out', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    down(table, slotPoint())
    moveTo(cellPoint(2, 2))
    canvas.fire('mouse:up', {})
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 2 }, { col: 2, row: 2 }),
    )
    expect(table.selectedObject).toBeNull()
  })

  it('Delete removes only the selected object, Esc deselects it before leaving table mode', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'caption'))
    rectIn({ col: 0, row: 2 })
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    down(table, slotPoint())
    canvas.fire('mouse:up', {})
    key('Delete')
    expect(getCell(table.model, { col: 0, row: 2 })).toMatchObject({
      objects: [expect.objectContaining({ type: 'rect' })],
      text: 'caption',
    })
    expect(table.selectedObject).toBeNull()

    down(table, slotPoint())
    canvas.fire('mouse:up', {})
    key('Escape')
    expect(table.selectedObject).toBeNull()
    expect(controller.state.table).toBe(table)
    key('Escape')
    expect(controller.state.table).toBeNull()
  })

  it('"move to board" puts the selected object on the board where it was drawn', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    down(table, slotPoint())
    canvas.fire('mouse:up', {})
    expect(controller.state.selectedObject).toEqual({
      cell: { col: 0, row: 2 },
      index: 0,
    })
    const rect = table.objectRect(table.selectedObject!)!
    controller.moveSelectedObjectToBoard()
    const onBoard = canvas
      .getObjects()
      .find((object) => object.type === 'rect')!
    expect(onBoard.getCenterPoint().x).toBeCloseTo(rect.x + rect.width / 2)
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(0)
    expect(canvas.getActiveObject()).toBe(onBoard)
    expect(controller.state.table).toBeNull()
  })

  describe('resizing a selected object', () => {
    const select = () => {
      doubleTap(table, cellPoint(0, 0))
      down(table, slotPoint())
      canvas.fire('mouse:up', {})
    }
    /** Bottom-right corner handle of the selected object's frame. */
    const corner = () => {
      const rect = table.objectRect(table.selectedObject!)!
      return { rect, x: rect.x + rect.width + 2, y: rect.y + rect.height + 2 }
    }
    const shown = () => table.objectRect(table.selectedObject!)!

    it('dragging a corner scales the object, keeps its aspect, one undo step', () => {
      rectIn({ col: 0, row: 2 })
      select()
      const modified = vi.fn<(opt: fabric.IEvent) => void>()
      canvas.on('object:modified', modified)
      const { rect, x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(rect.x + 60, y))
      expect(shown().width).toBeCloseTo(60)
      expect(shown().height).toBeCloseTo(30)
      expect(modified).not.toHaveBeenCalled()
      canvas.fire('mouse:up', {})
      expect(modified).toHaveBeenCalledTimes(1)
      const [object] = getCell(table.model, { col: 0, row: 2 }).objects
      expect(object).toMatchObject({ cellSized: true })
      expect(table.selectedObject).toEqual({
        cell: { col: 0, row: 2 },
        index: 0,
      })
    })

    it('makes the object smaller', () => {
      rectIn({ col: 0, row: 2 })
      select()
      const { rect, y } = corner()
      down(table, new fabric.Point(rect.x + rect.width + 2, y))
      moveTo(new fabric.Point(rect.x + 20, rect.y + 10))
      canvas.fire('mouse:up', {})
      expect(shown().width).toBeCloseTo(20)
    })

    it('never gets wider than the cell; a wider column lets it grow', () => {
      rectIn({ col: 0, row: 2 })
      select()
      const { x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(x + 500, y))
      canvas.fire('mouse:up', {})
      expect(shown().width).toBeCloseTo(100 - 16)
      table.setModel(setColumnWidth(table.model, 0, 400))
      expect(shown().width).toBeGreaterThan(84)
    })

    /** Enlarges the selected object to `width` by its bottom-right corner. */
    const resizeTo = (width: number) => {
      const { rect, x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(rect.x + width, y))
      canvas.fire('mouse:up', {})
    }
    /** Presses the middle of the selected object and drags it to `point`. */
    const dragSelectedTo = (point: fabric.Point) => {
      const rect = shown()
      down(
        table,
        new fabric.Point(rect.x + rect.width / 2, rect.y + rect.height / 2),
      )
      moveTo(point)
      canvas.fire('mouse:up', {})
    }

    it('a resized object moved a little and dropped in its own cell keeps its size', () => {
      rectIn({ col: 0, row: 2 })
      select()
      resizeTo(70)
      const model = table.model
      const modified = vi.fn<(opt: fabric.IEvent) => void>()
      canvas.on('object:modified', modified)
      const rect = shown()
      dragSelectedTo(
        new fabric.Point(
          rect.x + rect.width / 2 + 10,
          rect.y + rect.height / 2 + 8,
        ),
      )
      expect(shown().width).toBeCloseTo(70)
      expect(table.model).toBe(model)
      expect(modified).not.toHaveBeenCalled()
      expect(table.selectedObject).toEqual({
        cell: { col: 0, row: 2 },
        index: 0,
      })
      expect(canvas.getObjects().some((object) => object.type === 'rect')).toBe(
        false,
      )
    })

    it('a tall object moved a little stays in its cell (the row does not shrink under the pointer)', () => {
      const tall = new fabric.Rect({ height: 150, strokeWidth: 0, width: 20 })
      controller.addObjectToCell(table, { col: 0, row: 2 }, tall)
      select()
      const model = table.model
      const rect = shown()
      // Near the bottom of the tall row: after an early removal this point would be outside the row.
      dragSelectedTo(
        new fabric.Point(rect.x + rect.width / 2, rect.y + rect.height - 5),
      )
      expect(table.model).toBe(model)
      expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
      expect(table.hiddenObject).toBeNull()
    })

    it('a resized object moved to another cell keeps its size there', () => {
      rectIn({ col: 0, row: 2 })
      select()
      resizeTo(70)
      dragSelectedTo(cellPoint(2, 2))
      const [object] = getCell(table.model, { col: 2, row: 2 }).objects
      expect(object).toMatchObject({ cellSized: true })
      const slot = table.objectRect({ cell: { col: 2, row: 2 }, index: 0 })!
      expect(slot.width).toBeCloseTo(70)
    })

    it('a user-sized object is not cut by the automatic height limit', () => {
      const tall = new fabric.Rect({ height: 400, strokeWidth: 0, width: 20 })
      controller.addObjectToCell(table, { col: 0, row: 2 }, tall)
      select()
      expect(shown().height).toBeCloseTo(160)
      const { rect, x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(rect.x + 30, y))
      canvas.fire('mouse:up', {})
      expect(shown().height).toBeCloseTo(600)
    })
  })

  it('a click on a cell object selects it and its cell', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    down(
      table,
      new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2),
    )
    canvas.fire('mouse:up', {})
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    expect(table.selectedObject).toEqual({ cell: { col: 0, row: 2 }, index: 0 })
  })

  it('puts an object into a cell as one step; the table draws it, the canvas does not hold it', () => {
    doubleTap(table, cellPoint(2, 0))
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    const rect = new fabric.Rect({ fill: 'red', height: 30, width: 60 })
    controller.addObjectToCell(table, { col: 0, row: 2 }, rect)
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toEqual([
      expect.objectContaining({ type: 'rect', width: 60 }),
    ])
    expect(canvas.getObjects()).not.toContain(rect)
    expect(modified).toHaveBeenCalledTimes(1)
    expect(table.height).toBeGreaterThan(120)
  })
})

describe('selecting whole rows and columns', () => {
  beforeEach(() => doubleTap(table, cellPoint(2, 0)))

  /** Strips: 3–10 screen px above the table (columns) and left of it (rows). */
  const columnStrip = (col: number) => new fabric.Point(col * 100 + 50, -6)
  const rowStrip = (row: number) => new fabric.Point(-6, row * 40 + 20)
  const all = (
    fromRow: number,
    fromCol: number,
    toRow: number,
    toCol: number,
  ) => cellRange({ col: fromCol, row: fromRow }, { col: toCol, row: toRow })

  it('a click on a column strip selects the whole column', () => {
    down(undefined, columnStrip(0))
    canvas.fire('mouse:up', {})
    expect(table.selection?.range).toEqual(all(0, 0, 2, 0))
    expect(table.selection?.cursor).toEqual({ col: 0, row: 0 })
    expect(controller.state.table).toBe(table)
    expect(canvas.getActiveObject()).toBe(table)
  })

  it('a click on a row strip selects the whole row; Shift+click extends', () => {
    down(undefined, rowStrip(2))
    canvas.fire('mouse:up', {})
    expect(table.selection?.range).toEqual(all(2, 0, 2, 2))
    // Row 1 is crossed by the merge (0,1)-(1,2): the range grows to include it.
    down(undefined, rowStrip(1), true)
    canvas.fire('mouse:up', {})
    expect(table.selection?.range).toEqual(all(0, 0, 2, 2))
  })

  it('dragging along the strips selects several columns', () => {
    down(undefined, columnStrip(0))
    canvas.fire('mouse:move', {
      absolutePointer: columnStrip(2),
      e: new MouseEvent('mousemove'),
      pointer: columnStrip(2),
    })
    canvas.fire('mouse:up', {})
    expect(table.selection?.range).toEqual(all(0, 0, 2, 2))
  })

  it('highlights the strip under the pointer', () => {
    canvas.fire('mouse:move', {
      absolutePointer: columnStrip(2),
      e: new MouseEvent('mousemove'),
      pointer: columnStrip(2),
    })
    expect(table.lineHover).toEqual({ axis: 'col', index: 2 })
  })

  it('a style applies to the whole selected column', () => {
    down(undefined, columnStrip(0))
    canvas.fire('mouse:up', {})
    controller.setStyle({ align: 'center' })
    expect(table.model.cells.map((row) => row[0]!.align)).toEqual([
      'center',
      'center',
      'center',
    ])
  })
})
