import { fabric } from 'fabric'

import {
  addressEquals,
  type CellAddress,
  cellRange,
  type Direction,
  expandRange,
  move,
  tabStep,
} from '@/modules/table-model'

import { Table } from './table'

/** Two pointer downs on the same table within this time count as a double click / double tap. */
const DOUBLE_TAP_MS = 350

const ARROWS: Record<string, Direction> = {
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
}

export type TableControllerState = {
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

/**
 * Table mode for every table on one canvas. All state lives here, per canvas, never in module scope:
 * which table is active, the anchor of the selection and its moving end (focus).
 */
export class TableController {
  private readonly canvas: fabric.Canvas
  private table: Table | null = null
  private anchor: CellAddress = { col: 0, row: 0 }
  private focus: CellAddress = { col: 0, row: 0 }
  private dragging = false
  /** Table props changed for table mode, restored on exit. */
  private savedProps: Pick<
    fabric.Object,
    'hoverCursor' | 'lockMovementX' | 'lockMovementY'
  > | null = null
  private lastDown: { table: Table; time: number } | null = null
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
    return { table: this.table }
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

  /** Leaves table mode; the table stays selected as an object. */
  exit() {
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

  private cellAt(table: Table, opt: PointerEvent): CellAddress | null {
    const pointer = opt.absolutePointer ?? this.canvas.getPointer(opt.e)
    return table.cellAt(new fabric.Point(pointer.x, pointer.y))
  }

  private onMouseDown = (opt: PointerEvent) => {
    const target = opt.target
    const now = Date.now()

    if (!(target instanceof Table)) {
      this.lastDown = null
      this.exit()
      return
    }

    const cell = this.cellAt(target, opt)
    if (target === this.table) {
      if (!cell) return
      if (opt.e.shiftKey) this.select(this.anchor, cell)
      else this.select(cell, cell)
      this.dragging = true
      return
    }

    // Another table (or the same one not in table mode): leave the current one; a double tap enters.
    this.exit()
    const isDouble =
      this.lastDown?.table === target &&
      now - this.lastDown.time < DOUBLE_TAP_MS
    this.lastDown = isDouble ? null : { table: target, time: now }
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
    if (!this.table || isTypingTarget(event.target)) return
    const direction = ARROWS[event.key]
    if (direction) {
      event.preventDefault()
      this.moveCursor(direction, event.shiftKey)
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      const next = tabStep(this.table.model, this.anchor, event.shiftKey)
      if (next) this.select(next, next)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      this.exit()
    }
  }

  private notify() {
    const state = this.state
    this.listeners.forEach((listener) => listener(state))
  }
}
