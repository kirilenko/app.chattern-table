import type { CellAddress, CellRange } from '@/modules/table-model'

import { findCellLayout, type Rect, type TableLayout } from './layout'
import { frameCorners } from './overlays'

/** An object inside a cell: the cell (top-left of a merge) and the index in `cell.objects`. */
export type CellObjectRef = { cell: CellAddress; index: number }

type Point = { x: number; y: number }

export const sameObject = (a: CellObjectRef, b: CellObjectRef): boolean =>
  a.index === b.index && a.cell.row === b.cell.row && a.cell.col === b.cell.col

/** Rectangle of a range in table coordinates. */
export const rangeRect = (
  { colX, rowY }: TableLayout,
  range: CellRange,
): Rect => ({
  height: rowY[range.end.row + 1]! - rowY[range.start.row]!,
  width: colX[range.end.col + 1]! - colX[range.start.col]!,
  x: colX[range.start.col]!,
  y: rowY[range.start.row]!,
})

/** Where a cell object is drawn, in table coordinates. */
export const objectRect = (
  layout: TableLayout,
  { cell, index }: CellObjectRef,
): Rect | null =>
  findCellLayout(layout, cell)?.objects.find((item) => item.index === index) ??
  null

/** The cell object under a table-local point, skipping `hidden` (the one being dragged out). */
export const objectAt = (
  layout: TableLayout,
  local: Point,
  hidden: CellObjectRef | null,
): CellObjectRef | null => {
  for (const { address, objects } of layout.cells) {
    for (const slot of objects) {
      const inside =
        local.x >= slot.x &&
        local.x <= slot.x + slot.width &&
        local.y >= slot.y &&
        local.y <= slot.y + slot.height
      const ref = { cell: address, index: slot.index }
      if (inside && !(hidden && sameObject(hidden, ref))) return ref
    }
  }
  return null
}

/** The selection frame around a cell object: its drawn rectangle with a gap of 2 screen pixels. */
export const objectFrame = (rect: Rect, unit: Point): Rect => {
  const pad = 2 * unit.x
  return {
    height: rect.height + 2 * pad,
    width: rect.width + 2 * pad,
    x: rect.x - pad,
    y: rect.y - pad,
  }
}

/** Corner of `frame` within `radius` screen pixels of a table-local point (handle order of `frameCorners`). */
export const frameCornerAt = (
  frame: Rect,
  local: Point,
  unit: Point,
  radius: number,
): number | null => {
  const index = frameCorners(frame).findIndex(
    ([x, y]) =>
      Math.hypot((local.x - x) / unit.x, (local.y - y) / unit.y) <= radius,
  )
  return index >= 0 ? index : null
}
