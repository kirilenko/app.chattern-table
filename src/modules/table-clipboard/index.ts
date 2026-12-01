import { type CellGrid, gridSize } from '@/modules/table-model'

import { parseHtmlTable } from './parse-html'
import { parseTsv } from './parse-tsv'

export { parseHtmlTable } from './parse-html'
export { parseTsv } from './parse-tsv'
export { serializeRange } from './serialize'

export type ClipboardTable = {
  grid: CellGrid
  /** Came as a real table (HTML `<table>` or several TSV cells), not a single piece of text. */
  isTable: boolean
}

/** Clipboard content as table data: HTML first (structure, merges, styles), then TSV, else nothing. */
export const readClipboardTable = ({
  html,
  text,
}: {
  html?: string
  text?: string
}): ClipboardTable | null => {
  const fromHtml = html ? parseHtmlTable(html) : null
  if (fromHtml) return { grid: fromHtml, isTable: true }
  if (!text) return null
  const grid = parseTsv(text)
  const { cols, rows } = gridSize(grid)
  if (!rows || !cols) return null
  return { grid, isTable: rows > 1 || cols > 1 }
}
