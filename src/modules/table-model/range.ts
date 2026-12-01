import { colCount, rowCount } from './create'
import type { Cell, CellAddress, CellRange, TableData } from './types'

export const cellRange = (a: CellAddress, b: CellAddress = a): CellRange => ({
  end: { col: Math.max(a.col, b.col), row: Math.max(a.row, b.row) },
  start: { col: Math.min(a.col, b.col), row: Math.min(a.row, b.row) },
})

export const addressEquals = (a: CellAddress, b: CellAddress): boolean =>
  a.row === b.row && a.col === b.col

export const rangeEquals = (a: CellRange, b: CellRange): boolean =>
  addressEquals(a.start, b.start) && addressEquals(a.end, b.end)

export const rangeContains = (
  range: CellRange,
  { col, row }: CellAddress,
): boolean =>
  row >= range.start.row &&
  row <= range.end.row &&
  col >= range.start.col &&
  col <= range.end.col

export const rangeContainsRange = (
  outer: CellRange,
  inner: CellRange,
): boolean =>
  rangeContains(outer, inner.start) && rangeContains(outer, inner.end)

export const rangesIntersect = (a: CellRange, b: CellRange): boolean =>
  a.start.row <= b.end.row &&
  b.start.row <= a.end.row &&
  a.start.col <= b.end.col &&
  b.start.col <= a.end.col

export const rangeSize = (
  range: CellRange,
): { cols: number; rows: number } => ({
  cols: range.end.col - range.start.col + 1,
  rows: range.end.row - range.start.row + 1,
})

export const isSingleCell = (range: CellRange): boolean =>
  addressEquals(range.start, range.end)

/** Calls `fn` for every address in the range, row by row. */
export const forEachAddress = (
  range: CellRange,
  fn: (address: CellAddress) => void,
): void => {
  for (let row = range.start.row; row <= range.end.row; row++) {
    for (let col = range.start.col; col <= range.end.col; col++)
      fn({ col, row })
  }
}

export const isInsideTable = (
  data: TableData,
  { col, row }: CellAddress,
): boolean =>
  row >= 0 && col >= 0 && row < rowCount(data) && col < colCount(data)

export const clampAddress = (
  data: TableData,
  { col, row }: CellAddress,
): CellAddress => ({
  col: Math.min(Math.max(col, 0), colCount(data) - 1),
  row: Math.min(Math.max(row, 0), rowCount(data) - 1),
})

export const getCell = (data: TableData, { col, row }: CellAddress): Cell => {
  const cell = data.cells[row]?.[col]
  if (!cell)
    throw new RangeError(
      `Cell ${row}:${col} is outside of the ${rowCount(data)}×${colCount(data)} table`,
    )
  return cell
}

export const findMerge = (
  data: TableData,
  address: CellAddress,
): CellRange | undefined =>
  data.merges.find((merge) => rangeContains(merge, address))

/** The cell that is actually shown: the top-left of the merge covering `address`, or `address` itself. */
export const masterOf = (data: TableData, address: CellAddress): CellAddress =>
  findMerge(data, address)?.start ?? address

/** Area occupied by the visible cell at `address` (its merge or the single cell). */
export const cellArea = (data: TableData, address: CellAddress): CellRange =>
  findMerge(data, address) ?? cellRange(address)

/** True for cells hidden under a merge (every merged cell except the top-left). */
export const isCovered = (data: TableData, address: CellAddress): boolean => {
  const merge = findMerge(data, address)
  return merge !== undefined && !addressEquals(merge.start, address)
}

/** Grows the range until no merge sticks out of it (Google Sheets behaviour). */
export const expandRange = (data: TableData, range: CellRange): CellRange => {
  let result = range
  let changed = true
  while (changed) {
    changed = false
    for (const merge of data.merges) {
      if (
        rangesIntersect(result, merge) &&
        !rangeContainsRange(result, merge)
      ) {
        result = cellRange(
          {
            col: Math.min(result.start.col, merge.start.col),
            row: Math.min(result.start.row, merge.start.row),
          },
          {
            col: Math.max(result.end.col, merge.end.col),
            row: Math.max(result.end.row, merge.end.row),
          },
        )
        changed = true
      }
    }
  }
  return result
}

/** Top-left addresses of all visible cells in the range (covered cells skipped). */
export const visibleCellsIn = (
  data: TableData,
  range: CellRange,
): CellAddress[] => {
  const result: CellAddress[] = []
  forEachAddress(range, (address) => {
    if (!isCovered(data, address)) result.push(address)
  })
  return result
}

export const fullRange = (data: TableData): CellRange =>
  cellRange(
    { col: 0, row: 0 },
    { col: colCount(data) - 1, row: rowCount(data) - 1 },
  )

export const rowRange = (data: TableData, row: number): CellRange =>
  cellRange({ col: 0, row }, { col: colCount(data) - 1, row })

export const columnRange = (data: TableData, col: number): CellRange =>
  cellRange({ col, row: 0 }, { col, row: rowCount(data) - 1 })
