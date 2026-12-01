import { createTable } from './create'
import { cellRange } from './range'
import type { CellRange, TableData } from './types'

/** Table filled with "r:c" texts so moved/deleted cells are easy to see in assertions. */
export const labeledTable = (rows: number, cols: number): TableData => {
  const data = createTable(rows, cols)
  return {
    ...data,
    cells: data.cells.map((cells, row) =>
      cells.map((cell, col) => ({ ...cell, text: `${row}:${col}` })),
    ),
  }
}

export const texts = (data: TableData): string[][] =>
  data.cells.map((cells) => cells.map((cell) => cell.text))

/** `r(0, 0, 1, 1)` — range from (row 0, col 0) to (row 1, col 1). */
export const r = (
  row1: number,
  col1: number,
  row2 = row1,
  col2 = col1,
): CellRange => cellRange({ col: col1, row: row1 }, { col: col2, row: row2 })

export const at = (row: number, col: number) => ({ col, row })
