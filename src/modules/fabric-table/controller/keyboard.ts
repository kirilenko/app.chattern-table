import { clearContent, type Direction } from '@/modules/table-model'

import type { TableModeCore } from './core'
import { isTypingTarget } from './typing-target'

const ARROWS: Record<string, Direction> = {
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
}

/** A key that types a character (not a shortcut): starts editing with that character, like Excel. */
const isPrintable = (event: KeyboardEvent): boolean =>
  event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey

/** Keys in table mode (not while typing in a cell: the editor handles those). */
export const handleTableKey = (core: TableModeCore, event: KeyboardEvent) => {
  const table = core.table
  if (!table || core.editor || isTypingTarget(event.target)) return

  const direction = ARROWS[event.key]
  if (direction) {
    event.preventDefault()
    core.moveCursor(direction, event.shiftKey)
    return
  }
  switch (event.key) {
    case 'Tab':
      event.preventDefault()
      core.tab(event.shiftKey)
      return
    case 'Escape':
      event.preventDefault()
      // Esc goes one level up: from the selected object to its cell, then out of table mode.
      if (table.selectedObject) core.select(core.anchor, core.focus)
      else core.exit()
      return
    case 'Enter':
    case 'F2':
      event.preventDefault()
      core.startEditing()
      return
    case 'Delete':
    case 'Backspace': {
      event.preventDefault()
      if (table.selectedObject) {
        core.removeSelectedObject()
        return
      }
      const { range } = table.selection ?? {}
      if (range) core.commit(table, clearContent(table.model, range))
      return
    }
  }
  if (isPrintable(event)) {
    event.preventDefault()
    core.startEditing(event.key)
  }
}
