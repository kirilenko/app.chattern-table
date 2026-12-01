import type { fabric } from 'fabric'

import { centerInViewport } from '@/lib/viewport'
import type { TableData } from '@/modules/table-model'

import { Table } from './table'

/** Adds a table in the middle of the visible area and selects it. */
export const addTable = (canvas: fabric.Canvas, model: TableData): Table => {
  const table = new Table({ model })
  centerInViewport(canvas, table)
  canvas.add(table)
  canvas.setActiveObject(table)
  canvas.requestRenderAll()
  return table
}
