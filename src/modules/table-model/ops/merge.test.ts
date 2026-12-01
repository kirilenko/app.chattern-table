import { describe, expect, it } from 'vitest'

import { createTable } from '../create'
import { getCell } from '../range'
import { at, labeledTable, r, texts } from '../test-utils'
import type { CellObject, TableData } from '../types'
import { addObject, setStyle, setText } from './content'
import {
  canMerge,
  canUnmerge,
  mergeCells,
  unmergeCell,
  unmergeRange,
} from './merge'

describe('mergeCells', () => {
  it('joins texts with a line break and clears the other cells', () => {
    const data = mergeCells(labeledTable(2, 2), r(0, 0, 1, 1))
    expect(data.merges).toEqual([r(0, 0, 1, 1)])
    expect(texts(data)).toEqual([
      ['0:0\n0:1\n1:0\n1:1', ''],
      ['', ''],
    ])
  })

  it('skips empty texts', () => {
    const data = mergeCells(
      setText(createTable(1, 3), at(0, 2), 'only'),
      r(0, 0, 0, 2),
    )
    expect(getCell(data, at(0, 0)).text).toBe('only')
  })

  it('keeps texts and all objects together, objects in reading order', () => {
    const rect: CellObject = { type: 'rect' }
    const image: CellObject = { type: 'image' }
    let data = setText(createTable(2, 2), at(0, 0), 'cat')
    data = addObject(data, at(0, 1), image)
    data = addObject(data, at(1, 0), rect)
    data = setText(data, at(1, 0), 'mat')
    data = mergeCells(data, r(0, 0, 1, 1))
    expect(getCell(data, at(0, 0))).toMatchObject({
      objects: [image, rect],
      text: 'cat\nmat',
    })
    expect(getCell(data, at(0, 1)).objects).toEqual([])
    expect(getCell(data, at(1, 0)).objects).toEqual([])
  })

  it('swallows merges inside and expands to merges sticking out', () => {
    const data: TableData = { ...labeledTable(3, 3), merges: [r(1, 1, 2, 2)] }
    const merged = mergeCells(data, r(0, 0, 1, 1))
    expect(merged.merges).toEqual([r(0, 0, 2, 2)])
  })

  it('does nothing for a single cell', () => {
    const data = labeledTable(2, 2)
    expect(mergeCells(data, r(1, 1))).toBe(data)
  })
})

describe('unmergeCell', () => {
  it('removes the merge, content stays in the top-left, style spreads', () => {
    let data = mergeCells(labeledTable(2, 2), r(0, 0, 1, 1))
    data = setStyle(data, r(0, 0), { align: 'center' })
    data = unmergeCell(data, at(1, 1))
    expect(data.merges).toEqual([])
    expect(getCell(data, at(0, 0)).text).toContain('0:0')
    expect(getCell(data, at(1, 1))).toMatchObject({ align: 'center', text: '' })
  })

  it('unmerge spreads the font as well', () => {
    let data = mergeCells(labeledTable(2, 2), r(0, 0, 1, 1))
    data = setStyle(data, r(0, 0), { italic: true, underline: true })
    data = unmergeCell(data, at(1, 1))
    expect(getCell(data, at(1, 1))).toMatchObject({
      italic: true,
      underline: true,
    })
  })

  it('ignores a cell outside merges', () => {
    const data = labeledTable(2, 2)
    expect(unmergeCell(data, at(0, 0))).toBe(data)
  })

  it('unmergeRange removes every merge touching the range', () => {
    const data: TableData = {
      ...createTable(4, 4),
      merges: [r(0, 0, 1, 1), r(2, 2, 3, 3), r(0, 3, 1, 3)],
    }
    expect(unmergeRange(data, r(1, 1, 2, 2)).merges).toEqual([r(0, 3, 1, 3)])
  })
})

describe('button state', () => {
  const data: TableData = { ...createTable(3, 3), merges: [r(0, 0, 1, 1)] }

  it('canMerge needs more than one visible cell', () => {
    expect(canMerge(data, r(0, 0))).toBe(false)
    expect(canMerge(data, r(0, 0, 0, 2))).toBe(true)
  })

  it('canUnmerge needs a merge in the range', () => {
    expect(canUnmerge(data, r(1, 1))).toBe(true)
    expect(canUnmerge(data, r(2, 2))).toBe(false)
  })
})
