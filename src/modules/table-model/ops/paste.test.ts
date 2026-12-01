import { describe, expect, it } from 'vitest'

import { getCell } from '../range'
import { at, labeledTable, r, texts } from '../test-utils'
import type { TableData } from '../types'
import { type CellGrid, pasteGrid, tableFromGrid } from './paste'

const grid = (rows: string[][], merges: CellGrid['merges'] = []): CellGrid => ({
  cells: rows.map((row) => row.map((text) => ({ text }))),
  merges,
})

describe('pasteGrid', () => {
  it('writes the grid starting at the cursor', () => {
    const data = pasteGrid(
      labeledTable(3, 3),
      at(1, 1),
      grid([
        ['a', 'b'],
        ['c', 'd'],
      ]),
    )
    expect(texts(data)).toEqual([
      ['0:0', '0:1', '0:2'],
      ['1:0', 'a', 'b'],
      ['2:0', 'c', 'd'],
    ])
  })

  it('grows the table when the data does not fit', () => {
    const data = pasteGrid(
      labeledTable(2, 2),
      at(1, 1),
      grid([
        ['a', 'b'],
        ['c', 'd'],
      ]),
    )
    expect(data.rows).toHaveLength(3)
    expect(data.columns).toHaveLength(3)
    expect(texts(data)[2]).toEqual(['', 'c', 'd'])
  })

  it('pads ragged rows with empty cells', () => {
    const data = pasteGrid(
      labeledTable(2, 2),
      at(0, 0),
      grid([['a', 'b'], ['c']]),
    )
    expect(texts(data)).toEqual([
      ['a', 'b'],
      ['c', ''],
    ])
  })

  it('applies source style when present, keeps existing otherwise', () => {
    const source: CellGrid = {
      cells: [[{ align: 'right', fill: '#0f0', text: 'x' }, { text: 'y' }]],
      merges: [],
    }
    const data = pasteGrid(labeledTable(1, 2), at(0, 0), source)
    expect(getCell(data, at(0, 0))).toMatchObject({
      align: 'right',
      fill: '#0f0',
    })
    expect(getCell(data, at(0, 1))).toMatchObject({ align: 'left', fill: null })
  })

  it('applies the font from the source', () => {
    const source: CellGrid = {
      cells: [[{ bold: true, color: '#1d4ed8', italic: true, text: 'x' }]],
      merges: [],
    }
    const data = pasteGrid(labeledTable(1, 1), at(0, 0), source)
    expect(getCell(data, at(0, 0))).toMatchObject({
      bold: true,
      color: '#1d4ed8',
      italic: true,
    })
  })

  it('unmerges what it overwrites and brings its own merges', () => {
    const data: TableData = {
      ...labeledTable(4, 4),
      merges: [r(0, 0, 1, 1), r(2, 2, 3, 3)],
    }
    const pasted = pasteGrid(
      data,
      at(1, 1),
      grid(
        [
          ['a', ''],
          ['b', 'c'],
        ],
        [r(0, 0, 0, 1)],
      ),
    )
    expect(pasted.merges).toEqual([r(1, 1, 1, 2)])
  })
})

describe('tableFromGrid', () => {
  it('creates a table of the grid size with source widths', () => {
    const data = tableFromGrid({
      ...grid([['a', 'b', 'c'], ['d']], [r(1, 0, 1, 2)]),
      columnWidths: [200, null, 80],
    })
    expect(data.rows).toHaveLength(2)
    expect(data.columns.map((column) => column.width)).toEqual([200, 120, 80])
    expect(data.merges).toEqual([r(1, 0, 1, 2)])
  })
})
