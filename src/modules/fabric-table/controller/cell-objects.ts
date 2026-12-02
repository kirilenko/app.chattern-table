import type { fabric } from 'fabric'

import { BOARD_IMAGE_SIZE } from '@/lib/image-file'
import {
  addressEquals,
  type CellAddress,
  type CellObject,
  removeObject,
  type TableData,
} from '@/modules/table-model'

import { findTableAt } from '../cell-drop'
import { isUserSized } from '../layout'
import type { CellObjectRef, Table } from '../table'
import type { TableModeCore } from './core'
import { type PointerEvent, scenePoint, viewportPoint } from './pointer-event'

/** An object taken out of its cell, with what is needed to put it back unchanged. */
type TakenObject = {
  /** Table model before the object was taken out. */
  before: TableData
  cell: CellAddress
  /** Scale factor applied to fit the board (≤ 1). */
  fit: number
  index: number
  object: fabric.Object
  serialized: CellObject
}

/** Smallest width a cell object can be resized to, in table units. */
const MIN_OBJECT_SIZE = 12

/** Pointer movement (screen px) that turns a press on a cell object into dragging it out. */
const DRAG_THRESHOLD = 6

/** Resize cursor for a corner handle (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right). */
export const cornerCursor = (corner: number) =>
  corner === 0 || corner === 3 ? 'nwse-resize' : 'nesw-resize'

/**
 * Objects inside cells in table mode: resizing the selected one by a corner, dragging it out of its
 * cell (to the board or into another cell), and the "move to board" button.
 */
export class CellObjects {
  private readonly core: TableModeCore
  /** Selected cell object being resized by a corner: aspect kept, one undo step on release. */
  private resize: {
    before: TableData
    corner: number
    /** The corner opposite to the dragged one, in table coordinates. */
    opposite: { x: number; y: number }
    ref: CellObjectRef
    startHeight: number
    startWidth: number
  } | null = null
  /**
   * Object being dragged out of a cell. It becomes a board object only after the pointer moves a few
   * pixels, so a simple click on it just selects it.
   */
  private drag: {
    cell: CellAddress
    index: number
    last: fabric.Point
    /** Set once the object has left its cell. */
    taken: TakenObject | null
    source: Table
    start: { x: number; y: number }
  } | null = null
  private dropHighlight: Table | null = null

  constructor(core: TableModeCore) {
    this.core = core
  }

  private get canvas() {
    return this.core.canvas
  }

  /** Starts resizing the selected object of the active table by `corner`; false if there is none. */
  startResize(corner: number): boolean {
    const table = this.core.table
    const ref = table?.selectedObject
    const rect = ref ? table.objectRect(ref) : null
    if (!table || !ref || !rect) return false
    const corners = [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x, y: rect.y + rect.height },
      { x: rect.x + rect.width, y: rect.y + rect.height },
    ]
    this.resize = {
      before: table.model,
      corner,
      opposite: corners[3 - corner]!,
      ref,
      startHeight: rect.height,
      startWidth: rect.width,
    }
    return true
  }

  /** A press on the selected object: it may be dragged out once the pointer moves far enough. */
  startDrag(source: Table, ref: CellObjectRef, opt: PointerEvent) {
    this.drag = {
      ...ref,
      last: scenePoint(this.canvas, opt),
      source,
      start: viewportPoint(this.canvas, opt),
      taken: null,
    }
  }

  /** Pointer move; true when it was handled here (an object resize or drag is in progress). */
  move(opt: PointerEvent): boolean {
    const table = this.core.table
    if (this.resize && table) {
      const { before, corner, opposite, ref, startHeight, startWidth } =
        this.resize
      const local = table.toTablePoint(scenePoint(this.canvas, opt))
      const factor = Math.max(
        Math.abs(local.x - opposite.x) / startWidth,
        Math.abs(local.y - opposite.y) / startHeight,
      )
      const width = Math.max(MIN_OBJECT_SIZE, startWidth * factor)
      table.setModel(table.withObjectWidth(before, ref, width))
      this.canvas.setCursor(cornerCursor(corner))
      this.canvas.requestRenderAll()
      return true
    }
    if (this.drag) {
      this.dragTo(opt)
      return true
    }
    return false
  }

  /** Pointer up; true when an object resize ended here (nothing else should react to this release). */
  end(): boolean {
    const resize = this.resize
    this.resize = null
    const table = this.core.table
    if (resize && table) {
      if (table.model !== resize.before) this.core.modified(table)
      return true
    }
    this.drop()
    return false
  }

  /**
   * Moves the selected cell object to the board, where it was drawn, in its own size (toolbar button:
   * easier than dragging a small picture with a finger). Leaves table mode and selects the object.
   */
  moveSelectedToBoard() {
    const table = this.core.table
    const ref = table?.selectedObject
    if (!table || !ref) return
    const rect = table.objectRect(ref)
    const center = rect
      ? table.toScenePoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      : table.getCenterPoint()
    const taken = this.takeOutOfCell(table, ref.cell, ref.index)
    if (!taken) return
    this.removeTaken(table, taken)
    taken.object.setPositionByOrigin(center, 'center', 'center')
    taken.object.setCoords()
    this.finishOnBoard(table, taken.object)
  }

  /** Moves the object being taken out of a cell; on the first real move it leaves the cell. */
  private dragTo(opt: PointerEvent) {
    const drag = this.drag
    if (!drag) return
    const point = scenePoint(this.canvas, opt)
    drag.last = point

    if (!drag.taken) {
      const position = viewportPoint(this.canvas, opt)
      const distance = Math.hypot(
        position.x - drag.start.x,
        position.y - drag.start.y,
      )
      if (distance < DRAG_THRESHOLD) return
      drag.taken = this.takeOutOfCell(drag.source, drag.cell, drag.index)
      if (!drag.taken) {
        this.drag = null
        return
      }
    }
    const { object } = drag.taken
    object.setPositionByOrigin(point, 'center', 'center')
    object.setCoords()
    this.highlightDrop(findTableAt(this.canvas, point, object))
    this.canvas.requestRenderAll()
  }

  /**
   * Removes an object from its cell and puts it on the board in its own size (capped), marked as
   * temporary until the drop, so the history records the whole move as one step.
   */
  private takeOutOfCell(
    table: Table,
    cell: CellAddress,
    index: number,
  ): TakenObject | null {
    const before = table.model
    const serialized = before.cells[cell.row]?.[cell.col]?.objects[index]
    const object = serialized ? table.liveObjectFor(serialized) : undefined
    if (!serialized || !object) return null
    // Hidden, not removed yet: the layout must not change under the pointer while dragging.
    table.setHiddenObject({ cell, index })

    const scaleX = Number(serialized.scaleX ?? 1)
    const scaleY = Number(serialized.scaleY ?? 1)
    const size = Math.max(
      Number(serialized.width ?? 0) * Math.abs(scaleX),
      Number(serialized.height ?? 0) * Math.abs(scaleY),
    )
    const fit = size > BOARD_IMAGE_SIZE ? BOARD_IMAGE_SIZE / size : 1
    object.set({
      angle: Number(serialized.angle ?? 0),
      excludeFromExport: true,
      objectCaching: true,
      originX: 'left',
      originY: 'top',
      scaleX: scaleX * fit,
      scaleY: scaleY * fit,
    })
    this.canvas.add(object)
    return { before, cell, fit, index, object, serialized }
  }

  /**
   * Removes a taken object from its table for good (it went to the board or another cell). The model
   * change comes first: until then the table would place the shared fabric object back into the cell.
   */
  private removeTaken(table: Table, { before, cell, index }: TakenObject) {
    table.setModel(removeObject(before, cell, index))
    table.setHiddenObject(null)
  }

  private highlightDrop(hit: { cell: CellAddress; table: Table } | null) {
    if (this.dropHighlight && this.dropHighlight !== hit?.table)
      this.dropHighlight.setDropCell(null)
    hit?.table.setDropCell(hit.cell)
    this.dropHighlight = hit?.table ?? null
  }

  /** Ends a drag out of a cell: into the cell under the pointer, or onto the board. */
  private drop() {
    const drag = this.drag
    this.drag = null
    if (!drag?.taken) return
    const { source } = drag
    const { fit, object, serialized } = drag.taken
    this.highlightDrop(null)
    object.excludeFromExport = false

    const target = findTableAt(this.canvas, drag.last, object)
    if (!target) {
      this.removeTaken(source, drag.taken)
      this.finishOnBoard(source, object)
      return
    }
    this.canvas.remove(object)

    if (target.table === source && addressEquals(target.cell, drag.cell)) {
      // Back into its own cell: nothing changed, the object returns exactly as it was.
      source.adoptLiveObject(serialized, object)
      source.setHiddenObject(null)
      source.relayout()
      this.core.select(drag.cell, drag.cell, {
        cell: drag.cell,
        index: drag.index,
      })
      this.canvas.setActiveObject(source)
      this.canvas.requestRenderAll()
      return
    }

    // Into another cell: keep the size from the cell, not the one limited for the board.
    object.set({
      scaleX: (object.scaleX ?? 1) / fit,
      scaleY: (object.scaleY ?? 1) / fit,
    })
    this.removeTaken(source, drag.taken)
    if (target.table !== source) this.core.modified(source)
    this.core.addObjectToCell(target.table, target.cell, object, {
      userSized: isUserSized(serialized),
    })
    this.canvas.setActiveObject(this.core.table ?? target.table)
    this.canvas.requestRenderAll()
  }

  /** A cell object left on the board: the source table change and the new object are one undo step. */
  private finishOnBoard(source: Table, object: fabric.Object) {
    object.excludeFromExport = false
    this.core.modified(source)
    this.canvas.fire('object:modified', { target: object })
    this.core.exit()
    this.canvas.setActiveObject(object)
    this.canvas.requestRenderAll()
  }
}
