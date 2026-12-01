import { createCellLike } from '../create'
import { getCell, masterOf } from '../range'
import type { Axis, CellRange, TableData } from '../types'
import { lineCount, position, withPosition } from './update'

/**
 * Inserts `count` rows or columns before index `at` (`at === length` appends).
 * New lines copy size and style from the neighbour (the line before, or after when inserting at 0),
 * so an aligned column stays aligned after adding a row.
 * A merge grows when the insertion point is strictly inside it; at its edge it only shifts.
 */
export const insertLines = (
  data: TableData,
  axis: Axis,
  at: number,
  count = 1,
): TableData => {
  const length = lineCount(data, axis)
  if (at < 0 || at > length)
    throw new RangeError(`Cannot insert ${axis} at ${at}, table has ${length}`)
  if (count < 1) return data

  const neighbour = at > 0 ? at - 1 : 0

  const merges = data.merges.map((merge): CellRange => {
    const start = position(merge.start, axis)
    const end = position(merge.end, axis)
    if (at <= start) {
      return {
        end: withPosition(merge.end, axis, end + count),
        start: withPosition(merge.start, axis, start + count),
      }
    }
    if (at <= end)
      return { ...merge, end: withPosition(merge.end, axis, end + count) }
    return merge
  })

  // Style comes from the visible (master) cell: a covered cell's own style may be stale.
  const styleSource = (row: number, col: number) =>
    getCell(data, masterOf(data, { col, row }))

  if (axis === 'row') {
    const newRows = Array.from({ length: count }, () =>
      data.columns.map((_, col) => createCellLike(styleSource(neighbour, col))),
    )
    const size = data.rows[neighbour] ?? data.rows[0]!
    return {
      ...data,
      cells: [...data.cells.slice(0, at), ...newRows, ...data.cells.slice(at)],
      merges,
      rows: [
        ...data.rows.slice(0, at),
        ...Array.from({ length: count }, () => ({ ...size })),
        ...data.rows.slice(at),
      ],
    }
  }

  const size = data.columns[neighbour] ?? data.columns[0]!
  return {
    ...data,
    cells: data.cells.map((cells, row) => [
      ...cells.slice(0, at),
      ...Array.from({ length: count }, () =>
        createCellLike(styleSource(row, neighbour)),
      ),
      ...cells.slice(at),
    ]),
    columns: [
      ...data.columns.slice(0, at),
      ...Array.from({ length: count }, () => ({ ...size })),
      ...data.columns.slice(at),
    ],
    merges,
  }
}

export const insertRows = (data: TableData, at: number, count = 1): TableData =>
  insertLines(data, 'row', at, count)

export const insertColumns = (
  data: TableData,
  at: number,
  count = 1,
): TableData => insertLines(data, 'col', at, count)
