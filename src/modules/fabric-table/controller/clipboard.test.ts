import { describe, expect, it } from 'vitest'

import { cellRange, getCell, setText } from '@/modules/table-model'

import { Table } from '../table'
import {
  canvas,
  cellPoint,
  clipboardEvent,
  doubleTap,
  key,
  setupControllerFixture,
  table,
} from './test-fixture'

setupControllerFixture()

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
