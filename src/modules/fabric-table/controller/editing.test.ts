import { fabric } from 'fabric'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { setText } from '@/modules/table-model'

import {
  canvas,
  cellPoint,
  controller,
  doubleTap,
  down,
  editorKey,
  key,
  setupControllerFixture,
  table,
  textOf,
  type,
} from './test-fixture'

setupControllerFixture()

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
