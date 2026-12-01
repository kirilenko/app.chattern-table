import { fabric } from 'fabric'

import {
  type Cell,
  type CellAddress,
  type CellObject,
  type CellRange,
  createTable,
  masterOf,
  setText,
  type TableData,
} from '@/modules/table-model'

import {
  CURSOR_COLOR,
  CURSOR_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  GRID_COLOR,
  GRID_WIDTH,
  LINE_HEIGHT,
  SELECTION_FILL,
  TABLE_BACKGROUND,
  TEXT_COLOR,
} from './constants'
import {
  columnAt,
  computeLayout,
  findCellLayout,
  type Measure,
  type Rect,
  rowAt,
  type TableLayout,
} from './layout'

/** Table-mode state drawn over the table; runtime only, never serialized. */
export type TableSelection = {
  /** The active cell (top-left of a merge). */
  cursor: CellAddress
  /** Selected range, already expanded to whole merges. */
  range: CellRange
}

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
  fill: TEXT_COLOR,
  fontFamily: FONT_FAMILY,
  fontSize: FONT_SIZE,
  lineHeight: LINE_HEIGHT,
  originX: 'left',
  originY: 'top',
  textAlign: cell.align,
})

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
    const local = this.toLocalPoint(point)
    const col = columnAt(this.tableLayout, local.x)
    const row = rowAt(this.tableLayout, local.y)
    if (col < 0 || row < 0) return null
    return masterOf(this.model, { col, row })
  }

  /** Scene point to table coordinates with (0, 0) at the table's top-left corner. */
  toLocalPoint(point: fabric.Point): fabric.Point {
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

  whenObjectsReady(callback: () => void) {
    if (this.loading.size) this.readyCallbacks.push(callback)
    else callback()
  }

  override toObject(propertiesToInclude?: string[]): SerializedTable {
    const base = super.toObject(propertiesToInclude) as SerializedTable
    return { ...base, model: this.model, tableId: this.tableId }
  }

  private measure(): Measure {
    return {
      object: serializedSize,
      text: (text, width, cell) => {
        const textbox = this.measuringTextbox
        textbox.set({ ...cellTextboxOptions(cell), text, width })
        textbox.initDimensions()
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
          width: text.width,
        })
        textbox.initDimensions()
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
  }
}

Object.assign(Table.prototype, {
  cacheProperties: [...fabric.Object.prototype.cacheProperties!, 'model'],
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
