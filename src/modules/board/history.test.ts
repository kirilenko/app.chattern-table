import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BoardHistory } from './history'

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve))
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

let canvas: fabric.Canvas
let history: BoardHistory

beforeEach(() => {
  localStorage.clear()
  canvas = new fabric.Canvas(document.createElement('canvas'))
  history = new BoardHistory(canvas, { storageKey: 'test-board' })
})

afterEach(() => {
  history.dispose()
  canvas.dispose()
})

const rect = (left = 0) => new fabric.Rect({ height: 10, left, width: 10 })

describe('BoardHistory', () => {
  it('undoes and redoes added objects', async () => {
    canvas.add(rect())
    await flush()
    expect(history.state).toEqual({ canRedo: false, canUndo: true })
    history.undo()
    await settle()
    expect(canvas.getObjects()).toHaveLength(0)
    expect(history.state.canRedo).toBe(true)
    history.redo()
    await settle()
    expect(canvas.getObjects()).toHaveLength(1)
  })

  it('collapses the events of one action into one step', async () => {
    const a = rect()
    canvas.add(a)
    await flush()
    canvas.remove(a)
    canvas.add(rect(50))
    await flush()
    history.undo()
    await settle()
    expect(canvas.getObjects().map((object) => object.left)).toEqual([0])
  })

  it('ignores temporary objects excluded from export', async () => {
    canvas.add(new fabric.Textbox('editor', { excludeFromExport: true }))
    await flush()
    expect(history.state.canUndo).toBe(false)
  })

  it('a new action clears redo', async () => {
    canvas.add(rect())
    await flush()
    history.undo()
    await settle()
    canvas.add(rect(20))
    await flush()
    expect(history.state.canRedo).toBe(false)
  })

  it('saves to localStorage and restores the board on start', async () => {
    canvas.add(rect(33))
    await flush()
    const restoredCanvas = new fabric.Canvas(document.createElement('canvas'))
    const restored = new BoardHistory(restoredCanvas, {
      storageKey: 'test-board',
    })
    await settle()
    expect(restoredCanvas.getObjects().map((object) => object.left)).toEqual([
      33,
    ])
    expect(restored.state.canUndo).toBe(false)
    restored.dispose()
    restoredCanvas.dispose()
  })

  it('loading JSON is one undoable step', async () => {
    canvas.add(rect())
    await flush()
    const json = history.toJSON()
    canvas.add(rect(70))
    await flush()
    history.load(json)
    await settle()
    expect(canvas.getObjects()).toHaveLength(1)
    history.undo()
    await settle()
    expect(canvas.getObjects()).toHaveLength(2)
  })
})
