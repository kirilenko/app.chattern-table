import type { fabric } from 'fabric'

import type { CellAddress, CellStyle, Direction } from '@/modules/table-model'

import { BoardToCellDrop } from '../cell-drop'
import type { Table } from '../table'
import { CellObjects } from './cell-objects'
import {
  handleCopy,
  handleCut,
  handleDragOver,
  handleFileDrop,
  handlePaste,
} from './clipboard'
import { type TableControllerState, TableModeCore } from './core'
import { handleTableKey } from './keyboard'
import { PointerInput } from './pointer'

export type { TableControllerState }

/**
 * Table mode for every table on one canvas: one active table, its selection and cell editor
 * (`TableModeCore`), driven by the pointer, keyboard and clipboard. Subscribes to the canvas and the
 * document on creation; `dispose()` removes everything.
 */
export class TableController {
  private readonly canvas: fabric.Canvas
  private readonly core: TableModeCore
  private readonly objects: CellObjects
  private readonly pointer: PointerInput
  /** Board objects dropped into cells (works without table mode). */
  private readonly boardDrop: BoardToCellDrop

  constructor(canvas: fabric.Canvas) {
    this.canvas = canvas
    this.core = new TableModeCore(canvas)
    this.objects = new CellObjects(this.core)
    this.pointer = new PointerInput(this.core, this.objects)
    this.core.onPointerReset = () => this.pointer.reset()

    canvas.on('mouse:down', this.pointer.onMouseDown)
    canvas.on('mouse:move', this.pointer.onMouseMove)
    canvas.on('mouse:up', this.pointer.onMouseUp)
    canvas.on('object:removed', this.onObjectRemoved)
    document.addEventListener('keydown', this.onKeyDown)
    document.addEventListener('paste', this.onPaste)
    document.addEventListener('copy', this.onCopy)
    document.addEventListener('cut', this.onCut)
    // A tablet may unload a tab in the background: the text being typed must reach the autosave.
    window.addEventListener('pagehide', this.onPageHide)
    document.addEventListener('visibilitychange', this.onPageHide)
    canvas.getSelectionElement().addEventListener('dragover', handleDragOver)
    canvas.getSelectionElement().addEventListener('drop', this.onDrop)
    this.boardDrop = new BoardToCellDrop(canvas, (table, cell, object) => {
      this.core.addObjectToCell(table, cell, object)
      canvas.setActiveObject(table)
      canvas.requestRenderAll()
    })
  }

  dispose() {
    this.core.exit()
    this.canvas.off('mouse:down', this.pointer.onMouseDown as never)
    this.canvas.off('mouse:move', this.pointer.onMouseMove as never)
    this.canvas.off('mouse:up', this.pointer.onMouseUp)
    this.canvas.off('object:removed', this.onObjectRemoved)
    document.removeEventListener('keydown', this.onKeyDown)
    document.removeEventListener('paste', this.onPaste)
    document.removeEventListener('copy', this.onCopy)
    document.removeEventListener('cut', this.onCut)
    window.removeEventListener('pagehide', this.onPageHide)
    document.removeEventListener('visibilitychange', this.onPageHide)
    const element = this.canvas.getSelectionElement()
    element.removeEventListener('dragover', handleDragOver)
    element.removeEventListener('drop', this.onDrop)
    this.boardDrop.dispose()
    this.core.clearListeners()
  }

  get state(): TableControllerState {
    return this.core.state
  }

  subscribe(listener: (state: TableControllerState) => void): () => void {
    return this.core.subscribe(listener)
  }

  /** Enters table mode on `table` with the cursor at `cell` (top-left by default). */
  enter(table: Table, cell?: CellAddress) {
    this.core.enter(table, cell)
  }

  /** Leaves table mode (saving the text being typed); the table stays selected as an object. */
  exit() {
    this.core.exit()
  }

  /** Starts typing in the cursor cell; `initialText` replaces its content. */
  startEditing(initialText?: string) {
    this.core.startEditing(initialText)
  }

  /** Moves the cursor (or, with `extend`, the end of the selection) by one cell. */
  moveCursor(direction: Direction, extend = false) {
    this.core.moveCursor(direction, extend)
  }

  insertRow(position: 'above' | 'below') {
    this.core.insertRow(position)
  }

  insertColumn(position: 'left' | 'right') {
    this.core.insertColumn(position)
  }

  deleteRows() {
    this.core.deleteRows()
  }

  deleteColumns() {
    this.core.deleteColumns()
  }

  /** Alignment, fill and font for the selection. */
  setStyle(patch: Partial<CellStyle>) {
    this.core.setStyle(patch)
  }

  merge() {
    this.core.merge()
  }

  unmerge() {
    this.core.unmerge()
  }

  /** Puts a board object into a cell after its content; one undo step. */
  addObjectToCell(
    table: Table,
    cell: CellAddress,
    object: fabric.Object,
    options?: { userSized?: boolean },
  ) {
    this.core.addObjectToCell(table, cell, object, options)
  }

  /** Image file into the cursor cell (toolbar button, paste). */
  insertImage(file: Blob) {
    this.core.insertImage(file)
  }

  /** Deletes the selected cell object (Delete key, toolbar); one undo step. */
  removeSelectedObject() {
    this.core.removeSelectedObject()
  }

  /** Moves the selected cell object to the board where it was drawn; leaves table mode. */
  moveSelectedObjectToBoard() {
    this.objects.moveSelectedToBoard()
  }

  private onKeyDown = (event: KeyboardEvent) => handleTableKey(this.core, event)
  private onPaste = (event: ClipboardEvent) => handlePaste(this.core, event)
  private onCopy = (event: ClipboardEvent) => handleCopy(this.core, event)
  private onCut = (event: ClipboardEvent) => handleCut(this.core, event)
  private onDrop = (event: DragEvent) => handleFileDrop(this.core, event)

  /** Leaving the page (or the tab going to the background) ends typing, so the text is saved. */
  private onPageHide = (event: Event) => {
    if (event.type === 'pagehide' || document.visibilityState === 'hidden')
      this.core.editor?.finish('blur')
  }

  private onObjectRemoved = (opt: fabric.IEvent) => {
    if (opt.target === this.core.table) this.core.exit()
  }
}
