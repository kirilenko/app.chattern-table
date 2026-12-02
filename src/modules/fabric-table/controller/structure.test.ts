import { fabric } from 'fabric'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cellRange, getCell, setText } from '@/modules/table-model'

import {
  canvas,
  cellPoint,
  controller,
  doubleTap,
  down,
  key,
  moveTo,
  setupControllerFixture,
  table,
} from './test-fixture'

setupControllerFixture()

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
