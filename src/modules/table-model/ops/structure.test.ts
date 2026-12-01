import { describe, expect, it } from 'vitest'

import { createTable } from '../create'
import { getCell } from '../range'
import { at, labeledTable, r, texts } from '../test-utils'
import type { TableData } from '../types'
import { setColumnWidth, setStyle } from './content'
import { canDeleteLines, deleteColumns, deleteRows } from './delete'
import { insertColumns, insertRows } from './insert'

describe('insertRows / insertColumns', () => {
  it('inserts empty rows between existing ones', () => {
    const data = insertRows(labeledTable(2, 2), 1, 2)
    expect(texts(data)).toEqual([
      ['0:0', '0:1'],
      ['', ''],
      ['', ''],
      ['1:0', '1:1'],
    ])
    expect(data.rows).toHaveLength(4)
  })

  it('appends and prepends columns', () => {
    const data = insertColumns(insertColumns(labeledTable(1, 2), 2), 0)
    expect(texts(data)).toEqual([['', '0:0', '0:1', '']])
    expect(data.columns).toHaveLength(4)
  })

  it('new lines inherit style and size from the neighbour', () => {
    let data = setStyle(createTable(2, 2), r(0, 1, 1, 1), {
      align: 'center',
      fill: '#eee',
    })
    data = setColumnWidth(data, 1, 200)
    data = insertColumns(data, 2)
    expect(getCell(data, at(0, 2))).toMatchObject({
      align: 'center',
      fill: '#eee',
      text: '',
    })
    expect(data.columns[2]?.width).toBe(200)
    data = insertRows(data, 2)
    expect(getCell(data, at(2, 1)).align).toBe('center')
    expect(getCell(data, at(2, 0)).align).toBe('left')
  })

  it('new lines inherit the font too', () => {
    let data = setStyle(createTable(2, 2), r(0, 0, 1, 0), {
      bold: true,
      color: '#b91c1c',
      fontSize: 24,
    })
    data = insertRows(data, 2)
    expect(getCell(data, at(2, 0))).toMatchObject({
      bold: true,
      color: '#b91c1c',
      fontSize: 24,
      text: '',
    })
    expect(getCell(data, at(2, 1))).not.toHaveProperty('bold')
  })

  it('does not mutate the input', () => {
    const data = labeledTable(2, 2)
    const snapshot = structuredClone(data)
    insertRows(data, 1)
    insertColumns(data, 1)
    expect(data).toEqual(snapshot)
  })

  describe('with merges', () => {
    const merged: TableData = { ...labeledTable(4, 4), merges: [r(1, 1, 2, 2)] }

    it('grows a merge when inserting strictly inside it', () => {
      expect(insertRows(merged, 2).merges).toEqual([r(1, 1, 3, 2)])
      expect(insertColumns(merged, 2).merges).toEqual([r(1, 1, 2, 3)])
    })

    it('only shifts a merge when inserting at its top/left edge', () => {
      expect(insertRows(merged, 1).merges).toEqual([r(2, 1, 3, 2)])
      expect(insertColumns(merged, 1).merges).toEqual([r(1, 2, 2, 3)])
    })

    it('leaves a merge alone when inserting after it', () => {
      expect(insertRows(merged, 3).merges).toEqual([r(1, 1, 2, 2)])
      expect(insertColumns(merged, 3).merges).toEqual([r(1, 1, 2, 2)])
    })

    it('takes the style of the visible cell, not of a stale covered one', () => {
      let data = setStyle(createTable(3, 3), r(0, 0), { align: 'right' })
      data = { ...data, merges: [r(0, 0, 0, 1)] }
      data = insertRows(data, 1)
      expect(getCell(data, at(1, 1)).align).toBe('right')
    })
  })
})

describe('deleteRows / deleteColumns', () => {
  it('removes lines and their sizes', () => {
    const data = deleteRows(labeledTable(3, 2), 0, 2)
    expect(texts(data)).toEqual([['2:0', '2:1']])
    expect(data.rows).toHaveLength(1)
    expect(texts(deleteColumns(labeledTable(1, 3), 1))).toEqual([
      ['0:0', '0:2'],
    ])
  })

  it('never deletes the last row or column', () => {
    const data = labeledTable(2, 2)
    expect(canDeleteLines(data, 'row', 2)).toBe(false)
    expect(deleteRows(data, 0, 2)).toBe(data)
  })

  describe('with merges', () => {
    const merged: TableData = { ...labeledTable(5, 5), merges: [r(1, 1, 3, 3)] }

    it('shifts a merge below the deleted rows', () => {
      expect(deleteRows(merged, 0).merges).toEqual([r(0, 1, 2, 3)])
    })

    it('shrinks a merge crossed by the deleted rows', () => {
      expect(deleteRows(merged, 2).merges).toEqual([r(1, 1, 2, 3)])
      expect(deleteColumns(merged, 0, 2).merges).toEqual([r(1, 0, 3, 1)])
    })

    it('drops a merge that is deleted completely', () => {
      expect(deleteRows(merged, 1, 3).merges).toEqual([])
    })

    it('drops a merge that shrinks to one cell', () => {
      const data: TableData = { ...labeledTable(3, 3), merges: [r(0, 0, 1, 0)] }
      expect(deleteRows(data, 1).merges).toEqual([])
    })

    it('moves the content to the next line when the top-left line is deleted', () => {
      const data = deleteRows(merged, 1)
      expect(data.merges).toEqual([r(1, 1, 2, 3)])
      expect(getCell(data, at(1, 1)).text).toBe('1:1')
      const byColumn = deleteColumns(merged, 1)
      expect(byColumn.merges).toEqual([r(1, 1, 3, 2)])
      expect(getCell(byColumn, at(1, 1)).text).toBe('1:1')
    })
  })
})
