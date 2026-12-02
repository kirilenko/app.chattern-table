import type { fabric } from 'fabric'

export type HistoryState = { canRedo: boolean; canUndo: boolean }

export type BoardHistoryOptions = {
  /** Steps kept for undo; older ones are dropped. */
  limit?: number
  /** When set, every step is saved to localStorage and the board is restored from it on start. */
  storageKey?: string
}

type Listener = (state: HistoryState) => void

/**
 * Undo/redo by board snapshots (`canvas.toJSON()`), saved to localStorage.
 *
 * Every `object:added/removed/modified` schedules one snapshot in a microtask, so the events of one user
 * action (e.g. "object removed from the board + table changed" when an object is dropped into a cell)
 * become one undo step. Objects with `excludeFromExport` (temporary helpers like the cell editor) are
 * ignored. Good enough for a demo; a production board would keep model commands, which are also the
 * messages to sync between teacher and student.
 */
export class BoardHistory {
  private readonly canvas: fabric.Canvas
  private readonly limit: number
  private readonly storageKey: string | undefined
  private undoStack: string[] = []
  private redoStack: string[] = []
  private current = ''
  private restoring = false
  private scheduled = false
  private disposed = false
  private listeners = new Set<Listener>()
  private snapshotState: HistoryState = { canRedo: false, canUndo: false }

  constructor(
    canvas: fabric.Canvas,
    { limit = 100, storageKey }: BoardHistoryOptions = {},
  ) {
    this.canvas = canvas
    this.limit = limit
    this.storageKey = storageKey
    canvas.on('object:added', this.onChange)
    canvas.on('object:removed', this.onChange)
    canvas.on('object:modified', this.onChange)
    this.current = this.snapshot()

    const saved = this.readStorage()
    // Deferred: React StrictMode creates and disposes the board right away in development; fabric's
    // loadFromJSON() clears the canvas before any callback, so it must not start on a disposed board.
    if (saved)
      queueMicrotask(() => {
        if (!this.disposed) this.load(saved, { resetHistory: true })
      })
  }

  dispose() {
    this.disposed = true
    this.canvas.off('object:added', this.onChange)
    this.canvas.off('object:removed', this.onChange)
    this.canvas.off('object:modified', this.onChange)
    this.listeners.clear()
  }

  get state(): HistoryState {
    return this.snapshotState
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  undo() {
    const previous = this.undoStack.pop()
    if (previous === undefined || this.restoring) return
    this.redoStack.push(this.current)
    this.restore(previous)
  }

  redo() {
    const next = this.redoStack.pop()
    if (next === undefined || this.restoring) return
    this.undoStack.push(this.current)
    this.restore(next)
  }

  /** The board as JSON (`canvas.toJSON()`), the same format that `load()` accepts. */
  toJSON(): string {
    return this.snapshot()
  }

  /**
   * Replaces the board with saved JSON. Loading a file is one undo step;
   * `resetHistory` starts a clean history instead (restoring the autosave on start).
   */
  load(json: string, { resetHistory = false } = {}) {
    if (resetHistory) {
      this.undoStack = []
      this.redoStack = []
    } else {
      this.undoStack.push(this.current)
      this.redoStack = []
    }
    this.restore(json)
  }

  private snapshot(): string {
    return JSON.stringify(this.canvas.toJSON())
  }

  private onChange = (opt: fabric.IEvent) => {
    if (this.restoring || opt.target?.excludeFromExport) return
    if (this.scheduled) return
    this.scheduled = true
    queueMicrotask(() => {
      this.scheduled = false
      this.commit()
    })
  }

  private commit() {
    if (this.restoring) return
    const next = this.snapshot()
    if (next === this.current) return
    this.undoStack.push(this.current)
    if (this.undoStack.length > this.limit) this.undoStack.shift()
    this.redoStack = []
    this.current = next
    this.save()
    this.notify()
  }

  private restore(json: string) {
    this.restoring = true
    this.notify()
    this.canvas.discardActiveObject()
    this.canvas.loadFromJSON(json, () => {
      // The board may be gone by now (React StrictMode mounts it twice in development).
      if (this.disposed) return
      this.canvas.requestRenderAll()
      this.current = this.snapshot()
      this.restoring = false
      this.save()
      this.notify()
    })
  }

  private readStorage(): string | null {
    if (!this.storageKey) return null
    try {
      return localStorage.getItem(this.storageKey)
    } catch {
      return null
    }
  }

  private save() {
    if (!this.storageKey) return
    try {
      localStorage.setItem(this.storageKey, this.current)
    } catch {
      // Private mode or quota exceeded (big images): the board keeps working without autosave.
    }
  }

  private notify() {
    const canRedo = !this.restoring && this.redoStack.length > 0
    const canUndo = !this.restoring && this.undoStack.length > 0
    const previous = this.snapshotState
    // A new object only when something changed: subscribers (useSyncExternalStore) skip re-renders.
    if (previous.canRedo === canRedo && previous.canUndo === canUndo) return
    this.snapshotState = { canRedo, canUndo }
    const state = this.snapshotState
    this.listeners.forEach((listener) => listener(state))
  }
}
