import { fabric } from 'fabric'

import {
  BOARD_IMAGE_SIZE,
  fitObject,
  imageFromFile,
  isImageFile,
} from '@/lib/image-file'
import { readClipboardTable, serializeRange } from '@/modules/table-clipboard'
import {
  addObject,
  addressEquals,
  type CellAddress,
  type CellObject,
  cellRange,
  type CellStyle,
  clampAddress,
  clearContent,
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_ROW_HEIGHT,
  deleteColumns,
  deleteRows,
  type Direction,
  expandRange,
  gridSize,
  insertColumns,
  insertRows,
  masterOf,
  mergeCells,
  move,
  pasteGrid,
  rangeEquals,
  rangeSize,
  removeObject,
  rowCount,
  setColumnWidth,
  setRowMinHeight,
  setStyle as setStyleIn,
  type TableData,
  tableFromGrid,
  tabStep,
  unmergeRange,
} from '@/modules/table-model'

import { addTable } from './add-table'
import { BoardToCellDrop, findTableAt } from './cell-drop'
import { CellEditor, type EditorExit } from './cell-editor'
import { columnAt, isUserSized, rowAt, USER_SIZED_KEY } from './layout'
import {
  type CellObjectRef,
  type InsertHandle,
  Table,
  type TableSelection,
} from './table'

/** Hit areas in screen pixels: a finger needs more room than a mouse. */
const HANDLE_HIT = { mouse: 10, touch: 18 }
const BORDER_HIT = { mouse: 4, touch: 10 }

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

/** Resize cursor for a corner handle (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right). */
const cornerCursor = (corner: number) =>
  corner === 0 || corner === 3 ? 'nwse-resize' : 'nesw-resize'

/** Pointer movement (screen px) that turns a press on a cell object into dragging it out. */
const DRAG_THRESHOLD = 6

/** Two pointer downs within this time count as a double click / double tap. */
const DOUBLE_TAP_MS = 350

const ARROWS: Record<string, Direction> = {
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
}

export type TableControllerState = {
  /** A cell of the active table is being edited. */
  editing: boolean
  /** Model of the active table (changes with every edit, so the UI can enable/disable buttons). */
  model: TableData | null
  /** Object selected inside a cell: the toolbar offers "move to board" and "delete". */
  selectedObject: CellObjectRef | null
  selection: TableSelection | null
  /** The table in table mode, if any (only one at a time). */
  table: Table | null
}

const EMPTY_STATE: TableControllerState = {
  editing: false,
  model: null,
  selectedObject: null,
  selection: null,
  table: null,
}

type Listener = (state: TableControllerState) => void

type PointerEvent = fabric.IEvent<MouseEvent | TouchEvent>

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT')

/** A key that types a character (not a shortcut): starts editing with that character, like Excel. */
const isPrintable = (event: KeyboardEvent): boolean =>
  event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey

/**
 * Table mode for every table on one canvas. All state lives here, per canvas, never in module scope:
 * which table is active, the selection (anchor + moving end) and the cell editor.
 */
export class TableController {
  private readonly canvas: fabric.Canvas
  private table: Table | null = null
  private anchor: CellAddress = { col: 0, row: 0 }
  private focus: CellAddress = { col: 0, row: 0 }
  private editor: CellEditor | null = null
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
  /** Selected cell object being resized by a corner: aspect kept, one undo step on release. */
  private objectResize: {
    before: TableData
    corner: number
    /** The corner opposite to the dragged one, in table coordinates. */
    opposite: { x: number; y: number }
    ref: CellObjectRef
    startHeight: number
    startWidth: number
  } | null = null
  /**
   * Object being dragged out of a cell (table mode). It becomes a board object only after the pointer
   * moves a few pixels, so a simple click on it just selects its cell.
   */
  private objectDrag: {
    cell: CellAddress
    index: number
    last: fabric.Point
    /** Set once the object has left its cell. */
    taken: TakenObject | null
    source: Table
    start: { x: number; y: number }
  } | null = null
  /** Board objects dropped into cells (works without table mode). */
  private readonly boardDrop: BoardToCellDrop
  /** Table props changed for table mode, restored on exit. */
  private savedProps: Pick<
    fabric.Object,
    'hasControls' | 'hoverCursor' | 'lockMovementX' | 'lockMovementY'
  > | null = null
  /** Last pointer down on a row/column border, to recognise a double click (fit to content). */
  private lastBorderDown:
    (InsertHandle & { table: Table; time: number }) | null = null
  /** Last pointer down, to recognise a double tap on a table (enter mode) or a cell (edit). */
  private lastDown: {
    cell: CellAddress | null
    table: Table
    time: number
  } | null = null
  private listeners = new Set<Listener>()
  /** Same object until something changes (fits `useSyncExternalStore`). */
  private snapshot: TableControllerState = EMPTY_STATE

  constructor(canvas: fabric.Canvas) {
    this.canvas = canvas
    canvas.on('mouse:down', this.onMouseDown)
    canvas.on('mouse:move', this.onMouseMove)
    canvas.on('mouse:up', this.onMouseUp)
    canvas.on('object:removed', this.onObjectRemoved)
    document.addEventListener('keydown', this.onKeyDown)
    document.addEventListener('paste', this.onPaste)
    document.addEventListener('copy', this.onCopy)
    document.addEventListener('cut', this.onCut)
    // A tablet may unload a tab in the background: the text being typed must reach the autosave.
    window.addEventListener('pagehide', this.onPageHide)
    document.addEventListener('visibilitychange', this.onPageHide)
    canvas.getSelectionElement().addEventListener('dragover', this.onDragOver)
    canvas.getSelectionElement().addEventListener('drop', this.onDrop)
    this.boardDrop = new BoardToCellDrop(canvas, (table, cell, object) => {
      this.addObjectToCell(table, cell, object)
      canvas.setActiveObject(table)
      canvas.requestRenderAll()
    })
  }

  dispose() {
    this.exit()
    this.canvas.off('mouse:down', this.onMouseDown as never)
    this.canvas.off('mouse:move', this.onMouseMove as never)
    this.canvas.off('mouse:up', this.onMouseUp)
    this.canvas.off('object:removed', this.onObjectRemoved)
    document.removeEventListener('keydown', this.onKeyDown)
    document.removeEventListener('paste', this.onPaste)
    document.removeEventListener('copy', this.onCopy)
    document.removeEventListener('cut', this.onCut)
    window.removeEventListener('pagehide', this.onPageHide)
    document.removeEventListener('visibilitychange', this.onPageHide)
    this.canvas
      .getSelectionElement()
      .removeEventListener('dragover', this.onDragOver)
    this.canvas.getSelectionElement().removeEventListener('drop', this.onDrop)
    this.boardDrop.dispose()
    this.listeners.clear()
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  get state(): TableControllerState {
    return this.snapshot
  }

  /**
   * Puts a board object (an image, a shape, a drawing, another table) into a cell, after the cell's
   * existing content; one undo step. The object itself is not on the canvas, the table draws it.
   */
  addObjectToCell(
    table: Table,
    cell: CellAddress,
    object: fabric.Object,
    { userSized = false } = {},
  ) {
    const serialized = object.toObject() as CellObject
    // fabric does not serialize our own key: a size set by the user is carried over explicitly.
    if (userSized) serialized[USER_SIZED_KEY] = true
    table.adoptLiveObject(serialized, object)
    this.commit(table, addObject(table.model, cell, serialized))
    if (table === this.table) this.select(this.anchor, this.focus)
  }

  /** Image file into the cursor cell (toolbar button, paste). */
  insertImage(file: Blob) {
    const table = this.table
    if (!table) return
    this.editor?.finish('enter')
    const cell = this.anchor
    void imageFromFile(file).then((image) =>
      this.addObjectToCell(table, cell, image),
    )
  }

  /** Inserts a row above the top or below the bottom of the selection; the cursor goes to it. */
  insertRow(position: 'above' | 'below') {
    this.structural((model, range) => {
      const at = position === 'above' ? range.start.row : range.end.row + 1
      return {
        cursor: { col: this.anchor.col, row: at },
        model: insertRows(model, at),
      }
    })
  }

  /** Inserts a column left or right of the selection; the cursor goes to it. */
  insertColumn(position: 'left' | 'right') {
    this.structural((model, range) => {
      const at = position === 'left' ? range.start.col : range.end.col + 1
      return {
        cursor: { col: at, row: this.anchor.row },
        model: insertColumns(model, at),
      }
    })
  }

  /** Deletes the rows of the selection (the table keeps at least one). */
  deleteRows() {
    this.structural((model, range) => ({
      cursor: range.start,
      model: deleteRows(model, range.start.row, rangeSize(range).rows),
    }))
  }

  /** Deletes the columns of the selection (the table keeps at least one). */
  deleteColumns() {
    this.structural((model, range) => ({
      cursor: range.start,
      model: deleteColumns(model, range.start.col, rangeSize(range).cols),
    }))
  }

  /** Alignment and fill for the selection: one cell, a range, a row or a column, same mechanism. */
  setStyle(patch: Partial<CellStyle>) {
    this.structural((model, range) => ({
      cursor: this.anchor,
      focus: this.focus,
      model: setStyleIn(model, range, patch),
    }))
  }

  merge() {
    this.structural((model, range) => ({
      cursor: range.start,
      model: mergeCells(model, range),
    }))
  }

  unmerge() {
    this.structural((model, range) => ({
      cursor: this.anchor,
      focus: this.focus,
      model: unmergeRange(model, range),
    }))
  }

  /**
   * Runs a model operation on the selection as one undo step and puts the cursor where the operation
   * says (clamped to the new table size and resolved to a visible cell).
   */
  private structural(
    operation: (
      model: TableData,
      range: TableSelection['range'],
    ) => { cursor: CellAddress; focus?: CellAddress; model: TableData },
  ) {
    // A toolbar button pressed while typing first saves the text, then acts.
    this.editor?.finish('enter')
    const table = this.table
    const range = table?.selection?.range
    if (!table || !range) return
    const result = operation(table.model, range)
    if (result.model === table.model) return
    this.commit(table, result.model)
    const resolve = (address: CellAddress) =>
      masterOf(table.model, clampAddress(table.model, address))
    const cursor = resolve(result.cursor)
    this.select(cursor, result.focus ? resolve(result.focus) : cursor)
  }

  /** Enters table mode on `table` with the cursor at `cell` (top-left by default). */
  enter(table: Table, cell: CellAddress = { col: 0, row: 0 }) {
    if (this.table !== table) {
      this.exit()
      this.table = table
      this.savedProps = {
        hasControls: table.hasControls,
        hoverCursor: table.hoverCursor,
        lockMovementX: table.lockMovementX,
        lockMovementY: table.lockMovementY,
      }
      // Dragging inside the table selects cells instead of moving it. Scale/rotate controls are for the
      // object level and would sit on top of the "+" handles, so they are hidden in table mode.
      table.set({
        hasControls: false,
        hoverCursor: 'cell',
        lockMovementX: true,
        lockMovementY: true,
      })
    }
    this.canvas.setActiveObject(table)
    this.select(cell, cell)
    this.notify()
  }

  /** Leaves table mode (saving the text being typed); the table stays selected as an object. */
  exit() {
    this.editor?.finish('blur')
    const table = this.table
    if (!table) return
    this.table = null
    this.dragging = false
    if (this.savedProps) table.set(this.savedProps)
    this.savedProps = null
    table.setSelection(null)
    table.setSelectedObject(null)
    table.setInsertHover(null)
    table.setLineHover(null)
    this.lineDrag = null
    this.resize = null
    this.canvas.requestRenderAll()
    this.notify()
  }

  /** Starts typing in the cursor cell; `initialText` replaces its content. */
  startEditing(initialText?: string) {
    const table = this.table
    if (!table || this.editor) return
    this.dragging = false
    this.editor = new CellEditor(this.canvas, table, this.anchor, {
      initialText,
      onExit: (reason, changed) => this.onEditorExit(table, reason, changed),
    })
    this.notify()
  }

  /** Moves the cursor (or, with `extend`, the end of the selection) by one cell. */
  moveCursor(direction: Direction, extend = false) {
    if (!this.table) return
    const { model } = this.table
    if (extend) {
      this.select(this.anchor, move(model, this.focus, direction))
    } else {
      const next = move(model, this.anchor, direction)
      this.select(next, next)
    }
  }

  /** Applies a model change as one user action (one undo step). */
  private commit(table: Table, model: TableData) {
    // Same model (e.g. fitting an already fitted column): no empty undo step.
    if (model === table.model) return
    table.setModel(model)
    this.modified(table)
  }

  private modified(table: Table) {
    table.setCoords()
    this.canvas.fire('object:modified', { target: table })
    this.canvas.requestRenderAll()
    this.notify()
  }

  /** Sets the cell selection; a selected cell object is kept only when passed (anything else drops it). */
  private select(
    anchor: CellAddress,
    focus: CellAddress,
    object: CellObjectRef | null = null,
  ) {
    const table = this.table
    if (!table) return
    this.anchor = anchor
    this.focus = focus
    const range = expandRange(table.model, cellRange(anchor, focus))
    const current = table.selection
    const selected = table.selectedObject
    const sameObject =
      selected === object ||
      (!!selected &&
        !!object &&
        selected.index === object.index &&
        addressEquals(selected.cell, object.cell))
    // Nothing visible changes (e.g. a second tap on the selected object): no redraw, no UI re-render.
    if (
      current &&
      sameObject &&
      addressEquals(current.cursor, anchor) &&
      rangeEquals(current.range, range)
    )
      return
    table.setSelectedObject(object)
    table.setSelection({ cursor: anchor, range })
    this.canvas.requestRenderAll()
    this.notify()
  }

  private tab(backwards: boolean) {
    const table = this.table
    if (!table) return
    const next = tabStep(table.model, this.anchor, backwards)
    if (next) {
      this.select(next, next)
    } else if (!backwards) {
      // Tab in the last cell adds a row, like in text editors' tables.
      const row = rowCount(table.model)
      this.commit(table, insertRows(table.model, row))
      this.select({ col: 0, row }, { col: 0, row })
    }
  }

  private onEditorExit(table: Table, reason: EditorExit, changed: boolean) {
    this.editor = null
    if (changed) this.modified(table)
    if (this.table === table) {
      this.canvas.setActiveObject(table)
      if (reason === 'tab' || reason === 'shift-tab')
        this.tab(reason === 'shift-tab')
      else this.select(this.anchor, this.focus)
    }
    this.notify()
  }

  private scenePoint(opt: PointerEvent): fabric.Point {
    const pointer = opt.absolutePointer ?? this.canvas.getPointer(opt.e)
    return new fabric.Point(pointer.x, pointer.y)
  }

  /** Pointer in screen pixels of the canvas (independent of zoom), for mouse and touch alike. */
  private viewportPoint(opt: PointerEvent): { x: number; y: number } {
    return opt.pointer ?? this.canvas.getPointer(opt.e, true)
  }

  private cellAt(table: Table, opt: PointerEvent): CellAddress | null {
    return table.cellAt(this.scenePoint(opt))
  }

  private isTouch(opt: PointerEvent): boolean {
    const event = opt.e as Event & { pointerType?: string }
    return event.type.startsWith('touch') || event.pointerType === 'touch'
  }

  /** "+" under the pointer, or a row/column border to drag, for the table in table mode. */
  private hitEdges(opt: PointerEvent) {
    const table = this.table
    if (!table) return { border: null, handle: null }
    const local = table.toLocalPoint(this.scenePoint(opt))
    const touch = this.isTouch(opt)
    const handle = table.insertHandleAt(
      local,
      touch ? HANDLE_HIT.touch : HANDLE_HIT.mouse,
    )
    const border = handle
      ? null
      : table.borderAt(local, touch ? BORDER_HIT.touch : BORDER_HIT.mouse)
    return { border, handle, local }
  }

  /**
   * Double click on a border: a column takes the width of its widest cell, a row drops its manual
   * height and fits its content again (never below the default height). One undo step.
   */
  private fitToContent({ axis, index }: InsertHandle) {
    const table = this.table
    if (!table) return
    const model =
      axis === 'col'
        ? setColumnWidth(
            table.model,
            index,
            table.fitColumnWidth(index) ?? DEFAULT_COLUMN_WIDTH,
          )
        : setRowMinHeight(table.model, index, DEFAULT_ROW_HEIGHT)
    this.commit(table, model)
    this.select(this.anchor, this.focus)
  }

  /** Inserts a row or column at a "+" handle; the cursor goes to the new line. */
  private insertAt({ axis, index }: InsertHandle) {
    this.structural((model) =>
      axis === 'col'
        ? {
            cursor: { col: index, row: this.anchor.row },
            model: insertColumns(model, index),
          }
        : {
            cursor: { col: this.anchor.col, row: index },
            model: insertRows(model, index),
          },
    )
    if (this.table) this.canvas.setActiveObject(this.table)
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

  private onMouseDown = (opt: PointerEvent) => {
    const target = opt.target
    const now = Date.now()

    // Clicks inside the editor move the caret; fabric handles them.
    if (this.editor?.owns(target)) return

    // "+" handles are outside the table, so fabric finds no target there.
    const { border, handle, local } = this.hitEdges(opt)
    if (handle) {
      this.insertAt(handle)
      return
    }
    // Row/column strips are outside the table too.
    const line =
      local && this.table
        ? this.table.lineHandleAt(local, this.isTouch(opt) ? 6 : 2)
        : null
    if (line && this.table) {
      this.editor?.finish('blur')
      const from = opt.e.shiftKey
        ? line.axis === 'col'
          ? this.anchor.col
          : this.anchor.row
        : line.index
      this.selectLines(line.axis, from, line.index)
      this.lineDrag = { axis: line.axis, from }
      this.canvas.setActiveObject(this.table)
      return
    }
    const corner =
      local && target === this.table
        ? this.table.objectHandleAt(
            local,
            this.isTouch(opt) ? HANDLE_HIT.touch : HANDLE_HIT.mouse,
          )
        : null
    if (corner !== null && this.table?.selectedObject) {
      const ref = this.table.selectedObject
      const rect = this.table.objectRect(ref)
      if (rect) {
        const corners = [
          { x: rect.x, y: rect.y },
          { x: rect.x + rect.width, y: rect.y },
          { x: rect.x, y: rect.y + rect.height },
          { x: rect.x + rect.width, y: rect.y + rect.height },
        ]
        this.objectResize = {
          before: this.table.model,
          corner,
          opposite: corners[3 - corner]!,
          ref,
          startHeight: rect.height,
          startWidth: rect.width,
        }
        return
      }
    }

    if (border && local && target === this.table) {
      this.editor?.finish('blur')
      const last = this.lastBorderDown
      const isDoubleOnBorder =
        !!last &&
        last.table === this.table &&
        last.axis === border.axis &&
        last.index === border.index &&
        now - last.time < DOUBLE_TAP_MS
      this.lastBorderDown = isDoubleOnBorder
        ? null
        : { ...border, table: this.table, time: now }
      if (isDoubleOnBorder) {
        this.fitToContent(border)
        return
      }
      const { colX, rowY } = this.table.tableLayout
      const edges = border.axis === 'col' ? colX : rowY
      this.resize = {
        axis: border.axis,
        before: this.table.model,
        index: border.index,
        start: border.axis === 'col' ? local.x : local.y,
        // The drawn size, not the stored minimum: a row taller than its minimum does not jump.
        startSize: edges[border.index + 1]! - edges[border.index]!,
      }
      return
    }

    if (!(target instanceof Table)) {
      this.lastDown = null
      this.exit()
      return
    }

    const cell = this.cellAt(target, opt)
    const isDouble = this.isDoubleTap(target, cell, now)
    this.lastDown = isDouble ? null : { cell, table: target, time: now }

    if (target === this.table) {
      if (!cell) return
      const objectHit = local ? target.objectAt(local) : null
      // A press on a cell object always works with the object (select, then drag); a quick second
      // press to drag a just selected picture must not start text editing as a double click.
      if (objectHit) {
        this.editor?.finish('blur')
        const selected = target.selectedObject
        const isSelected =
          !!selected &&
          addressEquals(selected.cell, objectHit.cell) &&
          selected.index === objectHit.index
        this.select(objectHit.cell, objectHit.cell, objectHit)
        if (!isSelected) {
          // The first click only selects the object. Dragging from it selects cells as usual:
          // pictures fill their cells, and a range selection must not pull them out by accident.
          this.dragging = true
          return
        }
        const point = this.scenePoint(opt)
        this.objectDrag = {
          ...objectHit,
          last: point,
          source: target,
          start: this.viewportPoint(opt),
          taken: null,
        }
        return
      }
      if (isDouble && addressEquals(cell, this.anchor)) {
        this.startEditing()
        return
      }
      if (opt.e.shiftKey) this.select(this.anchor, cell)
      else this.select(cell, cell)
      this.dragging = true
      return
    }

    // Another table (or the same one not in table mode): leave the current one; a double tap enters.
    this.exit()
    if (isDouble && cell) this.enter(target, cell)
  }

  private onMouseMove = (opt: PointerEvent) => {
    const table = this.table
    if (!table) return

    if (this.resize) {
      const { axis, index, start, startSize } = this.resize
      const local = table.toLocalPoint(this.scenePoint(opt))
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
      const { axis, from } = this.lineDrag
      const local = table.toLocalPoint(this.scenePoint(opt))
      const index =
        axis === 'col'
          ? columnAt(table.tableLayout, local.x)
          : rowAt(table.tableLayout, local.y)
      const last =
        axis === 'col'
          ? table.model.columns.length - 1
          : table.model.rows.length - 1
      // Past the table edge: the first or the last line.
      const position = axis === 'col' ? local.x : local.y
      const clamped = index >= 0 ? index : position < 0 ? 0 : last
      this.selectLines(axis, from, clamped)
      return
    }

    if (this.objectResize) {
      const { before, corner, opposite, ref, startHeight, startWidth } =
        this.objectResize
      const local = table.toLocalPoint(this.scenePoint(opt))
      const factor = Math.max(
        Math.abs(local.x - opposite.x) / startWidth,
        Math.abs(local.y - opposite.y) / startHeight,
      )
      const width = Math.max(MIN_OBJECT_SIZE, startWidth * factor)
      table.setModel(table.withObjectWidth(before, ref, width))
      this.canvas.setCursor(cornerCursor(corner))
      this.canvas.requestRenderAll()
      return
    }

    if (this.objectDrag) {
      this.dragObject(opt)
      return
    }

    if (!this.dragging) {
      const { border, handle, local } = this.hitEdges(opt)
      // Redraw only when the highlighted "+" changes, not on every pointer move.
      if (table.setInsertHover(handle)) this.canvas.requestRenderAll()
      const line = local && !handle ? table.lineHandleAt(local, 2) : null
      if (table.setLineHover(line)) this.canvas.requestRenderAll()
      const corner = local
        ? table.objectHandleAt(local, HANDLE_HIT.mouse)
        : null
      if (corner !== null) this.canvas.setCursor(cornerCursor(corner))
      else if (handle || line) this.canvas.setCursor('pointer')
      else if (border)
        this.canvas.setCursor(
          border.axis === 'col' ? 'col-resize' : 'row-resize',
        )
      return
    }
    const cell = this.cellAt(table, opt)
    if (cell && !addressEquals(cell, this.focus)) this.select(this.anchor, cell)
  }

  private onMouseUp = () => {
    this.dragging = false
    this.lineDrag = null
    const objectResize = this.objectResize
    this.objectResize = null
    if (objectResize && this.table) {
      if (this.table.model !== objectResize.before) this.modified(this.table)
      return
    }
    this.dropObject()
    const resize = this.resize
    this.resize = null
    if (resize && this.table && this.table.model !== resize.before)
      this.modified(this.table)
  }

  /** Moves the object being taken out of a cell; on the first real move it leaves the cell. */
  private dragObject(opt: PointerEvent) {
    const drag = this.objectDrag
    if (!drag) return
    const point = this.scenePoint(opt)
    drag.last = point

    if (!drag.taken) {
      const position = this.viewportPoint(opt)
      const distance = Math.hypot(
        position.x - drag.start.x,
        position.y - drag.start.y,
      )
      if (distance < DRAG_THRESHOLD) return
      drag.taken = this.takeOutOfCell(drag.source, drag.cell, drag.index)
      if (!drag.taken) {
        this.objectDrag = null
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

  private dropHighlight: Table | null = null

  private highlightDrop(hit: { cell: CellAddress; table: Table } | null) {
    if (this.dropHighlight && this.dropHighlight !== hit?.table)
      this.dropHighlight.setDropCell(null)
    hit?.table.setDropCell(hit.cell)
    this.dropHighlight = hit?.table ?? null
  }

  /** Ends a drag out of a cell: into the cell under the pointer, or onto the board. */
  private dropObject() {
    const drag = this.objectDrag
    this.objectDrag = null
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
      this.select(drag.cell, drag.cell, { cell: drag.cell, index: drag.index })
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
    if (target.table !== source) this.modified(source)
    this.addObjectToCell(target.table, target.cell, object, {
      userSized: isUserSized(serialized),
    })
    this.canvas.setActiveObject(this.table ?? target.table)
    this.canvas.requestRenderAll()
  }

  /** A cell object left on the board: the source table change and the new object are one undo step. */
  private finishOnBoard(source: Table, object: fabric.Object) {
    object.excludeFromExport = false
    this.modified(source)
    this.canvas.fire('object:modified', { target: object })
    this.exit()
    this.canvas.setActiveObject(object)
    this.canvas.requestRenderAll()
  }

  /** Deletes the selected cell object (Delete key, toolbar); one undo step. */
  removeSelectedObject() {
    const table = this.table
    const ref = table?.selectedObject
    if (!table || !ref) return
    this.commit(table, removeObject(table.model, ref.cell, ref.index))
    this.select(this.anchor, this.focus)
  }

  /**
   * Moves the selected cell object to the board, where it was drawn, in its own size (toolbar button:
   * easier than dragging a small picture with a finger). Leaves table mode and selects the object.
   */
  moveSelectedObjectToBoard() {
    const table = this.table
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

  /** Leaving the page (or the tab going to the background) ends typing, so the text is saved. */
  private onPageHide = (event: Event) => {
    if (event.type === 'pagehide' || document.visibilityState === 'hidden')
      this.editor?.finish('blur')
  }

  private onObjectRemoved = (opt: fabric.IEvent) => {
    if (opt.target === this.table) this.exit()
  }

  private onKeyDown = (event: KeyboardEvent) => {
    const table = this.table
    if (!table || this.editor || isTypingTarget(event.target)) return

    const direction = ARROWS[event.key]
    if (direction) {
      event.preventDefault()
      this.moveCursor(direction, event.shiftKey)
      return
    }
    switch (event.key) {
      case 'Tab':
        event.preventDefault()
        this.tab(event.shiftKey)
        return
      case 'Escape':
        event.preventDefault()
        // Esc goes one level up: from the selected object to its cell, then out of table mode.
        if (table.selectedObject) this.select(this.anchor, this.focus)
        else this.exit()
        return
      case 'Enter':
      case 'F2':
        event.preventDefault()
        this.startEditing()
        return
      case 'Delete':
      case 'Backspace': {
        event.preventDefault()
        if (table.selectedObject) {
          this.removeSelectedObject()
          return
        }
        const { range } = table.selection ?? {}
        if (range) this.commit(table, clearContent(table.model, range))
        return
      }
    }
    if (isPrintable(event)) {
      event.preventDefault()
      this.startEditing(event.key)
    }
  }

  /** Selects whole columns (or rows) `from`..`to`; the cursor goes to the first cell. */
  private selectLines(axis: 'col' | 'row', from: number, to: number) {
    const table = this.table
    if (!table) return
    const lastRow = table.model.rows.length - 1
    const lastCol = table.model.columns.length - 1
    const anchor =
      axis === 'col' ? { col: from, row: 0 } : { col: 0, row: from }
    const focus =
      axis === 'col' ? { col: to, row: lastRow } : { col: lastCol, row: to }
    this.select(masterOf(table.model, anchor), focus)
  }

  /**
   * Paste from Excel/Sheets/another table: in table mode it goes to the cursor cell (the table grows
   * when needed); otherwise a real table on the clipboard becomes a new table on the board.
   * Text typed into a cell or any input is left to the browser.
   */
  private onPaste = (event: ClipboardEvent) => {
    if (this.editor || isTypingTarget(event.target) || !event.clipboardData)
      return
    const image = Array.from(event.clipboardData.files).find(isImageFile)
    if (this.table && image) {
      event.preventDefault()
      this.insertImage(image)
      return
    }
    const clipboard = readClipboardTable({
      html: event.clipboardData.getData('text/html'),
      text: event.clipboardData.getData('text/plain'),
    })
    if (!clipboard) return

    if (this.table) {
      event.preventDefault()
      const at = this.anchor
      const { cols, rows } = gridSize(clipboard.grid)
      this.structural((model) => ({
        cursor: at,
        focus: { col: at.col + cols - 1, row: at.row + rows - 1 },
        model: pasteGrid(model, at, clipboard.grid),
      }))
      return
    }
    if (!clipboard.isTable) return
    event.preventDefault()
    addTable(this.canvas, tableFromGrid(clipboard.grid))
  }

  /** Copies the selected range as HTML (structure and styles) and TSV. */
  private onCopy = (event: ClipboardEvent) => {
    const table = this.table
    const range = table?.selection?.range
    if (!table || !range || this.editor || isTypingTarget(event.target)) return
    if (!event.clipboardData) return
    const { html, text } = serializeRange(table.model, range)
    event.clipboardData.setData('text/html', html)
    event.clipboardData.setData('text/plain', text)
    event.preventDefault()
  }

  private onCut = (event: ClipboardEvent) => {
    const table = this.table
    const range = table?.selection?.range
    this.onCopy(event)
    if (table && range && event.defaultPrevented)
      this.commit(table, clearContent(table.model, range))
  }

  private onDragOver = (event: DragEvent) => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
  }

  /** An image file dropped on a cell goes into it; dropped elsewhere it lands on the board. */
  private onDrop = (event: DragEvent) => {
    const file = Array.from(event.dataTransfer?.files ?? []).find(isImageFile)
    if (!file) return
    event.preventDefault()
    const pointer = this.canvas.getPointer(event)
    const point = new fabric.Point(pointer.x, pointer.y)
    const target = findTableAt(this.canvas, point)
    void imageFromFile(file).then((image) => {
      if (target) {
        this.addObjectToCell(target.table, target.cell, image)
        if (target.table !== this.table)
          this.canvas.setActiveObject(target.table)
        this.canvas.requestRenderAll()
        return
      }
      // On the board: a big photo should not cover the whole screen.
      fitObject(image, BOARD_IMAGE_SIZE)
      image.setPositionByOrigin(point, 'center', 'center')
      this.canvas.add(image)
      this.canvas.setActiveObject(image)
      this.canvas.requestRenderAll()
    })
  }

  private notify() {
    const table = this.table
    this.snapshot = table
      ? {
          editing: !!this.editor,
          model: table.model,
          selectedObject: table.selectedObject,
          selection: table.selection,
          table,
        }
      : EMPTY_STATE
    const state = this.snapshot
    this.listeners.forEach((listener) => listener(state))
  }
}
