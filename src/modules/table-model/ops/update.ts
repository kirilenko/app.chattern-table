import { cellRange, rangeContains } from '../range'
import type { Axis, Cell, CellAddress, CellRange, TableData } from '../types'

/** Immutable update of every cell in the range; rows outside the range are reused as is. */
export const updateCellsInRange = (
  data: TableData,
  range: CellRange,
  fn: (cell: Cell, address: CellAddress) => Cell,
): TableData => ({
  ...data,
  cells: data.cells.map((cells, row) =>
    row < range.start.row || row > range.end.row
      ? cells
      : cells.map((cell, col) =>
          rangeContains(range, { col, row }) ? fn(cell, { col, row }) : cell,
        ),
  ),
})

export const updateCell = (
  data: TableData,
  address: CellAddress,
  fn: (cell: Cell) => Cell,
): TableData => updateCellsInRange(data, cellRange(address), fn)

export const position = (address: CellAddress, axis: Axis): number =>
  axis === 'row' ? address.row : address.col

export const withPosition = (
  address: CellAddress,
  axis: Axis,
  value: number,
): CellAddress =>
  axis === 'row' ? { ...address, row: value } : { ...address, col: value }

export const lineCount = (data: TableData, axis: Axis): number =>
  axis === 'row' ? data.rows.length : data.columns.length
