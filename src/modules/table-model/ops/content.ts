import { MIN_COLUMN_WIDTH, MIN_ROW_HEIGHT } from '../create'
import { expandRange, masterOf } from '../range'
import type { CellAddress, CellObject, CellRange, CellStyle, TableData } from '../types'
import { updateCell, updateCellsInRange } from './update'

/** Applies style to the whole range, covered cells included, so they keep it after unmerge. */
export const setStyle = (data: TableData, range: CellRange, patch: Partial<CellStyle>): TableData =>
  updateCellsInRange(data, expandRange(data, range), (cell) => ({ ...cell, ...patch }))

/** Text replaces an object: a cell holds one or the other. */
export const setText = (data: TableData, address: CellAddress, text: string): TableData =>
  updateCell(data, masterOf(data, address), (cell) => ({ ...cell, object: null, text }))

/** An object replaces text (undo brings it back). `null` removes the object. */
export const setObject = (data: TableData, address: CellAddress, object: CellObject | null): TableData =>
  updateCell(data, masterOf(data, address), (cell) => ({ ...cell, object, text: object ? '' : cell.text }))

export const clearContent = (data: TableData, range: CellRange): TableData =>
  updateCellsInRange(data, expandRange(data, range), (cell) =>
    cell.text === '' && !cell.object ? cell : { ...cell, object: null, text: '' }
  )

export const setColumnWidth = (data: TableData, col: number, width: number): TableData => ({
  ...data,
  columns: data.columns.map((column, index) =>
    index === col ? { ...column, width: Math.max(MIN_COLUMN_WIDTH, Math.round(width)) } : column
  ),
})

export const setRowMinHeight = (data: TableData, row: number, minHeight: number): TableData => ({
  ...data,
  rows: data.rows.map((item, index) =>
    index === row ? { ...item, minHeight: Math.max(MIN_ROW_HEIGHT, Math.round(minHeight)) } : item
  ),
})
