import { fabric } from 'fabric'

import {
  type CellAddress,
  getCell,
  setText,
  type TableData,
} from '@/modules/table-model'

import { cellTextboxOptions, wrapToWidth } from './cell-content'
import type { Table } from './table'

/** Why editing ended; the controller decides where the cursor goes next. */
export type EditorExit = 'blur' | 'enter' | 'escape' | 'shift-tab' | 'tab'

export type CellEditorOptions = {
  /** Text to start with instead of the cell text (typing a letter replaces the content, like Excel). */
  initialText?: string
  onExit: (reason: EditorExit, changed: boolean) => void
}

/**
 * In-place text editing: a temporary `fabric.Textbox` over the cell with the table's transform
 * (rotation, scale, zoom), so caret, selection and IME come from fabric. Every change goes to the model
 * right away, so the row grows while typing; leaving always keeps the text (undo is Ctrl+Z).
 */
export class CellEditor {
  readonly table: Table
  readonly cell: CellAddress
  private readonly canvas: fabric.Canvas
  private readonly textbox: fabric.Textbox
  private readonly before: TableData
  private readonly onExit: CellEditorOptions['onExit']
  private finished = false

  constructor(
    canvas: fabric.Canvas,
    table: Table,
    cell: CellAddress,
    { initialText, onExit }: CellEditorOptions,
  ) {
    this.canvas = canvas
    this.table = table
    this.cell = cell
    this.before = table.model
    this.onExit = onExit

    if (initialText !== undefined)
      table.setModel(setText(table.model, cell, initialText))
    const data = getCell(table.model, cell)

    this.textbox = new fabric.Textbox(data.text, {
      ...cellTextboxOptions(data),
      excludeFromExport: true,
      hasBorders: false,
      hasControls: false,
      lockMovementX: true,
      lockMovementY: true,
      objectCaching: false,
      padding: 0,
    })
    table.setEditingCell(cell)
    this.position()

    canvas.add(this.textbox)
    canvas.setActiveObject(this.textbox)
    this.textbox.enterEditing()
    const end = this.textbox.text?.length ?? 0
    this.textbox.setSelectionStart(end)
    this.textbox.setSelectionEnd(end)

    // Capture phase on the same element runs before fabric's own keydown handler.
    this.textbox.hiddenTextarea?.addEventListener(
      'keydown',
      this.onKeyDown,
      true,
    )
    this.textbox.on('changed', this.onChanged)
    this.textbox.on('editing:exited', this.onEditingExited)
    canvas.requestRenderAll()
  }

  owns(object: fabric.Object | undefined): boolean {
    return object === this.textbox
  }

  /** Ends editing keeping the text. Safe to call more than once. */
  finish(reason: EditorExit = 'blur') {
    if (this.finished) return
    this.finished = true
    this.textbox.hiddenTextarea?.removeEventListener(
      'keydown',
      this.onKeyDown,
      true,
    )
    this.textbox.off('changed', this.onChanged)
    this.textbox.off('editing:exited', this.onEditingExited)
    if (this.textbox.isEditing) this.textbox.exitEditing()
    this.canvas.remove(this.textbox)
    this.table.setEditingCell(null)
    this.canvas.requestRenderAll()
    this.onExit(reason, this.table.model !== this.before)
  }

  private position() {
    const rect = this.table.textRect(this.cell)
    const topLeft = this.table.toScenePoint(rect.x, rect.y)
    this.textbox.set({
      angle: this.table.angle,
      flipX: this.table.flipX,
      flipY: this.table.flipY,
      left: topLeft.x,
      scaleX: this.table.scaleX,
      scaleY: this.table.scaleY,
      top: topLeft.y,
    })
    // Same wrapping as the table draws, so the text does not jump when editing starts.
    wrapToWidth(this.textbox, rect.width)
    this.textbox.setCoords()
  }

  private onChanged = () => {
    const text = this.textbox.text ?? ''
    this.table.setModel(setText(this.table.model, this.cell, text))
    // The editor is not a board object: the table reports the change. Without this, fabric's
    // exitEditing() would fire `object:modified` for the temporary textbox (an extra undo step).
    Object.assign(this.textbox, { _textBeforeEdit: text })
    this.position()
    this.canvas.requestRenderAll()
  }

  private onEditingExited = () => this.finish('blur')

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing) return
    const stop = () => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    if (event.key === 'Enter' && event.altKey) {
      // Alt+Enter is the Excel line break; Shift+Enter makes a new line natively.
      stop()
      const textarea = event.currentTarget as HTMLTextAreaElement
      textarea.setRangeText(
        '\n',
        textarea.selectionStart,
        textarea.selectionEnd,
        'end',
      )
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      stop()
      this.finish('enter')
      return
    }
    if (event.key === 'Escape') {
      stop()
      this.finish('escape')
      return
    }
    if (event.key === 'Tab') {
      stop()
      this.finish(event.shiftKey ? 'shift-tab' : 'tab')
    }
  }
}
