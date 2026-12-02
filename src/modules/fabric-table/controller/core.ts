import type { fabric } from 'fabric'

import { imageFromFile } from '@/lib/image-file'
import {
  addObject,
  addressEquals,
  type Axis,
  type CellAddress,
  type CellObject,
  cellRange,
  type CellStyle,
  clampAddress,
  deleteColumns,
  deleteRows,
  type Direction,
  expandRange,
  insertColumns,
  insertRows,
  masterOf,
  mergeCells,
  move,
  rangeEquals,
  rangeSize,
  removeObject,
  rowCount,
  setStyle as setStyleIn,
  type TableData,
  tabStep,
  unmergeRange,
} from '@/modules/table-model'

import { CellEditor, type EditorExit } from '../cell-editor'
import { USER_SIZED_KEY } from '../layout'
import { type CellObjectRef, type Table, type TableSelection } from '../table'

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

/** A model operation on the selection and where the cursor (and the selection end) goes after it. */
type StructuralOperation = (
  model: TableData,
  range: TableSelection['range'],
) => { cursor: CellAddress; focus?: CellAddress; model: TableData }

/**
 * Table mode state shared by the pointer, keyboard, clipboard and cell object handlers: the active
 * table, the selection (anchor + moving end), the cell editor, and the operations that change the
 * table as one undo step. All of it is per canvas, never in module scope.
 */
export class TableModeCore {
  readonly canvas: fabric.Canvas
  table: Table | null = null
  anchor: CellAddress = { col: 0, row: 0 }
  focus: CellAddress = { col: 0, row: 0 }
  editor: CellEditor | null = null
  /** Called when table mode ends or typing starts: pointer gestures in progress are dropped. */
  onPointerReset: () => void = () => {}
  /** Table props changed for table mode, restored on exit. */
  private savedProps: Pick<
    fabric.Object,
    'hasControls' | 'hoverCursor' | 'lockMovementX' | 'lockMovementY'
  > | null = null
  private listeners = new Set<Listener>()
  /** Same object until something changes (fits `useSyncExternalStore`). */
  private snapshot: TableControllerState = EMPTY_STATE

  constructor(canvas: fabric.Canvas) {
    this.canvas = canvas
  }

  get state(): TableControllerState {
    return this.snapshot
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  clearListeners() {
    this.listeners.clear()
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
    this.onPointerReset()
    if (this.savedProps) table.set(this.savedProps)
    this.savedProps = null
    table.setSelection(null)
    table.setSelectedObject(null)
    table.setInsertHover(null)
    table.setLineHover(null)
    this.canvas.requestRenderAll()
    this.notify()
  }

  /** Starts typing in the cursor cell; `initialText` replaces its content. */
  startEditing(initialText?: string) {
    const table = this.table
    if (!table || this.editor) return
    this.onPointerReset()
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

  /** Tab / Shift+Tab: the next cell in reading order; Tab in the last cell adds a row. */
  tab(backwards: boolean) {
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

  /** Sets the cell selection; a selected cell object is kept only when passed (anything else drops it). */
  select(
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

  /** Selects whole columns (or rows) `from`..`to`; the cursor goes to the first cell. */
  selectLines(axis: Axis, from: number, to: number) {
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

  /** Applies a model change as one user action (one undo step). */
  commit(table: Table, model: TableData) {
    // Same model (e.g. fitting an already fitted column): no empty undo step.
    if (model === table.model) return
    table.setModel(model)
    this.modified(table)
  }

  /** Reports a change already applied to the table: one undo step, redraw, UI update. */
  modified(table: Table) {
    table.setCoords()
    this.canvas.fire('object:modified', { target: table })
    this.canvas.requestRenderAll()
    this.notify()
  }

  /**
   * Runs a model operation on the selection as one undo step and puts the cursor where the operation
   * says (clamped to the new table size and resolved to a visible cell).
   */
  structural(operation: StructuralOperation) {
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

  /** Deletes the selected cell object (Delete key, toolbar); one undo step. */
  removeSelectedObject() {
    const table = this.table
    const ref = table?.selectedObject
    if (!table || !ref) return
    this.commit(table, removeObject(table.model, ref.cell, ref.index))
    this.select(this.anchor, this.focus)
  }

  notify() {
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
}
