import { fabric } from 'fabric'

import {
  type CellAddress,
  type CellObject,
  type CellRange,
  createTable,
  masterOf,
  replaceObject,
  setText,
  type TableData,
} from '@/modules/table-model'

import { CellChildren } from './cell-children'
import { cellTextboxOptions, serializedSize } from './cell-content'
import { TABLE_BACKGROUND } from './constants'
import {
  borderAt,
  drawInsertHandles,
  drawLineHandles,
  type HandleView,
  type InsertHandle,
  insertHandleAt,
  lineHandleAt,
} from './handles'
import {
  columnAt,
  computeLayout,
  findCellLayout,
  fitColumnWidth,
  type Rect,
  rowAt,
  type TableLayout,
  USER_SIZED_KEY,
} from './layout'
import {
  drawDropFill,
  drawDropFrame,
  drawGrid,
  drawObjectFrame,
  drawSelection,
  frameCorners,
} from './overlays'

export type { InsertHandle }

/** Table-mode state drawn over the table; runtime only, never serialized. */
export type TableSelection = {
  /** The active cell (top-left of a merge). */
  cursor: CellAddress
  /** Selected range, already expanded to whole merges. */
  range: CellRange
}

/** An object inside a cell: the cell (top-left of a merge) and the index in `cell.objects`. */
export type CellObjectRef = { cell: CellAddress; index: number }

export type TableOptions = fabric.IObjectOptions & {
  model?: TableData
  tableId?: string
}

export type SerializedTable = Record<string, unknown> & {
  model: TableData
  tableId: string
  type: 'table'
}

type Callback<T> = (value: T) => void

/**
 * A table on the board: one fabric object that owns its children like `fabric.Group` does.
 * Cell texts are internal `fabric.Textbox`es and cell objects are internal fabric objects;
 * none of them is added to the canvas, the table renders them itself.
 */
export class Table extends fabric.Object {
  /** Named `model`, not `data`: `fabric.Object#data` is left free for the app's own use. */
  declare model: TableData
  declare tableId: string
  declare selection: TableSelection | null
  /** Cell whose text is being edited in place: its own text is hidden, the editor draws it. */
  declare editingCell: CellAddress | null
  /** Highlighted "+" handle under the pointer (table mode only). */
  declare insertHover: InsertHandle | null
  /** Row/column selector strip under the pointer (table mode only). */
  declare lineHover: InsertHandle | null
  /** Cell highlighted while an object is dragged over it (drop target). */
  declare dropCell: CellAddress | null
  /** Object selected inside a cell (table mode): it can be dragged out, deleted or moved to the board. */
  declare selectedObject: CellObjectRef | null
  /**
   * Object being dragged out of its cell: not drawn and not hit, but still in the model, so the layout
   * (and the cell under the pointer) stays as the user saw it until the drop.
   */
  declare hiddenObject: CellObjectRef | null
  declare tableLayout: TableLayout

  declare private children: CellChildren

  constructor(options?: TableOptions) {
    super(options)
  }

  /** `canvas.loadFromJSON()` and `clone()` land here; calls back once cell objects are loaded. */
  static fromObject(object: SerializedTable, callback: Callback<Table>) {
    const table = new Table(object)
    table.whenObjectsReady(() => callback(table))
  }

  override initialize(options?: TableOptions) {
    super.initialize(options)
    this.model = options?.model ?? createTable(3, 3)
    this.tableId = options?.tableId ?? crypto.randomUUID()
    this.selection = null
    this.editingCell = null
    this.insertHover = null
    this.lineHover = null
    this.dropCell = null
    this.selectedObject = null
    this.hiddenObject = null
    this.children = new CellChildren(() => {
      this.children.sync(this.model, this.tableLayout)
      this.dirty = true
      this.canvas?.requestRenderAll()
    })
    this.relayout()
    return this
  }

  /** Replaces the model (every edit goes through here) and lays the table out again. */
  setModel(model: TableData) {
    if (model === this.model) return
    this.model = model
    this.relayout()
  }

  setSelection(selection: TableSelection | null) {
    this.selection = selection
    this.dirty = true
  }

  setEditingCell(address: CellAddress | null) {
    this.editingCell = address
    this.dirty = true
  }

  /** Returns whether the highlighted handle changed (the canvas needs a redraw). */
  setInsertHover(handle: InsertHandle | null): boolean {
    const same =
      handle?.axis === this.insertHover?.axis &&
      handle?.index === this.insertHover?.index
    if (same) return false
    this.insertHover = handle
    this.dirty = true
    return true
  }

  /** Table units per screen pixel along x and y (handles and hit areas keep their screen size). */
  private screenUnits(): { x: number; y: number } {
    const zoom = this.canvas?.getZoom() ?? 1
    return {
      x: 1 / (Math.abs(this.scaleX ?? 1) * zoom),
      y: 1 / (Math.abs(this.scaleY ?? 1) * zoom),
    }
  }

  /** Returns whether the hovered row/column strip changed (the canvas needs a redraw). */
  setLineHover(handle: InsertHandle | null): boolean {
    const same =
      handle?.axis === this.lineHover?.axis &&
      handle?.index === this.lineHover?.index
    if (same) return false
    this.lineHover = handle
    this.dirty = true
    return true
  }

  /** Where the handles around the table are: the layout and the screen pixel size in table units. */
  private handleView(): HandleView {
    return { layout: this.tableLayout, unit: this.screenUnits() }
  }

  /** Row/column selector strip at a table-local point (`extra` screen pixels of slack for fingers). */
  lineHandleAt(local: fabric.Point, extra: number): InsertHandle | null {
    return lineHandleAt(this.handleView(), local, extra)
  }

  /** The "+" handle within `radius` screen pixels of a table-local point. */
  insertHandleAt(local: fabric.Point, radius: number): InsertHandle | null {
    return insertHandleAt(this.handleView(), local, radius)
  }

  /** The row or column border within `tolerance` screen pixels of a table-local point. */
  borderAt(local: fabric.Point, tolerance: number): InsertHandle | null {
    return borderAt(this.handleView(), local, tolerance)
  }

  /**
   * Where the text of a cell is (or would be, when the cell is empty) in table coordinates.
   * An empty cell is laid out with one space, so the editor lands where the first letter will appear.
   */
  textRect(address: CellAddress): Rect {
    const own = findCellLayout(this.tableLayout, address)?.text
    if (own) return own
    const probe = computeLayout(
      setText(this.model, address, ' '),
      this.children.measure(),
    )
    return findCellLayout(probe, address)!.text!
  }

  /** Table coordinates (0, 0 = top-left corner) to a scene point. */
  toScenePoint(x: number, y: number): fabric.Point {
    return fabric.util.transformPoint(
      new fabric.Point(x - this.width! / 2, y - this.height! / 2),
      this.calcTransformMatrix(),
    )
  }

  /** Cell under a scene point (works with rotation, scale and zoom), resolved to the merge's top-left. */
  cellAt(point: fabric.Point): CellAddress | null {
    const local = this.toTablePoint(point)
    const col = columnAt(this.tableLayout, local.x)
    const row = rowAt(this.tableLayout, local.y)
    if (col < 0 || row < 0) return null
    return masterOf(this.model, { col, row })
  }

  /** Scene point to table coordinates with (0, 0) at the table's top-left corner. */
  toTablePoint(point: fabric.Point): fabric.Point {
    const inverse = fabric.util.invertTransform(this.calcTransformMatrix())
    const local = fabric.util.transformPoint(point, inverse)
    return new fabric.Point(
      local.x + this.width! / 2,
      local.y + this.height! / 2,
    )
  }

  /** Rectangle of a range in table coordinates. */
  rangeRect(range: CellRange): Rect {
    const { colX, rowY } = this.tableLayout
    return {
      height: rowY[range.end.row + 1]! - rowY[range.start.row]!,
      width: colX[range.end.col + 1]! - colX[range.start.col]!,
      x: colX[range.start.col]!,
      y: rowY[range.start.row]!,
    }
  }

  /** Hides a cell object while it is dragged out (the layout stays as it was under the pointer). */
  setHiddenObject(ref: CellObjectRef | null) {
    this.hiddenObject = ref
    this.dirty = true
  }

  private isHidden(cell: CellAddress, index: number): boolean {
    const hidden = this.hiddenObject
    return (
      !!hidden &&
      hidden.index === index &&
      hidden.cell.row === cell.row &&
      hidden.cell.col === cell.col
    )
  }

  setSelectedObject(ref: CellObjectRef | null) {
    this.selectedObject = ref
    this.dirty = true
  }

  /** The selection frame around a cell object: its drawn rectangle with a small gap. */
  private objectFrame(ref: CellObjectRef): Rect | null {
    const rect = this.objectRect(ref)
    if (!rect) return null
    const pad = 2 * this.screenUnits().x
    return {
      height: rect.height + 2 * pad,
      width: rect.width + 2 * pad,
      x: rect.x - pad,
      y: rect.y - pad,
    }
  }

  /** Corner handle of the selected object within `radius` screen pixels of a table-local point. */
  objectHandleAt(local: fabric.Point, radius: number): number | null {
    if (this.hiddenObject) return null
    const frame = this.selectedObject && this.objectFrame(this.selectedObject)
    if (!frame) return null
    const unit = this.screenUnits()
    const index = frameCorners(frame).findIndex(
      ([x, y]) =>
        Math.hypot((local.x - x) / unit.x, (local.y - y) / unit.y) <= radius,
    )
    return index >= 0 ? index : null
  }

  /**
   * `model` with the cell object shown `displayWidth` wide (aspect kept): its own scale changes and it
   * is marked as sized by the user. The live fabric object is reused, nothing is enlivened again.
   */
  withObjectWidth(
    model: TableData,
    { cell, index }: CellObjectRef,
    displayWidth: number,
  ): TableData {
    const serialized = model.cells[cell.row]?.[cell.col]?.objects[index]
    if (!serialized) return model
    const natural = serializedSize(serialized)
    if (natural.width <= 0) return model
    const factor = displayWidth / natural.width
    const resized: CellObject = {
      ...serialized,
      scaleX: Number(serialized.scaleX ?? 1) * factor,
      scaleY: Number(serialized.scaleY ?? 1) * factor,
      [USER_SIZED_KEY]: true,
    }
    const live = this.children.liveObjectFor(serialized)
    if (live) this.children.adopt(resized, live)
    return replaceObject(model, cell, index, resized)
  }

  /** Where a cell object is drawn, in table coordinates. */
  objectRect({ cell, index }: CellObjectRef): Rect | null {
    const slot = findCellLayout(this.tableLayout, cell)?.objects.find(
      (item) => item.index === index,
    )
    return slot ?? null
  }

  /** Returns whether the highlighted drop cell changed (the canvas needs a redraw). */
  setDropCell(address: CellAddress | null): boolean {
    const same =
      address?.row === this.dropCell?.row && address?.col === this.dropCell?.col
    if (same) return false
    this.dropCell = address
    this.dirty = true
    return true
  }

  /** The cell object under a table-local point: its cell and index in `cell.objects`. */
  objectAt(local: fabric.Point): CellObjectRef | null {
    for (const { address, objects } of this.tableLayout.cells) {
      for (const slot of objects) {
        const inside =
          local.x >= slot.x &&
          local.x <= slot.x + slot.width &&
          local.y >= slot.y &&
          local.y <= slot.y + slot.height
        if (inside && !this.isHidden(address, slot.index))
          return { cell: address, index: slot.index }
      }
    }
    return null
  }

  /** The fabric object the table draws for a serialized cell object, if it is loaded. */
  liveObjectFor(serialized: CellObject): fabric.Object | undefined {
    return this.children.liveObjectFor(serialized)
  }

  /**
   * Uses an already created fabric object for a serialized cell object (an image just loaded from a file,
   * an object dropped from the board), so it is not enlivened and decoded a second time.
   */
  adoptLiveObject(serialized: CellObject, live: fabric.Object) {
    this.children.adopt(serialized, live)
  }

  /** Calls back once every cell object (image) is loaded. */
  whenObjectsReady(callback: () => void) {
    this.children.whenReady(callback)
  }

  override toObject(propertiesToInclude?: string[]): SerializedTable {
    const base = super.toObject(propertiesToInclude) as SerializedTable
    return { ...base, model: this.model, tableId: this.tableId }
  }

  /** Width that fits the widest cell of the column (`null` for an empty column). */
  fitColumnWidth(col: number): number | null {
    // fabric.Text never wraps: its width is the longest line, measured with the cell's font.
    const line = new fabric.Text('', {})
    return fitColumnWidth(
      this.model,
      col,
      this.children.measure(),
      (text, cell) => {
        const { fontFamily, fontSize, fontStyle, fontWeight, lineHeight } =
          cellTextboxOptions(cell)
        line.set({
          fontFamily,
          fontSize,
          fontStyle,
          fontWeight,
          lineHeight,
          text,
        })
        line.initDimensions()
        return line.width!
      },
    )
  }

  relayout() {
    this.tableLayout = computeLayout(this.model, this.children.measure())
    this.width = this.tableLayout.width
    this.height = this.tableLayout.height
    this.children.sync(this.model, this.tableLayout)
    this.children.load(this.model)
    this.setCoords()
    this.dirty = true
  }

  override _render(ctx: CanvasRenderingContext2D) {
    const { cells } = this.tableLayout
    const width = this.width!
    const height = this.height!

    ctx.save()
    ctx.translate(-width / 2, -height / 2)
    ctx.fillStyle = TABLE_BACKGROUND
    ctx.fillRect(0, 0, width, height)
    for (const { address, box } of cells) {
      const { fill } = this.model.cells[address.row]![address.col]!
      if (!fill) continue
      ctx.fillStyle = fill
      ctx.fillRect(box.x, box.y, box.width, box.height)
    }
    ctx.restore()

    this.children.render(
      ctx,
      this.model,
      this.tableLayout,
      (cell, index) => !this.isHidden(cell, index),
      this.editingCell,
    )

    ctx.save()
    ctx.translate(-width / 2, -height / 2)
    drawGrid(ctx, this.tableLayout)
    this.renderTableMode(ctx)
    const drop = this.dropBox()
    if (drop) drawDropFill(ctx, drop)
    ctx.restore()
  }

  /** The cell an object is about to be dropped into: tinted by the table, framed over the board. */
  private dropBox(): Rect | null {
    return this.dropCell
      ? (findCellLayout(this.tableLayout, this.dropCell)?.box ?? null)
      : null
  }

  /** Selection, row/column strips, "+" handles and the selected object, in table coordinates. */
  private renderTableMode(ctx: CanvasRenderingContext2D) {
    const { selection } = this
    if (!selection) return
    drawSelection(
      ctx,
      this.tableLayout,
      this.rangeRect(selection.range),
      selection.cursor,
    )
    // While dragged out, the object is drawn by the canvas; no frame around its empty slot.
    const frame =
      !this.hiddenObject &&
      this.selectedObject &&
      this.objectFrame(this.selectedObject)
    if (frame) drawObjectFrame(ctx, frame, this.screenUnits())
    const view = this.handleView()
    drawLineHandles(ctx, view, selection.range, this.lineHover)
    drawInsertHandles(ctx, view, this.insertHover)
  }

  /**
   * Frame of the drop target cell, drawn after the whole board (`after:render`): the dragged object
   * lies on top of the table and, with the finger, would hide a highlight drawn by the table itself.
   */
  renderDropFrame(ctx: CanvasRenderingContext2D) {
    const v = this.canvas?.viewportTransform
    const box = this.dropBox()
    if (!box || !v) return
    ctx.save()
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = v
    ctx.transform(a, b, c, d, e, f)
    this.transform(ctx)
    ctx.translate(-this.width! / 2, -this.height! / 2)
    drawDropFrame(ctx, box)
    ctx.restore()
  }
}

Object.assign(Table.prototype, {
  cacheProperties: [...fabric.Object.prototype.cacheProperties!, 'model'],
  // A mirrored table (mirrored text) is never wanted: dragging a handle past the opposite side stops.
  lockScalingFlip: true,
  // No bitmap cache: a cached table is drawn as an image at fractional coordinates and its text gets
  // blurry (well visible on retina). Children are drawn directly for the same reason.
  objectCaching: false,
  stateProperties: [...fabric.Object.prototype.stateProperties!, 'model'],
  strokeWidth: 0,
  type: 'table',
})

type TableClass = typeof Table

declare module 'fabric' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace fabric {
    let Table: TableClass
  }
}

/**
 * Makes `canvas.loadFromJSON()` / `fabric.util.enlivenObjects()` recognise `type: 'table'`.
 * Safe to call more than once.
 */
export const registerTable = () => {
  fabric.Table = Table
}
