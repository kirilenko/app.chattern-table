import { describe, expect, it } from 'vitest'

import { createTable, MIN_COLUMN_WIDTH } from '../create'
import { getCell } from '../range'
import { at, labeledTable, r, texts } from '../test-utils'
import type { TableData } from '../types'
import {
  addObject,
  clearContent,
  removeObject,
  replaceObject,
  setColumnWidth,
  setStyle,
  setText,
} from './content'

describe('content', () => {
  it('text and objects live together', () => {
    let data = setText(createTable(1, 1), at(0, 0), 'x')
    data = addObject(data, at(0, 0), { type: 'image' })
    data = addObject(data, at(0, 0), { type: 'rect' })
    expect(getCell(data, at(0, 0))).toMatchObject({
      objects: [{ type: 'image' }, { type: 'rect' }],
      text: 'x',
    })
    data = replaceObject(data, at(0, 0), 0, { type: 'circle' })
    data = removeObject(data, at(0, 0), 1)
    expect(getCell(data, at(0, 0))).toMatchObject({
      objects: [{ type: 'circle' }],
      text: 'x',
    })
  })

  it('clearing removes text and objects', () => {
    const data = addObject(
      setText(createTable(1, 1), at(0, 0), 'x'),
      at(0, 0),
      { type: 'rect' },
    )
    expect(getCell(clearContent(data, r(0, 0)), at(0, 0))).toMatchObject({
      objects: [],
      text: '',
    })
  })

  it('writes into the visible cell of a merge', () => {
    const data: TableData = { ...createTable(2, 2), merges: [r(0, 0, 1, 1)] }
    expect(getCell(setText(data, at(1, 1), 'x'), at(0, 0)).text).toBe('x')
  })

  it('clears a range', () => {
    expect(texts(clearContent(labeledTable(2, 2), r(0, 0, 0, 1)))).toEqual([
      ['', ''],
      ['1:0', '1:1'],
    ])
  })

  it('reuses untouched rows', () => {
    const data = labeledTable(3, 3)
    const next = setText(data, at(1, 1), 'x')
    expect(next.cells[0]).toBe(data.cells[0])
    expect(next.cells[1]).not.toBe(data.cells[1])
  })
})

describe('setStyle', () => {
  it('aligns a column, a range, a single cell — same mechanism', () => {
    let data = setStyle(createTable(3, 3), r(0, 1, 2, 1), { align: 'center' })
    data = setStyle(data, r(2, 2), { valign: 'bottom' })
    expect(data.cells.map((row) => row[1]?.align)).toEqual([
      'center',
      'center',
      'center',
    ])
    expect(getCell(data, at(2, 2)).valign).toBe('bottom')
    expect(getCell(data, at(0, 0)).align).toBe('left')
  })

  it('covers whole merges touched by the range', () => {
    const data: TableData = { ...createTable(2, 3), merges: [r(0, 0, 1, 1)] }
    const styled = setStyle(data, r(1, 1, 1, 2), { fill: '#ff0' })
    expect(getCell(styled, at(0, 0)).fill).toBe('#ff0')
  })
})

describe('setColumnWidth', () => {
  it('returns the same model when nothing changes', () => {
    const data = createTable(2, 2)
    expect(setColumnWidth(data, 0, 120)).toBe(data)
  })

  it('keeps a minimum width', () => {
    expect(setColumnWidth(createTable(1, 1), 0, 1).columns[0]?.width).toBe(
      MIN_COLUMN_WIDTH,
    )
  })
})
