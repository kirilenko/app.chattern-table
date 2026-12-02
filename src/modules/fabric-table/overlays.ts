import type { CellAddress, TableData } from '@/modules/table-model'

import {
  CURSOR_COLOR,
  CURSOR_WIDTH,
  DROP_COLOR,
  DROP_FILL,
  GRID_COLOR,
  GRID_WIDTH,
  SELECTION_FILL,
  TABLE_BACKGROUND,
} from './constants'
import { findCellLayout, type Rect, type TableLayout } from './layout'

/** Table background and the cells' own fills, under the content. */
export const drawFills = (
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  model: TableData,
) => {
  ctx.fillStyle = TABLE_BACKGROUND
  ctx.fillRect(0, 0, layout.width, layout.height)
  for (const { address, box } of layout.cells) {
    const { fill } = model.cells[address.row]![address.col]!
    if (!fill) continue
    ctx.fillStyle = fill
    ctx.fillRect(box.x, box.y, box.width, box.height)
  }
}

/** Each visible cell draws its right and bottom edge, so lines inside merges are skipped. */
export const drawGrid = (
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
) => {
  const half = GRID_WIDTH / 2
  const { height, width } = layout
  ctx.strokeStyle = GRID_COLOR
  ctx.lineWidth = GRID_WIDTH
  ctx.beginPath()
  for (const { box } of layout.cells) {
    const right = Math.min(box.x + box.width, width - half)
    const bottom = Math.min(box.y + box.height, height - half)
    ctx.moveTo(right, box.y)
    ctx.lineTo(right, box.y + box.height)
    ctx.moveTo(box.x, bottom)
    ctx.lineTo(box.x + box.width, bottom)
  }
  ctx.moveTo(half, 0)
  ctx.lineTo(half, height)
  ctx.moveTo(0, half)
  ctx.lineTo(width, half)
  ctx.stroke()
}

/** The selected range (tinted) and the cursor cell (framed). */
export const drawSelection = (
  ctx: CanvasRenderingContext2D,
  layout: TableLayout,
  range: Rect,
  cursor: CellAddress,
) => {
  ctx.fillStyle = SELECTION_FILL
  ctx.fillRect(range.x, range.y, range.width, range.height)
  const box = findCellLayout(layout, cursor)?.box
  if (!box) return
  const inset = CURSOR_WIDTH / 2
  ctx.strokeStyle = CURSOR_COLOR
  ctx.lineWidth = CURSOR_WIDTH
  ctx.strokeRect(
    box.x + inset,
    box.y + inset,
    box.width - CURSOR_WIDTH,
    box.height - CURSOR_WIDTH,
  )
}

/** Corners in handle order: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right. */
export const frameCorners = (frame: Rect): [number, number][] => [
  [frame.x, frame.y],
  [frame.x + frame.width, frame.y],
  [frame.x, frame.y + frame.height],
  [frame.x + frame.width, frame.y + frame.height],
]

/** A frame with corner squares around the selected cell object, like a selected board object. */
export const drawObjectFrame = (
  ctx: CanvasRenderingContext2D,
  frame: Rect,
  unit: { x: number; y: number },
) => {
  ctx.strokeStyle = CURSOR_COLOR
  ctx.lineWidth = 1.5 * unit.x
  ctx.strokeRect(frame.x, frame.y, frame.width, frame.height)
  const size = 7 * unit.x
  ctx.fillStyle = '#ffffff'
  for (const [cx, cy] of frameCorners(frame)) {
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size)
    ctx.strokeRect(cx - size / 2, cy - size / 2, size, size)
  }
}

/** Tint of the cell an object is about to be dropped into. */
export const drawDropFill = (ctx: CanvasRenderingContext2D, box: Rect) => {
  ctx.fillStyle = DROP_FILL
  ctx.fillRect(box.x, box.y, box.width, box.height)
}

/** Dashed frame of the drop target cell (drawn over the whole board). */
export const drawDropFrame = (ctx: CanvasRenderingContext2D, box: Rect) => {
  ctx.strokeStyle = DROP_COLOR
  ctx.lineWidth = CURSOR_WIDTH
  ctx.setLineDash([6, 4])
  ctx.strokeRect(
    box.x + CURSOR_WIDTH / 2,
    box.y + CURSOR_WIDTH / 2,
    box.width - CURSOR_WIDTH,
    box.height - CURSOR_WIDTH,
  )
}
