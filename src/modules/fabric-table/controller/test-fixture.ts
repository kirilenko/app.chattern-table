import { fabric } from 'fabric'
import { afterEach, beforeEach } from 'vitest'

import {
  cellRange,
  createTable,
  getCell,
  mergeCells,
  type TableData,
} from '@/modules/table-model'

import { Table } from '../table'
import { TableController } from '.'

/**
 * Shared setup of the controller tests: a canvas with two tables and helpers that fire pointer, key and
 * clipboard events. The `let` bindings are live: each test file calls `setupControllerFixture()` once.
 */

// 3×3 table, 100×40 cells, top-left at (0, 0); cells (0,1)-(1,2) merged.
export const model = (): TableData =>
  mergeCells(
    createTable(3, 3, { columnWidth: 100, rowHeight: 40 }),
    cellRange({ col: 1, row: 0 }, { col: 2, row: 1 }),
  )

/** Center of cell (row, col) in scene coordinates. */
export const cellPoint = (row: number, col: number) =>
  new fabric.Point(col * 100 + 50, row * 40 + 20)

export let canvas: fabric.Canvas
export let controller: TableController
export let table: Table
export let other: Table

export const down = (
  target: fabric.Object | undefined,
  point: fabric.Point,
  shiftKey = false,
) =>
  canvas.fire('mouse:down', {
    absolutePointer: point,
    e: new MouseEvent('mousedown', { shiftKey }),
    pointer: point,
    target,
  })

export const moveTo = (point: fabric.Point) =>
  canvas.fire('mouse:move', {
    absolutePointer: point,
    e: new MouseEvent('mousemove'),
    pointer: point,
    target: table,
  })

export const key = (name: string, shiftKey = false) =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey }))

export const doubleTap = (target: Table, point: fabric.Point) => {
  down(target, point)
  canvas.fire('mouse:up', {})
  down(target, point)
  canvas.fire('mouse:up', {})
}

export const setupControllerFixture = () => {
  beforeEach(() => {
    canvas = new fabric.Canvas(document.createElement('canvas'), {
      height: 600,
      width: 800,
    })
    table = new Table({ left: 0, model: model(), top: 0 })
    other = new Table({ left: 400, model: createTable(2, 2), top: 300 })
    canvas.add(table, other)
    controller = new TableController(canvas)
  })

  afterEach(() => {
    controller.dispose()
    canvas.dispose()
  })
}

/** The hidden textarea fabric types into while a cell is edited. */
export const textarea = () => {
  const element = document.querySelector('textarea')
  if (!element) throw new Error('no editor textarea')
  return element
}

/** Types like the browser does: change the textarea value, then fire `input`. */
export const type = (text: string) => {
  const element = textarea()
  element.value = element.value.slice(0, element.selectionStart) + text
  element.selectionStart = element.selectionEnd = element.value.length
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

export const editorKey = (name: string, init: KeyboardEventInit = {}) =>
  textarea().dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, key: name, ...init }),
  )

export const textOf = (row: number, col: number) =>
  getCell(table.model, { col, row }).text

/** A paste/copy/cut event with a plain object standing in for the clipboard (jsdom has none). */
export const clipboardEvent = (
  type: string,
  data: Record<string, string> = {},
) => {
  const store = { ...data }
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      files: [] as File[],
      getData: (format: string) => store[format] ?? '',
      setData: (format: string, value: string) => {
        store[format] = value
      },
    },
  })
  document.dispatchEvent(event)
  return { event, store }
}
