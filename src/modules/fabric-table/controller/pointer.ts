import {
  addressEquals,
  type CellAddress,
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_ROW_HEIGHT,
  insertColumns,
  insertRows,
  setColumnWidth,
  setRowMinHeight,
  type TableData,
} from '@/modules/table-model'

import type { InsertHandle } from '../handles'
import { columnAt, rowAt } from '../layout'
import { Table } from '../table'
import { type CellObjects, cornerCursor } from './cell-objects'
import type { TableModeCore } from './core'
import {
  BORDER_HIT,
  DOUBLE_TAP_MS,
  HANDLE_HIT,
  hitSize,
  LINE_HIT,
  type PointerEvent,
  scenePoint,
} from './pointer-event'

/**
 * Mouse and finger on the canvas: entering table mode (double click / double tap), selecting cells,
 * the "+" handles, row/column strips and borders. Cell objects are handed over to `CellObjects`.
 */
export class PointerInput {
  private readonly core: TableModeCore
  private readonly objects: CellObjects
  /** Dragging over cells: the selection end follows the pointer. */
  private dragging = false
  /** Dragging over the row/column strips: selects whole rows/columns from `from` to the pointer. */
  private lineDrag: { axis: 'col' | 'row'; from: number } | null = null
  /**
   * Row or column border being dragged: the size follows the pointer, one undo step on release.
   * A row gets a minimum height: it can be taller than its content, never shorter.
   */
  private resize: {
    axis: 'col' | 'row'
    before: TableData
    index: number
    start: number
    startSize: number
  } | null = null
  /** Last pointer down on a row/column border, to recognise a double click (fit to content). */
  private lastBorderDown:
    (InsertHandle & { table: Table; time: number }) | null = null
  /** Last pointer down, to recognise a double tap on a table (enter mode) or a cell (edit). */
  private lastDown: {
    cell: CellAddress | null
    table: Table
    time: number
  } | null = null

  constructor(core: TableModeCore, objects: CellObjects) {
    this.core = core
    this.objects = objects
  }

  private get canvas() {
    return this.core.canvas
  }

  /** Drops gestures in progress (table mode ended, typing started). */
  reset() {
    this.dragging = false
    this.lineDrag = null
    this.resize = null
  }

  onMouseDown = (opt: PointerEvent) => {
    const { core } = this
    const target = opt.target
    const now = Date.now()

    // Clicks inside the editor move the caret; fabric handles them.
    if (core.editor?.owns(target)) return

    // "+" handles are outside the table, so fabric finds no target there.
    const { border, handle, local } = this.hitEdges(opt)
    if (handle) {
      this.insertAt(handle)
      return
    }
    const table = core.table
    // Row/column strips are outside the table too.
    const line =
      local && table ? table.lineHandleAt(local, hitSize(opt, LINE_HIT)) : null
    if (line && table) {
      core.editor?.finish('blur')
      const from = opt.e.shiftKey
        ? line.axis === 'col'
          ? core.anchor.col
          : core.anchor.row
        : line.index
      core.selectLines(line.axis, from, line.index)
      this.lineDrag = { axis: line.axis, from }
      this.canvas.setActiveObject(table)
      return
    }
    const corner =
      local && table && target === table
        ? table.objectHandleAt(local, hitSize(opt, HANDLE_HIT))
        : null
    if (corner !== null && this.objects.startResize(corner)) return

    if (border && local && table && target === table) {
      this.startBorderDrag(table, border, local, now)
      return
    }

    if (!(target instanceof Table)) {
      this.lastDown = null
      core.exit()
      return
    }

    const cell = target.cellAt(scenePoint(this.canvas, opt))
    const isDouble = this.isDoubleTap(target, cell, now)
    this.lastDown = isDouble ? null : { cell, table: target, time: now }

    if (target === table) {
      if (!cell) return
      const objectHit = local ? target.objectAt(local) : null
      // A press on a cell object always works with the object (select, then drag); a quick second
      // press to drag a just selected picture must not start text editing as a double click.
      if (objectHit) {
        core.editor?.finish('blur')
        const selected = target.selectedObject
        const isSelected =
          !!selected &&
          addressEquals(selected.cell, objectHit.cell) &&
          selected.index === objectHit.index
        core.select(objectHit.cell, objectHit.cell, objectHit)
        if (isSelected) {
          this.objects.startDrag(target, objectHit, opt)
          return
        }
        // The first click only selects the object. Dragging from it selects cells as usual:
        // pictures fill their cells, and a range selection must not pull them out by accident.
        this.dragging = true
        return
      }
      if (isDouble && addressEquals(cell, core.anchor)) {
        core.startEditing()
        return
      }
      if (opt.e.shiftKey) core.select(core.anchor, cell)
      else core.select(cell, cell)
      this.dragging = true
      return
    }

    // Another table (or the same one not in table mode): leave the current one; a double tap enters.
    core.exit()
    if (isDouble && cell) core.enter(target, cell)
  }

  onMouseMove = (opt: PointerEvent) => {
    const table = this.core.table
    if (!table) return

    if (this.resize) {
      const { axis, index, start, startSize } = this.resize
      const local = table.toTablePoint(scenePoint(this.canvas, opt))
      const size = startSize + (axis === 'col' ? local.x : local.y) - start
      table.setModel(
        axis === 'col'
          ? setColumnWidth(table.model, index, size)
          : setRowMinHeight(table.model, index, size),
      )
      this.canvas.setCursor(axis === 'col' ? 'col-resize' : 'row-resize')
      this.canvas.requestRenderAll()
      return
    }

    if (this.lineDrag) {
      this.dragLines(table, this.lineDrag, opt)
      return
    }

    if (this.objects.move(opt)) return

    if (!this.dragging) {
      this.hover(table, opt)
      return
    }
    const cell = table.cellAt(scenePoint(this.canvas, opt))
    if (cell && !addressEquals(cell, this.core.focus))
      this.core.select(this.core.anchor, cell)
  }

  onMouseUp = () => {
    this.dragging = false
    this.lineDrag = null
    if (this.objects.end()) return
    const resize = this.resize
    this.resize = null
    const table = this.core.table
    if (resize && table && table.model !== resize.before)
      this.core.modified(table)
  }

  /** A press on a row/column border: a double press fits the size to the content, otherwise a resize starts. */
  private startBorderDrag(
    table: Table,
    border: InsertHandle,
    local: { x: number; y: number },
    now: number,
  ) {
    this.core.editor?.finish('blur')
    const last = this.lastBorderDown
    const isDoubleOnBorder =
      !!last &&
      last.table === table &&
      last.axis === border.axis &&
      last.index === border.index &&
      now - last.time < DOUBLE_TAP_MS
    this.lastBorderDown = isDoubleOnBorder
      ? null
      : { ...border, table, time: now }
    if (isDoubleOnBorder) {
      this.fitToContent(table, border)
      return
    }
    const { colX, rowY } = table.tableLayout
    const edges = border.axis === 'col' ? colX : rowY
    this.resize = {
      axis: border.axis,
      before: table.model,
      index: border.index,
      start: border.axis === 'col' ? local.x : local.y,
      // The drawn size, not the stored minimum: a row taller than its minimum does not jump.
      startSize: edges[border.index + 1]! - edges[border.index]!,
    }
  }

  /** Extends the row/column selection to the line under the pointer (first or last past the edge). */
  private dragLines(
    table: Table,
    { axis, from }: { axis: 'col' | 'row'; from: number },
    opt: PointerEvent,
  ) {
    const local = table.toTablePoint(scenePoint(this.canvas, opt))
    const index =
      axis === 'col'
        ? columnAt(table.tableLayout, local.x)
        : rowAt(table.tableLayout, local.y)
    const last =
      axis === 'col'
        ? table.model.columns.length - 1
        : table.model.rows.length - 1
    const position = axis === 'col' ? local.x : local.y
    const clamped = index >= 0 ? index : position < 0 ? 0 : last
    this.core.selectLines(axis, from, clamped)
  }

  /** Hover (mouse only): highlights "+" and strips, sets the cursor for borders and object corners. */
  private hover(table: Table, opt: PointerEvent) {
    const { border, handle, local } = this.hitEdges(opt)
    // Redraw only when the highlighted "+" changes, not on every pointer move.
    if (table.setInsertHover(handle)) this.canvas.requestRenderAll()
    const line =
      local && !handle ? table.lineHandleAt(local, LINE_HIT.mouse) : null
    if (table.setLineHover(line)) this.canvas.requestRenderAll()
    const corner = local ? table.objectHandleAt(local, HANDLE_HIT.mouse) : null
    if (corner !== null) this.canvas.setCursor(cornerCursor(corner))
    else if (handle || line) this.canvas.setCursor('pointer')
    else if (border)
      this.canvas.setCursor(border.axis === 'col' ? 'col-resize' : 'row-resize')
  }

  /** "+" under the pointer, or a row/column border to drag, for the table in table mode. */
  private hitEdges(opt: PointerEvent) {
    const table = this.core.table
    if (!table) return { border: null, handle: null }
    const local = table.toTablePoint(scenePoint(this.canvas, opt))
    const handle = table.insertHandleAt(local, hitSize(opt, HANDLE_HIT))
    const border = handle
      ? null
      : table.borderAt(local, hitSize(opt, BORDER_HIT))
    return { border, handle, local }
  }

  /**
   * Double click on a border: a column takes the width of its widest cell, a row drops its manual
   * height and fits its content again (never below the default height). One undo step.
   */
  private fitToContent(table: Table, { axis, index }: InsertHandle) {
    const model =
      axis === 'col'
        ? setColumnWidth(
            table.model,
            index,
            table.fitColumnWidth(index) ?? DEFAULT_COLUMN_WIDTH,
          )
        : setRowMinHeight(table.model, index, DEFAULT_ROW_HEIGHT)
    this.core.commit(table, model)
    this.core.select(this.core.anchor, this.core.focus)
  }

  /** Inserts a row or column at a "+" handle; the cursor goes to the new line. */
  private insertAt({ axis, index }: InsertHandle) {
    const { core } = this
    core.structural((model) =>
      axis === 'col'
        ? {
            cursor: { col: index, row: core.anchor.row },
            model: insertColumns(model, index),
          }
        : {
            cursor: { col: core.anchor.col, row: index },
            model: insertRows(model, index),
          },
    )
    if (core.table) this.canvas.setActiveObject(core.table)
  }

  private isDoubleTap(table: Table, cell: CellAddress | null, now: number) {
    const last = this.lastDown
    return (
      !!last &&
      last.table === table &&
      now - last.time < DOUBLE_TAP_MS &&
      (last.cell === null || cell === null || addressEquals(last.cell, cell))
    )
  }
}
