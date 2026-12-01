import { colCount, rowCount } from './create'
import {
  addressEquals,
  cellArea,
  isCovered,
  isInsideTable,
  masterOf,
} from './range'
import type { CellAddress, Direction, TableData } from './types'

/**
 * Arrow key step. A merged cell is jumped over as a whole: going down from a 2×2 merge lands
 * in the row right below it. At the table edge the cursor stays where it is.
 */
export const move = (
  data: TableData,
  from: CellAddress,
  direction: Direction,
): CellAddress => {
  const current = masterOf(data, from)
  const area = cellArea(data, current)
  const target: CellAddress = (() => {
    switch (direction) {
      case 'down':
        return { col: from.col, row: area.end.row + 1 }
      case 'left':
        return { col: area.start.col - 1, row: from.row }
      case 'right':
        return { col: area.end.col + 1, row: from.row }
      case 'up':
        return { col: from.col, row: area.start.row - 1 }
    }
  })()
  return isInsideTable(data, target) ? masterOf(data, target) : current
}

/**
 * Tab / Shift+Tab order: visible cells row by row. Returns `null` past the last (or before the first) cell,
 * so the caller decides what to do (Tab in the last cell adds a row).
 */
export const tabStep = (
  data: TableData,
  from: CellAddress,
  backwards = false,
): CellAddress | null => {
  const cols = colCount(data)
  const total = rowCount(data) * cols
  const current = masterOf(data, from)
  const step = backwards ? -1 : 1
  for (
    let index = current.row * cols + current.col + step;
    index >= 0 && index < total;
    index += step
  ) {
    const address = { col: index % cols, row: Math.floor(index / cols) }
    if (!isCovered(data, address) && !addressEquals(address, current))
      return address
  }
  return null
}
