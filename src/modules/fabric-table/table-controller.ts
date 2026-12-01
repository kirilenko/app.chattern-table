import { fabric } from 'fabric'

import {
  addressEquals,
  type CellAddress,
  cellRange,
  clearContent,
  type Direction,
  expandRange,
  insertRows,
  move,
  rowCount,
  type TableData,
  tabStep,
} from '@/modules/table-model'

import { CellEditor, type EditorExit } from './cell-editor'
import { Table } from './table'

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
  /** The table in table mode, if any (only one at a time). */
  table: Table | null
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
  /** Table props changed for table mode, restored on exit. */
  private savedProps: Pick<
    fabric.Object,
    'hoverCursor' | 'lockMovementX' | 'lockMovementY'
  > | null = null
  /** Last pointer down, to recognise a double tap on a table (enter mode) or a cell (edit). */
  private lastDown: {
    cell: CellAddress | null
    table: Table
    time: number
  } | null = null
  private listeners = new Set<Listener>()

  constructor(canvas: fabric.Canvas) {
    this.canvas = canvas
    canvas.on('mouse:down', this.onMouseDown)
    canvas.on('mouse:move', this.onMouseMove)
    canvas.on('mouse:up', this.onMouseUp)
    canvas.on('object:removed', this.onObjectRemoved)
    document.addEventListener('keydown', this.onKeyDown)
  }

  dispose() {
    this.exit()
    this.canvas.off('mouse:down', this.onMouseDown as never)
    this.canvas.off('mouse:move', this.onMouseMove as never)
    this.canvas.off('mouse:up', this.onMouseUp)
    this.canvas.off('object:removed', this.onObjectRemoved)
    document.removeEventListener('keydown', this.onKeyDown)
    this.listeners.clear()
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  get state(): TableControllerState {
    return { editing: !!this.editor, table: this.table }
  }

  /** Enters table mode on `table` with the cursor at `cell` (top-left by default). */
  enter(table: Table, cell: CellAddress = { col: 0, row: 0 }) {
    if (this.table !== table) {
      this.exit()
      this.table = table
      this.savedProps = {
        hoverCursor: table.hoverCursor,
        lockMovementX: table.lockMovementX,
        lockMovementY: table.lockMovementY,
      }
      // Dragging inside the table selects cells instead of moving it.
      table.set({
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

  private cellAt(table: Table, opt: PointerEvent): CellAddress | null {
    const pointer = opt.absolutePointer ?? this.canvas.getPointer(opt.e)
    return table.cellAt(new fabric.Point(pointer.x, pointer.y))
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
    if (!this.dragging || !this.table) return
    const cell = this.cellAt(this.table, opt)
    if (cell && !addressEquals(cell, this.focus)) this.select(this.anchor, cell)
  }

  private onMouseUp = () => {
    this.dragging = false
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

  private notify() {
    const state = this.state
    this.listeners.forEach((listener) => listener(state))
  }
}
