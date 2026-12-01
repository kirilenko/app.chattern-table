import type { CellGrid } from '@/modules/table-model'

/**
 * Tab-separated text as Excel and Google Sheets put it on the clipboard. A value with a tab,
 * a line break or a quote is wrapped in quotes, quotes inside are doubled. No merges in this format.
 */
export const parseTsv = (text: string): CellGrid => {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let i = 0

  const endValue = () => {
    row.push(value)
    value = ''
  }
  const endRow = () => {
    endValue()
    rows.push(row)
    row = []
  }

  const source = text.replace(/\r\n?/g, '\n')
  while (i < source.length) {
    const char = source[i]!
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        value += '"'
        i += 2
        continue
      }
      if (char === '"') quoted = false
      else value += char
    } else if (char === '"' && value === '') {
      quoted = true
    } else if (char === '\t') {
      endValue()
    } else if (char === '\n') {
      endRow()
    } else {
      value += char
    }
    i++
  }
  // The clipboard text usually ends with a line break; that is not an extra empty row.
  if (value !== '' || row.length) endRow()

  return {
    cells: rows.map((cells) => cells.map((text) => ({ text }))),
    merges: [],
  }
}
