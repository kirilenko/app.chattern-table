import { addressEquals, expandRange, findMerge, getCell, isSingleCell, rangeContainsRange, rangesIntersect, visibleCellsIn } from '../range'
import type { CellAddress, CellObject, CellRange, TableData } from '../types'
import { updateCellsInRange } from './update'

/**
 * Merges the range (expanded to whole merges). Texts of all visible cells are joined with a line break,
 * so nothing typed during a lesson is lost (Excel keeps only the first value). If there is no text,
 * the first object is kept. Other cells are cleared, so "unmerge" does not resurrect old content.
 */
export const mergeCells = (data: TableData, range: CellRange): TableData => {
  const area = expandRange(data, range)
  if (isSingleCell(area)) return data

  const visible = visibleCellsIn(data, area).map((address) => getCell(data, address))
  const texts = visible.map((cell) => cell.text).filter((text) => text.trim() !== '')
  const object: CellObject | null = texts.length ? null : (visible.find((cell) => cell.object)?.object ?? null)
  const text = texts.join('\n')

  const cleared = updateCellsInRange(data, area, (cell, address) =>
    addressEquals(address, area.start) ? { ...cell, object, text } : { ...cell, object: null, text: '' }
  )
  return {
    ...cleared,
    merges: [...data.merges.filter((merge) => !rangeContainsRange(area, merge)), area],
  }
}

/** Removes the merge at `address`; the freed cells take the style of the former merged cell. */
export const unmergeCell = (data: TableData, address: CellAddress): TableData => {
  const merge = findMerge(data, address)
  if (!merge) return data
  const { align, fill, valign } = getCell(data, merge.start)
  const restyled = updateCellsInRange(data, merge, (cell, at) =>
    addressEquals(at, merge.start) ? cell : { ...cell, align, fill, valign }
  )
  return { ...restyled, merges: data.merges.filter((m) => m !== merge) }
}

/** Removes every merge touching the range (paste over part of a merge unmerges it first). */
export const unmergeRange = (data: TableData, range: CellRange): TableData =>
  data.merges
    .filter((merge) => rangesIntersect(merge, range))
    .reduce((next, merge) => unmergeCell(next, merge.start), data)

/** Merge button state: the range covers more than one visible cell. */
export const canMerge = (data: TableData, range: CellRange): boolean =>
  visibleCellsIn(data, expandRange(data, range)).length > 1

/** Unmerge button state: the range contains at least one merge. */
export const canUnmerge = (data: TableData, range: CellRange): boolean =>
  data.merges.some((merge) => rangesIntersect(merge, range))
