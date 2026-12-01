import { fabric } from 'fabric'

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
  rangeSize,
  rowCount,
  setColumnWidth,
  setStyle as setStyleIn,
  type TableData,
  tableFromGrid,
  tabStep,
  unmergeRange,
} from '@/modules/table-model'

import { addTable } from './add-table'
import { CellEditor, type EditorExit } from './cell-editor'
import { imageFromFile, isImageFile } from './image-file'
import { type InsertHandle, Table, type TableSelection } from './table'

/** Hit areas in screen pixels: a finger needs more room than a mouse. */
const HANDLE_HIT = { mouse: 10, touch: 18 }
const BORDER_HIT = { mouse: 4, touch: 10 }

/** Longest side of an image dropped on the board (outside tables), in scene units. */
const BOARD_IMAGE_SIZE = 400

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
  selection: TableSelection | null
  /** The table in table mode, if any (only one at a time). */
  table: Table | null
}

const EMPTY_STATE: TableControllerState = {
  editing: false,
  model: null,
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
  /** Column border being dragged: width follows the pointer, one undo step on release. */
  private resize: {
    before: TableData
    col: number
    startWidth: number
    startX: number
  } | null = null
  /** Table props changed for table mode, restored on exit. */
  private savedProps: Pick<
    fabric.Object,
    'hasControls' | 'hoverCursor' | 'lockMovementX' | 'lockMovementY'
  > | null = null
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
    canvas.getSelectionElement().addEventListener('dragover', this.onDragOver)
    canvas.getSelectionElement().addEventListener('drop', this.onDrop)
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
    this.canvas
      .getSelectionElement()
      .removeEventListener('dragover', this.onDragOver)
    this.canvas.getSelectionElement().removeEventListener('drop', this.onDrop)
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
  addObjectToCell(table: Table, cell: CellAddress, object: fabric.Object) {
    const serialized = object.toObject() as CellObject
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
    table.setInsertHover(null)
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
    table.setModel(model)
    this.modified(table)
  }

  private modified(table: Table) {
    table.setCoords()
    this.canvas.fire('object:modified', { target: table })
    this.canvas.requestRenderAll()
    this.notify()
  }

  private select(anchor: CellAddress, focus: CellAddress) {
    const table = this.table
    if (!table) return
    this.anchor = anchor
    this.focus = focus
    table.setSelection({
      cursor: anchor,
      range: expandRange(table.model, cellRange(anchor, focus)),
    })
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

  private cellAt(table: Table, opt: PointerEvent): CellAddress | null {
    return table.cellAt(this.scenePoint(opt))
  }

  private isTouch(opt: PointerEvent): boolean {
    const event = opt.e as Event & { pointerType?: string }
    return event.type.startsWith('touch') || event.pointerType === 'touch'
  }

  /** "+" under the pointer, or a column border to drag, for the table in table mode. */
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
      : table.columnBorderAt(local, touch ? BORDER_HIT.touch : BORDER_HIT.mouse)
    return { border, handle, local }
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
    if (border !== null && local && target === this.table) {
      this.editor?.finish('blur')
      this.resize = {
        before: this.table.model,
        col: border,
        startWidth: this.table.model.columns[border]!.width,
        startX: local.x,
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
      const { col, startWidth, startX } = this.resize
      const x = table.toLocalPoint(this.scenePoint(opt)).x
      table.setModel(setColumnWidth(table.model, col, startWidth + x - startX))
      this.canvas.setCursor('col-resize')
      this.canvas.requestRenderAll()
      return
    }

    if (!this.dragging) {
      const { border, handle } = this.hitEdges(opt)
      // Redraw only when the highlighted "+" changes, not on every pointer move.
      if (table.setInsertHover(handle)) this.canvas.requestRenderAll()
      if (handle) this.canvas.setCursor('pointer')
      else if (border !== null) this.canvas.setCursor('col-resize')
      return
    }
    const cell = this.cellAt(table, opt)
    if (cell && !addressEquals(cell, this.focus)) this.select(this.anchor, cell)
  }

  private onMouseUp = () => {
    this.dragging = false
    const resize = this.resize
    this.resize = null
    if (resize && this.table && this.table.model !== resize.before)
      this.modified(this.table)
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
        this.exit()
        return
      case 'Enter':
      case 'F2':
        event.preventDefault()
        this.startEditing()
        return
      case 'Delete':
      case 'Backspace': {
        event.preventDefault()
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

  /** Topmost table with a cell under the scene point. */
  private tableAt(
    point: fabric.Point,
  ): { cell: CellAddress; table: Table } | null {
    const objects = this.canvas.getObjects()
    for (let i = objects.length - 1; i >= 0; i--) {
      const object = objects[i]
      if (!(object instanceof Table)) continue
      const cell = object.cellAt(point)
      if (cell) return { cell, table: object }
    }
    return null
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
    const target = this.tableAt(point)
    void imageFromFile(file).then((image) => {
      if (target) {
        this.addObjectToCell(target.table, target.cell, image)
        if (target.table !== this.table)
          this.canvas.setActiveObject(target.table)
        this.canvas.requestRenderAll()
        return
      }
      // On the board: a big photo should not cover the whole screen.
      image.scale(
        Math.min(1, BOARD_IMAGE_SIZE / Math.max(image.width!, image.height!)),
      )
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
          selection: table.selection,
          table,
        }
      : EMPTY_STATE
    const state = this.snapshot
    this.listeners.forEach((listener) => listener(state))
  }
}
