import { fabric } from 'fabric'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { cellRange } from '@/modules/table-model'

import {
  canvas,
  cellPoint,
  controller,
  doubleTap,
  down,
  key,
  moveTo,
  other,
  setupControllerFixture,
  table,
} from './test-fixture'

setupControllerFixture()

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
