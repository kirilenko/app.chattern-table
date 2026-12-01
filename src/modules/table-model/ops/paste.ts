import { colCount, createTable, rowCount } from '../create'
import { cellRange, isSingleCell } from '../range'
import type {
  Cell,
  CellAddress,
  CellRange,
  CellStyle,
  TableData,
} from '../types'
import { setColumnWidth } from './content'
import { insertColumns, insertRows } from './insert'
import { unmergeRange } from './merge'
import { updateCellsInRange } from './update'

/** Cell coming from the clipboard: text plus whatever style the source had. */
export type GridCell = Partial<CellStyle> & { text: string }

/** Rectangular data from the clipboard (Excel/Sheets HTML or TSV), merges relative to the grid. */
export type CellGrid = {
  cells: GridCell[][]
  /** Column widths in px from the source, when known. */
  columnWidths?: (number | null)[]
  merges: CellRange[]
}

export const gridSize = (grid: CellGrid): { cols: number; rows: number } => ({
  cols: Math.max(0, ...grid.cells.map((row) => row.length)),
  rows: grid.cells.length,
})

const STYLE_KEYS = [
  'align',
  'bold',
  'color',
  'fill',
  'fontSize',
  'italic',
  'underline',
  'valign',
] as const satisfies readonly (keyof CellStyle)[]

/** Clipboard text replaces the content; style fields the source had replace ours, the rest stay. */
const applyGridCell = (cell: Cell, source: GridCell | undefined): Cell => {
  const next: Cell = { ...cell, objects: [], text: source?.text ?? '' }
  if (!source) return next
  for (const key of STYLE_KEYS) {
    if (source[key] !== undefined) Object.assign(next, { [key]: source[key] })
  }
  return next
}

const offsetRange = (range: CellRange, at: CellAddress): CellRange =>
  cellRange(
    { col: range.start.col + at.col, row: range.start.row + at.row },
    { col: range.end.col + at.col, row: range.end.row + at.row },
  )

/**
 * Pastes the grid with its top-left at `at`. The table grows when the data does not fit;
 * merges overlapping the target area are removed first, then the grid's own merges are applied.
 */
export const pasteGrid = (
  data: TableData,
  at: CellAddress,
  grid: CellGrid,
): TableData => {
  const { cols, rows } = gridSize(grid)
  if (!rows || !cols) return data

  let next = data
  const missingRows = at.row + rows - rowCount(next)
  if (missingRows > 0) next = insertRows(next, rowCount(next), missingRows)
  const missingCols = at.col + cols - colCount(next)
  if (missingCols > 0) next = insertColumns(next, colCount(next), missingCols)

  const target = cellRange(at, {
    col: at.col + cols - 1,
    row: at.row + rows - 1,
  })
  next = unmergeRange(next, target)
  next = updateCellsInRange(next, target, (cell, address) =>
    applyGridCell(
      cell,
      grid.cells[address.row - at.row]?.[address.col - at.col],
    ),
  )

  const merges = grid.merges
    .map((merge) => offsetRange(merge, at))
    .filter(
      (merge) =>
        !isSingleCell(merge) &&
        merge.end.row <= target.end.row &&
        merge.end.col <= target.end.col,
    )
  return { ...next, merges: [...next.merges, ...merges] }
}

/** New table from clipboard data (paste with nothing selected); keeps source column widths. */
export const tableFromGrid = (grid: CellGrid): TableData => {
  const { cols, rows } = gridSize(grid)
  let data = pasteGrid(
    createTable(Math.max(rows, 1), Math.max(cols, 1)),
    { col: 0, row: 0 },
    grid,
  )
  grid.columnWidths?.forEach((width, col) => {
    if (width && col < colCount(data)) data = setColumnWidth(data, col, width)
  })
  return data
}
