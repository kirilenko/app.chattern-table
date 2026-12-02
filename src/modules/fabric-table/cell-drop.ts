import { fabric } from 'fabric'

import type { CellAddress } from '@/modules/table-model'

import { Table } from './table'

/** How long an object must stay over a table before the cell under it becomes a drop target. */
export const DROP_DWELL_MS = 500

export type TableHit = { cell: CellAddress; table: Table }

/**
 * Topmost table with a cell under the scene point. `exclude` is the dragged object: a table is never
 * a drop target for itself, so a table cannot be put into its own cell.
 */
export const findTableAt = (
  canvas: fabric.Canvas,
  point: fabric.Point,
  exclude?: fabric.Object,
): TableHit | null => {
  const objects = canvas.getObjects()
  for (let i = objects.length - 1; i >= 0; i--) {
    const object = objects[i]
    if (!(object instanceof Table) || object === exclude) continue
    const cell = object.cellAt(point)
    if (cell) return { cell, table: object }
  }
  return null
}

type DropHandler = (
  table: Table,
  cell: CellAddress,
  object: fabric.Object,
) => void

/**
 * Board object → cell: drag any object (shape, drawing, image, another table) over a table, hold it
 * for a moment, the cell under the pointer lights up, release to put the object into it.
 * The pause keeps objects that are only moved across a table (or placed over it as an annotation)
 * on the board. Groups of selected objects are not dropped.
 */
export class BoardToCellDrop {
  private readonly canvas: fabric.Canvas
  private readonly onDrop: DropHandler
  private moving: fabric.Object | null = null
  private hit: TableHit | null = null
  /** The table the object has stayed over long enough. */
  private armed: Table | null = null
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(canvas: fabric.Canvas, onDrop: DropHandler) {
    this.canvas = canvas
    this.onDrop = onDrop
    canvas.on('object:moving', this.onMoving)
    canvas.on('mouse:up', this.onMouseUp)
    canvas.on('after:render', this.onAfterRender)
  }

  dispose() {
    this.reset()
    this.canvas.off('object:moving', this.onMoving)
    this.canvas.off('mouse:up', this.onMouseUp)
    this.canvas.off('after:render', this.onAfterRender)
  }

  private onMoving = (opt: fabric.IEvent) => {
    const object = opt.target
    if (
      !object ||
      object.excludeFromExport ||
      object.type === 'activeSelection'
    )
      return
    this.moving = object
    const pointer = opt.absolutePointer ?? this.canvas.getPointer(opt.e)
    const hit = findTableAt(
      this.canvas,
      new fabric.Point(pointer.x, pointer.y),
      object,
    )
    const previous = this.hit
    this.hit = hit

    if (!hit) {
      this.disarm()
      return
    }
    if (previous?.table !== hit.table) {
      // The board keeps object stacking, so an older object would slide under the table and the user
      // would not see what they are about to drop. Over a table the dragged object goes on top.
      const objects = this.canvas.getObjects()
      if (objects.indexOf(object) < objects.indexOf(hit.table))
        this.canvas.bringToFront(object)
      // Entered another table: start waiting again.
      this.disarm()
      this.timer = setTimeout(() => {
        this.timer = null
        this.armed = hit.table
        this.highlight()
      }, DROP_DWELL_MS)
      return
    }
    this.highlight()
  }

  private onMouseUp = () => {
    const { armed, hit, moving } = this
    this.reset()
    if (!armed || !hit || !moving || hit.table !== armed) return
    this.canvas.discardActiveObject()
    this.canvas.remove(moving)
    this.onDrop(hit.table, hit.cell, moving)
  }

  /** The target cell frame goes over the dragged object, so it stays visible under the object. */
  private onAfterRender = (
    opt: fabric.IEvent & { ctx?: CanvasRenderingContext2D },
  ) => {
    if (this.armed && opt.ctx) this.armed.renderDropFrame(opt.ctx)
  }

  private highlight() {
    if (!this.armed || this.hit?.table !== this.armed) return
    if (this.armed.setDropCell(this.hit.cell)) this.canvas.requestRenderAll()
  }

  private disarm() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.armed?.setDropCell(null)) this.canvas.requestRenderAll()
    this.armed = null
  }

  private reset() {
    this.disarm()
    this.moving = null
    this.hit = null
  }
}
