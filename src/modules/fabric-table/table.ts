import { fabric } from 'fabric'

import {
  type Axis,
  type Cell,
  type CellAddress,
  type CellObject,
  type CellRange,
  colCount,
  createTable,
  masterOf,
  replaceObject,
  rowCount,
  setText,
  type TableData,
} from '@/modules/table-model'

import {
  CURSOR_COLOR,
  CURSOR_WIDTH,
  DROP_COLOR,
  DROP_FILL,
  FONT_FAMILY,
  FONT_SIZE,
  GRID_COLOR,
  GRID_WIDTH,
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
  LINE_HEIGHT,
  SELECTION_FILL,
  TABLE_BACKGROUND,
  TEXT_COLOR,
} from './constants'
import {
  columnAt,
  computeLayout,
  findCellLayout,
  fitColumnWidth,
  type Measure,
  type Rect,
  rowAt,
  type TableLayout,
  USER_SIZED_KEY,
} from './layout'

/** Table-mode state drawn over the table; runtime only, never serialized. */
export type TableSelection = {
  /** The active cell (top-left of a merge). */
  cursor: CellAddress
  /** Selected range, already expanded to whole merges. */
  range: CellRange
}

/** A "+" handle: insert a row or column before line `index` (`index === count` appends). */
export type InsertHandle = { axis: Axis; index: number }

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

/** Text look of a cell; the in-place editor uses the same options, so text does not jump. */
export const cellTextboxOptions = (cell: Cell): fabric.ITextboxOptions => ({
  fill: cell.color ?? TEXT_COLOR,
  fontFamily: FONT_FAMILY,
  fontSize: cell.fontSize ?? FONT_SIZE,
  fontStyle: cell.italic ? 'italic' : 'normal',
  fontWeight: cell.bold ? 'bold' : 'normal',
  lineHeight: LINE_HEIGHT,
  originX: 'left',
  originY: 'top',
  textAlign: cell.align,
  underline: !!cell.underline,
})

/**
 * Wraps the text to `width` by words; when a single word is longer than the cell (a long word in a big
 * font) the text is broken by letters instead of sticking out into the next cell.
 */
export const wrapToWidth = (textbox: fabric.Textbox, width: number) => {
  textbox.set({ splitByGrapheme: false, width })
  textbox.initDimensions()
  if ((textbox.dynamicMinWidth ?? 0) > width) {
    textbox.set({ splitByGrapheme: true, width })
    textbox.initDimensions()
  }
}

/** Bounding size of a serialized object, taking its scale, stroke and rotation into account. */
const serializedSize = (
  object: CellObject,
): { height: number; width: number } => {
  const stroke = Number(object.strokeWidth ?? 0)
  const width =
    (Number(object.width ?? 0) + stroke) * Math.abs(Number(object.scaleX ?? 1))
  const height =
    (Number(object.height ?? 0) + stroke) * Math.abs(Number(object.scaleY ?? 1))
  const angle = fabric.util.degreesToRadians(Number(object.angle ?? 0))
  const cos = Math.abs(Math.cos(angle))
  const sin = Math.abs(Math.sin(angle))
  return {
    height: width * sin + height * cos,
    width: width * cos + height * sin,
  }
}

const allCellObjects = (data: TableData): CellObject[] =>
  data.cells.flatMap((cells) => cells.flatMap((cell) => cell.objects))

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

  declare private textboxes: Map<string, fabric.Textbox>
  declare private measuringTextbox: fabric.Textbox
  declare private liveObjects: WeakMap<CellObject, fabric.Object>
  declare private loading: Set<CellObject>
  declare private readyCallbacks: (() => void)[]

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
    this.textboxes = new Map()
    this.measuringTextbox = new fabric.Textbox('', {})
    this.liveObjects = new WeakMap()
    this.loading = new Set()
    this.readyCallbacks = []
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

  /**
   * Row/column selector strip at a table-local point: the strips run along the top (columns) and the
   * left (rows) edge, `extra` screen pixels of slack around them for fingers.
   */
  lineHandleAt(local: fabric.Point, extra: number): InsertHandle | null {
    const unit = this.screenUnits()
    const { colX, rowY } = this.tableLayout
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
        if (value >= edges[i]! + inset && value <= edges[i + 1]! - inset)
          return i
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
  insertHandleAt(local: fabric.Point, radius: number): InsertHandle | null {
    const unit = this.screenUnits()
    const { colX, rowY } = this.tableLayout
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
  borderAt(local: fabric.Point, tolerance: number): InsertHandle | null {
    const unit = this.screenUnits()
    const width = this.width!
    const height = this.height!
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
    const col = insideY ? nearest(this.tableLayout.colX, local.x, unit.x) : null
    const row = insideX ? nearest(this.tableLayout.rowY, local.y, unit.y) : null
    if (col && (!row || col.distance <= row.distance))
      return { axis: 'col', index: col.index }
    if (row) return { axis: 'row', index: row.index }
    return null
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
      this.measure(),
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

  /**
   * Uses an already created fabric object for a serialized cell object (an image just loaded from a file,
   * an object dropped from the board), so it is not enlivened and decoded a second time.
   */
  /** Returns whether the highlighted drop cell changed (the canvas needs a redraw). */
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

  /** Corners in handle order: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right. */
  private static frameCorners(frame: Rect): [number, number][] {
    return [
      [frame.x, frame.y],
      [frame.x + frame.width, frame.y],
      [frame.x, frame.y + frame.height],
      [frame.x + frame.width, frame.y + frame.height],
    ]
  }

  /** Corner handle of the selected object within `radius` screen pixels of a table-local point. */
  objectHandleAt(local: fabric.Point, radius: number): number | null {
    if (this.hiddenObject) return null
    const frame = this.selectedObject && this.objectFrame(this.selectedObject)
    if (!frame) return null
    const unit = this.screenUnits()
    const index = Table.frameCorners(frame).findIndex(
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
    const live = this.liveObjects.get(serialized)
    if (live) this.adoptLiveObject(resized, live)
    return replaceObject(model, cell, index, resized)
  }

  /** Where a cell object is drawn, in table coordinates. */
  objectRect({ cell, index }: CellObjectRef): Rect | null {
    const slot = findCellLayout(this.tableLayout, cell)?.objects.find(
      (item) => item.index === index,
    )
    return slot ?? null
  }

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
    return this.liveObjects.get(serialized)
  }

  adoptLiveObject(serialized: CellObject, live: fabric.Object) {
    live.objectCaching = false
    this.liveObjects.set(serialized, live)
  }

  whenObjectsReady(callback: () => void) {
    if (this.loading.size) this.readyCallbacks.push(callback)
    else callback()
  }

  override toObject(propertiesToInclude?: string[]): SerializedTable {
    const base = super.toObject(propertiesToInclude) as SerializedTable
    return { ...base, model: this.model, tableId: this.tableId }
  }

  /** Width that fits the widest cell of the column (`null` for an empty column). */
  fitColumnWidth(col: number): number | null {
    // fabric.Text never wraps: its width is the longest line, measured with the cell's font.
    const line = new fabric.Text('', {})
    return fitColumnWidth(this.model, col, this.measure(), (text, cell) => {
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
    })
  }

  private measure(): Measure {
    return {
      object: serializedSize,
      text: (text, width, cell) => {
        const textbox = this.measuringTextbox
        textbox.set({ ...cellTextboxOptions(cell), text })
        wrapToWidth(textbox, width)
        return textbox.height!
      },
    }
  }

  relayout() {
    this.tableLayout = computeLayout(this.model, this.measure())
    this.width = this.tableLayout.width
    this.height = this.tableLayout.height
    this.syncChildren()
    this.loadObjects()
    this.setCoords()
    this.dirty = true
  }

  /** Positions internal textboxes and objects; children use coordinates relative to the table center. */
  private syncChildren() {
    const halfWidth = this.tableLayout.width / 2
    const halfHeight = this.tableLayout.height / 2
    const used = new Set<string>()

    for (const cellLayout of this.tableLayout.cells) {
      const { address, objects, text } = cellLayout
      const cell = this.model.cells[address.row]![address.col]!
      const key = `${address.row}:${address.col}`

      if (text) {
        used.add(key)
        let textbox = this.textboxes.get(key)
        if (!textbox) {
          textbox = new fabric.Textbox('', { objectCaching: false })
          this.textboxes.set(key, textbox)
        }
        textbox.set({
          ...cellTextboxOptions(cell),
          left: text.x - halfWidth,
          text: cell.text,
          top: text.y - halfHeight,
        })
        wrapToWidth(textbox, text.width)
      }

      for (const slot of objects) {
        const serialized = cell.objects[slot.index]!
        const live = this.liveObjects.get(serialized)
        if (!live) continue
        live.set({
          angle: Number(serialized.angle ?? 0),
          left: slot.x + slot.width / 2 - halfWidth,
          originX: 'center',
          originY: 'center',
          scaleX: Number(serialized.scaleX ?? 1) * slot.scale,
          scaleY: Number(serialized.scaleY ?? 1) * slot.scale,
          top: slot.y + slot.height / 2 - halfHeight,
        })
      }
    }
    for (const key of this.textboxes.keys()) {
      if (!used.has(key)) this.textboxes.delete(key)
    }
  }

  /** Turns serialized cell objects into live fabric objects (images load asynchronously). */
  private loadObjects() {
    for (const serialized of allCellObjects(this.model)) {
      if (this.liveObjects.has(serialized) || this.loading.has(serialized))
        continue
      this.loading.add(serialized)
      fabric.util.enlivenObjects(
        [serialized],
        ([live]: fabric.Object[]) => {
          this.loading.delete(serialized)
          if (live) {
            live.objectCaching = false
            this.liveObjects.set(serialized, live)
          }
          this.syncChildren()
          this.dirty = true
          this.canvas?.requestRenderAll()
          if (!this.loading.size) {
            const callbacks = this.readyCallbacks
            this.readyCallbacks = []
            callbacks.forEach((callback) => callback())
          }
        },
        '',
      )
    }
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

    for (const { address, objects } of cells) {
      const cell = this.model.cells[address.row]![address.col]!
      for (const slot of objects) {
        if (!this.isHidden(address, slot.index))
          this.liveObjects.get(cell.objects[slot.index]!)?.render(ctx)
      }
      const editing =
        this.editingCell?.row === address.row &&
        this.editingCell.col === address.col
      if (!editing)
        this.textboxes.get(`${address.row}:${address.col}`)?.render(ctx)
    }

    ctx.save()
    ctx.translate(-width / 2, -height / 2)
    this.renderGrid(ctx)
    this.renderSelection(ctx)
    this.renderLineHandles(ctx)
    this.renderInsertHandles(ctx)
    this.renderDropCell(ctx)
    ctx.restore()
  }

  /** Each visible cell draws its right and bottom edge, so lines inside merges are skipped. */
  private renderGrid(ctx: CanvasRenderingContext2D) {
    const half = GRID_WIDTH / 2
    const width = this.width!
    const height = this.height!
    ctx.strokeStyle = GRID_COLOR
    ctx.lineWidth = GRID_WIDTH
    ctx.beginPath()
    for (const { box } of this.tableLayout.cells) {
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

  /** Small dots on every row/column border outside the table; the hovered one becomes a "+". */
  /** Strips above the columns and left of the rows: grey, light blue under the pointer, blue when the
   *  whole row/column is selected. */
  private renderLineHandles(ctx: CanvasRenderingContext2D) {
    const range = this.selection?.range
    if (!range) return
    const unit = this.screenUnits()
    const { colX, rowY } = this.tableLayout
    const fullColumns =
      range.start.row === 0 && range.end.row === rowCount(this.model) - 1
    const fullRows =
      range.start.col === 0 && range.end.col === colCount(this.model) - 1
    const color = (axis: 'col' | 'row', index: number) => {
      const [start, end, full] =
        axis === 'col'
          ? [range.start.col, range.end.col, fullColumns]
          : [range.start.row, range.end.row, fullRows]
      if (full && index >= start && index <= end) return CURSOR_COLOR
      const hover = this.lineHover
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

  private renderInsertHandles(ctx: CanvasRenderingContext2D) {
    if (!this.selection) return
    const unit = this.screenUnits()
    const { colX, rowY } = this.tableLayout
    const top = -INSERT_HANDLE_OFFSET * unit.y
    const left = -INSERT_HANDLE_OFFSET * unit.x
    const hover = this.insertHover

    const dot = (x: number, y: number) => {
      ctx.beginPath()
      ctx.ellipse(
        x,
        y,
        INSERT_HANDLE_RADIUS * unit.x,
        INSERT_HANDLE_RADIUS * unit.y,
        0,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
    ctx.fillStyle = INSERT_HANDLE_COLOR
    colX.forEach((x, i) => {
      if (hover?.axis !== 'col' || hover.index !== i) dot(x, top)
    })
    rowY.forEach((y, i) => {
      if (hover?.axis !== 'row' || hover.index !== i) dot(left, y)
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
      ctx.lineTo(x, this.height!)
    } else {
      ctx.moveTo(0, y)
      ctx.lineTo(this.width!, y)
    }
    ctx.stroke()

    ctx.fillStyle = INSERT_HANDLE_HOVER_COLOR
    ctx.beginPath()
    ctx.ellipse(
      x,
      y,
      INSERT_HANDLE_HOVER_RADIUS * unit.x,
      INSERT_HANDLE_HOVER_RADIUS * unit.y,
      0,
      0,
      Math.PI * 2,
    )
    ctx.fill()
    const arm = (INSERT_HANDLE_HOVER_RADIUS - 4) * Math.max(unit.x, unit.y)
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(x - arm, y)
    ctx.lineTo(x + arm, y)
    ctx.moveTo(x, y - arm)
    ctx.lineTo(x, y + arm)
    ctx.stroke()
  }

  /** Fill of the drop target cell; its frame is drawn over the board by `renderDropFrame`. */
  private renderDropCell(ctx: CanvasRenderingContext2D) {
    if (!this.dropCell) return
    const box = findCellLayout(this.tableLayout, this.dropCell)?.box
    if (!box) return
    ctx.fillStyle = DROP_FILL
    ctx.fillRect(box.x, box.y, box.width, box.height)
  }

  /**
   * Frame of the drop target cell, drawn after the whole board (`after:render`): the dragged object
   * lies on top of the table and, with the finger, would hide a highlight drawn by the table itself.
   */
  renderDropFrame(ctx: CanvasRenderingContext2D) {
    const v = this.canvas?.viewportTransform
    if (!this.dropCell || !v) return
    const box = findCellLayout(this.tableLayout, this.dropCell)?.box
    if (!box) return
    ctx.save()
    const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = v
    ctx.transform(a, b, c, d, e, f)
    this.transform(ctx)
    ctx.translate(-this.width! / 2, -this.height! / 2)
    ctx.strokeStyle = DROP_COLOR
    ctx.lineWidth = CURSOR_WIDTH
    ctx.setLineDash([6, 4])
    ctx.strokeRect(
      box.x + CURSOR_WIDTH / 2,
      box.y + CURSOR_WIDTH / 2,
      box.width - CURSOR_WIDTH,
      box.height - CURSOR_WIDTH,
    )
    ctx.restore()
  }

  private renderSelection(ctx: CanvasRenderingContext2D) {
    if (!this.selection) return
    const range = this.rangeRect(this.selection.range)
    ctx.fillStyle = SELECTION_FILL
    ctx.fillRect(range.x, range.y, range.width, range.height)

    const cursor = findCellLayout(this.tableLayout, this.selection.cursor)
    if (!cursor) return
    const inset = CURSOR_WIDTH / 2
    ctx.strokeStyle = CURSOR_COLOR
    ctx.lineWidth = CURSOR_WIDTH
    ctx.strokeRect(
      cursor.box.x + inset,
      cursor.box.y + inset,
      cursor.box.width - CURSOR_WIDTH,
      cursor.box.height - CURSOR_WIDTH,
    )
    this.renderSelectedObject(ctx)
  }

  /** A frame with corner squares around the selected cell object, like a selected board object. */
  private renderSelectedObject(ctx: CanvasRenderingContext2D) {
    // While dragged out, the object is drawn by the canvas; no frame around its empty slot.
    if (this.hiddenObject) return
    const frame = this.selectedObject && this.objectFrame(this.selectedObject)
    if (!frame) return
    const unit = this.screenUnits()
    ctx.strokeStyle = CURSOR_COLOR
    ctx.lineWidth = 1.5 * unit.x
    ctx.strokeRect(frame.x, frame.y, frame.width, frame.height)
    const size = 7 * unit.x
    ctx.fillStyle = '#ffffff'
    for (const [cx, cy] of Table.frameCorners(frame)) {
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size)
      ctx.strokeRect(cx - size / 2, cy - size / 2, size, size)
    }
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
