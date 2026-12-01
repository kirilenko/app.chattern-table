import {
  type CellRange,
  getCell,
  isCovered,
  rangeContains,
  type TableData,
} from '@/modules/table-model'

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** TSV value: quoted when it holds a tab, a line break or a quote (what Excel expects back). */
const tsvValue = (text: string): string =>
  /[\t\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text

/**
 * A range of the table for the clipboard: `text/html` keeps merges, alignment, fill and widths
 * (Excel, Sheets and our own paste read it), `text/plain` is TSV for everything else.
 */
export const serializeRange = (
  data: TableData,
  range: CellRange,
): { html: string; text: string } => {
  const lines: string[] = []
  const rows: string[] = []

  for (let row = range.start.row; row <= range.end.row; row++) {
    const values: string[] = []
    const tds: string[] = []
    for (let col = range.start.col; col <= range.end.col; col++) {
      const address = { col, row }
      const covered = isCovered(data, address)
      values.push(covered ? '' : tsvValue(getCell(data, address).text))
      if (covered) continue

      const cell = getCell(data, address)
      const merge = data.merges.find(
        (item) =>
          item.start.row === row &&
          item.start.col === col &&
          rangeContains(range, item.end),
      )
      const attributes: string[] = []
      if (merge) {
        const colSpan = merge.end.col - merge.start.col + 1
        const rowSpan = merge.end.row - merge.start.row + 1
        if (colSpan > 1) attributes.push(`colspan="${colSpan}"`)
        if (rowSpan > 1) attributes.push(`rowspan="${rowSpan}"`)
      }
      const style = [
        `text-align:${cell.align}`,
        `vertical-align:${cell.valign}`,
        ...(cell.fill ? [`background-color:${cell.fill}`] : []),
        ...(cell.bold ? ['font-weight:bold'] : []),
        ...(cell.italic ? ['font-style:italic'] : []),
        ...(cell.underline ? ['text-decoration:underline'] : []),
        ...(cell.color ? [`color:${cell.color}`] : []),
        ...(cell.fontSize ? [`font-size:${cell.fontSize}px`] : []),
      ].join(';')
      attributes.push(`style="${style}"`)
      const content = cell.text.split('\n').map(escapeHtml).join('<br>')
      tds.push(`<td ${attributes.join(' ')}>${content}</td>`)
    }
    lines.push(values.join('\t'))
    rows.push(`<tr>${tds.join('')}</tr>`)
  }

  const cols = data.columns
    .slice(range.start.col, range.end.col + 1)
    .map((column) => `<col width="${column.width}">`)
    .join('')
  return {
    html: `<table><colgroup>${cols}</colgroup><tbody>${rows.join('')}</tbody></table>`,
    text: lines.join('\n'),
  }
}
