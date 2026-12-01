import type { fabric } from 'fabric'

import { centerInViewport } from '@/lib/viewport'
import { createTable } from '@/modules/table-model'

import { Table } from './table'

/** Creates an empty table in the middle of the visible area and selects it. */
export const addTable = (
  canvas: fabric.Canvas,
  rows: number,
  cols: number,
): Table => {
  const table = new Table({ model: createTable(rows, cols) })
  centerInViewport(canvas, table)
  canvas.add(table)
  canvas.setActiveObject(table)
  canvas.requestRenderAll()
  return table
}
