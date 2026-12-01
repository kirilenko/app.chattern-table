import { getCell, isSingleCell } from '../range'
import type { Axis, CellRange, TableData } from '../types'
import { lineCount, position, updateCell, withPosition } from './update'

/** A table keeps at least one row and one column; the UI disables "delete" for the last one. */
export const canDeleteLines = (
  data: TableData,
  axis: Axis,
  count: number,
): boolean => count >= 1 && count < lineCount(data, axis)

/**
 * Deletes `count` rows or columns starting at `from`.
 * A merge crossing the deleted lines shrinks; if its top-left line is deleted, the content moves
 * to the first surviving line so nothing visible is lost.
 */
export const deleteLines = (
  data: TableData,
  axis: Axis,
  from: number,
  count = 1,
): TableData => {
  const length = lineCount(data, axis)
  if (from < 0 || from + count > length) {
    throw new RangeError(
      `Cannot delete ${axis}s ${from}..${from + count - 1}, table has ${length}`,
    )
  }
  if (!canDeleteLines(data, axis, count)) return data

  const to = from + count - 1
  let next = data

  // Move the master content of surviving merges whose top-left line goes away.
  for (const merge of data.merges) {
    const start = position(merge.start, axis)
    const end = position(merge.end, axis)
    if (start >= from && start <= to && end > to) {
      const master = getCell(data, merge.start)
      next = updateCell(
        next,
        withPosition(merge.start, axis, to + 1),
        () => master,
      )
    }
  }

  const merges = data.merges.flatMap((merge): CellRange[] => {
    const start = position(merge.start, axis)
    const end = position(merge.end, axis)
    if (to < start) {
      return [
        {
          end: withPosition(merge.end, axis, end - count),
          start: withPosition(merge.start, axis, start - count),
        },
      ]
    }
    if (from > end) return [merge]
    const overlap = Math.min(to, end) - Math.max(from, start) + 1
    const remaining = end - start + 1 - overlap
    if (remaining <= 0) return []
    const newStart = Math.min(start, from)
    const shrunk = {
      end: withPosition(merge.end, axis, newStart + remaining - 1),
      start: withPosition(merge.start, axis, newStart),
    }
    return isSingleCell(shrunk) ? [] : [shrunk]
  })

  if (axis === 'row') {
    return {
      ...next,
      cells: next.cells.filter((_, row) => row < from || row > to),
      merges,
      rows: next.rows.filter((_, row) => row < from || row > to),
    }
  }
  return {
    ...next,
    cells: next.cells.map((cells) =>
      cells.filter((_, col) => col < from || col > to),
    ),
    columns: next.columns.filter((_, col) => col < from || col > to),
    merges,
  }
}

export const deleteRows = (
  data: TableData,
  from: number,
  count = 1,
): TableData => deleteLines(data, 'row', from, count)

export const deleteColumns = (
  data: TableData,
  from: number,
  count = 1,
): TableData => deleteLines(data, 'col', from, count)
