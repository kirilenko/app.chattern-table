import { fabric } from 'fabric'

import {
  BOARD_IMAGE_SIZE,
  fitObject,
  imageFromFile,
  isImageFile,
} from '@/lib/image-file'
import { readClipboardTable, serializeRange } from '@/modules/table-clipboard'
import {
  clearContent,
  gridSize,
  pasteGrid,
  tableFromGrid,
} from '@/modules/table-model'

import { addTable } from '../add-table'
import { findTableAt } from '../cell-drop'
import type { TableModeCore } from './core'
import { isTypingTarget } from './typing-target'

/**
 * Paste from Excel/Sheets/another table: in table mode it goes to the cursor cell (the table grows
 * when needed); otherwise a real table on the clipboard becomes a new table on the board.
 * Text typed into a cell or any input is left to the browser.
 */
export const handlePaste = (core: TableModeCore, event: ClipboardEvent) => {
  if (core.editor || isTypingTarget(event.target) || !event.clipboardData)
    return
  const image = Array.from(event.clipboardData.files).find(isImageFile)
  if (core.table && image) {
    event.preventDefault()
    core.insertImage(image)
    return
  }
  const clipboard = readClipboardTable({
    html: event.clipboardData.getData('text/html'),
    text: event.clipboardData.getData('text/plain'),
  })
  if (!clipboard) return

  if (core.table) {
    event.preventDefault()
    const at = core.anchor
    const { cols, rows } = gridSize(clipboard.grid)
    core.structural((model) => ({
      cursor: at,
      focus: { col: at.col + cols - 1, row: at.row + rows - 1 },
      model: pasteGrid(model, at, clipboard.grid),
    }))
    return
  }
  if (!clipboard.isTable) return
  event.preventDefault()
  addTable(core.canvas, tableFromGrid(clipboard.grid))
}

/** Copies the selected range as HTML (structure and styles) and TSV. */
export const handleCopy = (core: TableModeCore, event: ClipboardEvent) => {
  const table = core.table
  const range = table?.selection?.range
  if (!table || !range || core.editor || isTypingTarget(event.target)) return
  if (!event.clipboardData) return
  const { html, text } = serializeRange(table.model, range)
  event.clipboardData.setData('text/html', html)
  event.clipboardData.setData('text/plain', text)
  event.preventDefault()
}

export const handleCut = (core: TableModeCore, event: ClipboardEvent) => {
  const table = core.table
  const range = table?.selection?.range
  handleCopy(core, event)
  if (table && range && event.defaultPrevented)
    core.commit(table, clearContent(table.model, range))
}

/** Lets an image file be dropped on the canvas. */
export const handleDragOver = (event: DragEvent) => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
}

/** An image file dropped on a cell goes into it; dropped elsewhere it lands on the board. */
export const handleFileDrop = (core: TableModeCore, event: DragEvent) => {
  const file = Array.from(event.dataTransfer?.files ?? []).find(isImageFile)
  if (!file) return
  event.preventDefault()
  const { canvas } = core
  const pointer = canvas.getPointer(event)
  const point = new fabric.Point(pointer.x, pointer.y)
  const target = findTableAt(canvas, point)
  void imageFromFile(file).then((image) => {
    if (target) {
      core.addObjectToCell(target.table, target.cell, image)
      if (target.table !== core.table) canvas.setActiveObject(target.table)
      canvas.requestRenderAll()
      return
    }
    // On the board: a big photo should not cover the whole screen.
    fitObject(image, BOARD_IMAGE_SIZE)
    image.setPositionByOrigin(point, 'center', 'center')
    canvas.add(image)
    canvas.setActiveObject(image)
    canvas.requestRenderAll()
  })
}
