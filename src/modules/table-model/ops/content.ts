import { MIN_COLUMN_WIDTH, MIN_ROW_HEIGHT } from '../create'
import { expandRange, masterOf } from '../range'
import type {
  CellAddress,
  CellObject,
  CellRange,
  CellStyle,
  TableData,
} from '../types'
import { updateCell, updateCellsInRange } from './update'

/** Applies style to the whole range, covered cells included, so they keep it after unmerge. */
export const setStyle = (
  data: TableData,
  range: CellRange,
  patch: Partial<CellStyle>,
): TableData =>
  updateCellsInRange(data, expandRange(data, range), (cell) => ({
    ...cell,
    ...patch,
  }))

export const setText = (
  data: TableData,
  address: CellAddress,
  text: string,
): TableData =>
  updateCell(data, masterOf(data, address), (cell) => ({ ...cell, text }))

/** Appends an object to the cell (dropped from the board, picked from a file, pasted). */
export const addObject = (
  data: TableData,
  address: CellAddress,
  object: CellObject,
): TableData =>
  updateCell(data, masterOf(data, address), (cell) => ({
    ...cell,
    objects: [...cell.objects, object],
  }))

/** Removes the object at `index` (dragged out of the cell back to the board, or deleted). */
export const removeObject = (
  data: TableData,
  address: CellAddress,
  index: number,
): TableData =>
  updateCell(data, masterOf(data, address), (cell) => ({
    ...cell,
    objects: cell.objects.filter((_, i) => i !== index),
  }))

/** Replaces an object in place (e.g. after it was edited on the board and put back). */
export const replaceObject = (
  data: TableData,
  address: CellAddress,
  index: number,
  object: CellObject,
): TableData =>
  updateCell(data, masterOf(data, address), (cell) => ({
    ...cell,
    objects: cell.objects.map((item, i) => (i === index ? object : item)),
  }))

export const clearContent = (data: TableData, range: CellRange): TableData =>
  updateCellsInRange(data, expandRange(data, range), (cell) =>
    cell.text === '' && !cell.objects.length
      ? cell
      : { ...cell, objects: [], text: '' },
  )

/** Same model back when the width does not change: no needless re-render or undo step. */
export const setColumnWidth = (
  data: TableData,
  col: number,
  width: number,
): TableData => {
  const next = Math.max(MIN_COLUMN_WIDTH, Math.round(width))
  if (data.columns[col]?.width === next) return data
  return {
    ...data,
    columns: data.columns.map((column, index) =>
      index === col ? { ...column, width: next } : column,
    ),
  }
}

/** Same model back when the height does not change. */
export const setRowMinHeight = (
  data: TableData,
  row: number,
  minHeight: number,
): TableData => {
  const next = Math.max(MIN_ROW_HEIGHT, Math.round(minHeight))
  if (data.rows[row]?.minHeight === next) return data
  return {
    ...data,
    rows: data.rows.map((item, index) =>
      index === row ? { ...item, minHeight: next } : item,
    ),
  }
}
