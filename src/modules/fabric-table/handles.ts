import type { fabric } from 'fabric'

import type { Axis, CellRange } from '@/modules/table-model'

import {
  CURSOR_COLOR,
  INSERT_HANDLE_COLOR,
  INSERT_HANDLE_HOVER_COLOR,
  INSERT_HANDLE_HOVER_RADIUS,
  INSERT_HANDLE_OFFSET,
  INSERT_HANDLE_RADIUS,
  LINE_HANDLE_COLOR,
  LINE_HANDLE_HOVER_COLOR,
  LINE_HANDLE_INSET,
  LINE_HANDLE_OFFSET,
  LINE_HANDLE_THICKNESS,
} from './constants'
import type { TableLayout } from './layout'

/** A "+" handle: insert a row or column before line `index` (`index === count` appends). Strips and
 * borders use the same shape for the row/column they belong to. */
export type InsertHandle = { axis: Axis; index: number }

/**
 * What the handles around a table are placed by: its layout and how many table units one screen pixel
 * is (handles keep their screen size at any zoom and table scale).
 */
export type HandleView = {
  layout: TableLayout
  unit: { x: number; y: number }
}

type Point = Pick<fabric.Point, 'x' | 'y'>

/**
 * Row/column selector strip at a table-local point: the strips run along the top (columns) and the
 * left (rows) edge, `extra` screen pixels of slack around them for fingers.
 */
export const lineHandleAt = (
  { layout: { colX, rowY }, unit }: HandleView,
  local: Point,
  extra: number,
): InsertHandle | null => {
  const near = (value: number, unitSize: number) => {
    const distance = -value / unitSize
    return (
      distance >= LINE_HANDLE_OFFSET - extra &&
      distance <= LINE_HANDLE_OFFSET + LINE_HANDLE_THICKNESS + extra
    )
  }
  const inside = (edges: number[], value: number, unitSize: number) => {
    const inset = LINE_HANDLE_INSET * unitSize
    for (let i = 0; i < edges.length - 1; i++) {
      if (value >= edges[i]! + inset && value <= edges[i + 1]! - inset) return i
    }
    return -1
  }
  if (near(local.y, unit.y)) {
    const col = inside(colX, local.x, unit.x)
    if (col >= 0) return { axis: 'col', index: col }
  }
  if (near(local.x, unit.x)) {
    const row = inside(rowY, local.y, unit.y)
    if (row >= 0) return { axis: 'row', index: row }
  }
  return null
}

/** The "+" handle within `radius` screen pixels of a table-local point. */
export const insertHandleAt = (
  { layout: { colX, rowY }, unit }: HandleView,
  local: Point,
  radius: number,
): InsertHandle | null => {
  const near = (x: number, y: number) =>
    Math.hypot((local.x - x) / unit.x, (local.y - y) / unit.y) <= radius
  const top = -INSERT_HANDLE_OFFSET * unit.y
  const left = -INSERT_HANDLE_OFFSET * unit.x
  const col = colX.findIndex((x) => near(x, top))
  if (col >= 0) return { axis: 'col', index: col }
  const row = rowY.findIndex((y) => near(left, y))
  if (row >= 0) return { axis: 'row', index: row }
  return null
}

/**
 * The row or column border within `tolerance` screen pixels of a table-local point: the column whose
 * right edge or the row whose bottom edge it is. At a crossing the nearer border wins.
 */
export const borderAt = (
  { layout, unit }: HandleView,
  local: Point,
  tolerance: number,
): InsertHandle | null => {
  const { height, width } = layout
  const nearest = (edges: number[], value: number, scale: number) => {
    let best: { distance: number; index: number } | null = null
    for (let i = 1; i < edges.length; i++) {
      const distance = Math.abs(value - edges[i]!) / scale
      if (distance <= tolerance && (!best || distance < best.distance))
        best = { distance, index: i - 1 }
    }
    return best
  }
  const insideY = local.y >= 0 && local.y <= height
  const insideX = local.x >= 0 && local.x <= width
  const col = insideY ? nearest(layout.colX, local.x, unit.x) : null
  const row = insideX ? nearest(layout.rowY, local.y, unit.y) : null
  if (col && (!row || col.distance <= row.distance))
    return { axis: 'col', index: col.index }
  if (row) return { axis: 'row', index: row.index }
  return null
}

/**
 * Strips above the columns and left of the rows: grey, light blue under the pointer, blue when the
 * whole row/column is selected.
 */
export const drawLineHandles = (
  ctx: CanvasRenderingContext2D,
  { layout: { colX, rowY }, unit }: HandleView,
  range: CellRange,
  hover: InsertHandle | null,
) => {
  const lastRow = rowY.length - 2
  const lastCol = colX.length - 2
  const fullColumns = range.start.row === 0 && range.end.row === lastRow
  const fullRows = range.start.col === 0 && range.end.col === lastCol
  const color = (axis: Axis, index: number) => {
    const [start, end, full] =
      axis === 'col'
        ? [range.start.col, range.end.col, fullColumns]
        : [range.start.row, range.end.row, fullRows]
    if (full && index >= start && index <= end) return CURSOR_COLOR
    if (hover?.axis === axis && hover.index === index)
      return LINE_HANDLE_HOVER_COLOR
    return LINE_HANDLE_COLOR
  }
  const strip = (x: number, y: number, width: number, height: number) => {
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, Math.min(width, height) / 2)
    ctx.fill()
  }

  const top = -(LINE_HANDLE_OFFSET + LINE_HANDLE_THICKNESS) * unit.y
  const left = -(LINE_HANDLE_OFFSET + LINE_HANDLE_THICKNESS) * unit.x
  for (let i = 0; i < colX.length - 1; i++) {
    const inset = LINE_HANDLE_INSET * unit.x
    const width = colX[i + 1]! - colX[i]! - 2 * inset
    if (width <= 0) continue
    ctx.fillStyle = color('col', i)
    strip(colX[i]! + inset, top, width, LINE_HANDLE_THICKNESS * unit.y)
  }
  for (let i = 0; i < rowY.length - 1; i++) {
    const inset = LINE_HANDLE_INSET * unit.y
    const height = rowY[i + 1]! - rowY[i]! - 2 * inset
    if (height <= 0) continue
    ctx.fillStyle = color('row', i)
    strip(left, rowY[i]! + inset, LINE_HANDLE_THICKNESS * unit.x, height)
  }
}

/** Small dots on every row/column border outside the table; the hovered one becomes a "+". */
export const drawInsertHandles = (
  ctx: CanvasRenderingContext2D,
  { layout: { colX, height, rowY, width }, unit }: HandleView,
  hover: InsertHandle | null,
) => {
  const top = -INSERT_HANDLE_OFFSET * unit.y
  const left = -INSERT_HANDLE_OFFSET * unit.x
  const dot = (x: number, y: number, radius: number) => {
    ctx.beginPath()
    ctx.ellipse(x, y, radius * unit.x, radius * unit.y, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = INSERT_HANDLE_COLOR
  colX.forEach((x, i) => {
    if (hover?.axis !== 'col' || hover.index !== i)
      dot(x, top, INSERT_HANDLE_RADIUS)
  })
  rowY.forEach((y, i) => {
    if (hover?.axis !== 'row' || hover.index !== i)
      dot(left, y, INSERT_HANDLE_RADIUS)
  })
  if (!hover) return

  const x = hover.axis === 'col' ? colX[hover.index]! : left
  const y = hover.axis === 'row' ? rowY[hover.index]! : top
  // Where the new line will appear.
  ctx.strokeStyle = INSERT_HANDLE_HOVER_COLOR
  ctx.lineWidth = 2 * Math.max(unit.x, unit.y)
  ctx.beginPath()
  if (hover.axis === 'col') {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
  } else {
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.stroke()

  ctx.fillStyle = INSERT_HANDLE_HOVER_COLOR
  dot(x, y, INSERT_HANDLE_HOVER_RADIUS)
  const arm = (INSERT_HANDLE_HOVER_RADIUS - 4) * Math.max(unit.x, unit.y)
  ctx.strokeStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(x - arm, y)
  ctx.lineTo(x + arm, y)
  ctx.moveTo(x, y - arm)
  ctx.lineTo(x, y + arm)
  ctx.stroke()
}
