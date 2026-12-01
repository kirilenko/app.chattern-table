import type { fabric } from 'fabric'

import type { BoardHistory } from './history'

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT')

/**
 * Board shortcuts: undo/redo and Delete for selected objects. Listens on `window`, so object-specific
 * handlers on `document` (e.g. a table in table mode clearing cells) run first and can take the key
 * with `preventDefault()`. Keys typed into texts and inputs are left alone.
 */
export const attachBoardKeyboard = (
  canvas: fabric.Canvas,
  history: BoardHistory,
): (() => void) => {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || isTypingTarget(event.target)) return
    const mod = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()

    if (mod && key === 'z') {
      event.preventDefault()
      if (event.shiftKey) history.redo()
      else history.undo()
      return
    }
    if (mod && key === 'y') {
      event.preventDefault()
      history.redo()
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const selected = canvas.getActiveObjects()
      if (!selected.length) return
      event.preventDefault()
      canvas.discardActiveObject()
      canvas.remove(...selected)
      canvas.requestRenderAll()
    }
  }
  window.addEventListener('keydown', onKeyDown)
  return () => window.removeEventListener('keydown', onKeyDown)
}
