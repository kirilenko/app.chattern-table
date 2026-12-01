import { describe, expect, it } from 'vitest'

import {
  cellRange,
  createTable,
  mergeCells,
  pasteGrid,
  setStyle,
  setText,
} from '@/modules/table-model'

import { readClipboardTable } from './index'
import { parseHtmlTable } from './parse-html'
import { parseTsv } from './parse-tsv'
import { serializeRange } from './serialize'

const texts = (grid: { cells: { text: string }[][] }) =>
  grid.cells.map((row) => row.map((cell) => cell.text))

/** Shape of what Excel puts on the clipboard: styles in classes, `<br>` for in-cell breaks, widths in <col>. */
const EXCEL = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style><!--
.xl65 {mso-style-parent:style0; text-align:center; background:#FFFF00; mso-pattern:black none;}
.xl66 {mso-style-parent:style0; vertical-align:middle; white-space:normal;}
td {vertical-align:bottom;}
--></style></head><body>
<table border=0 cellpadding=0 cellspacing=0 width=256 style='border-collapse:collapse;width:192pt'>
 <col width=64 span=2 style='width:48pt'>
 <col width=128 style='width:96pt'>
 <tr height=20>
  <td colspan=2 class=xl65 height=20 width=128>Заголовок</td>
  <td class=xl66>Line 1<br style='mso-data-placement:same-cell'>Line   2</td>
 </tr>
 <tr><td rowspan=2>A</td><td align=right>1</td><td>x</td></tr>
 <tr><td>2</td><td>y</td></tr>
</table></body></html>`

/** Shape of what Google Sheets puts on the clipboard: inline styles, colgroup, explicit spans. */
const SHEETS = `<meta charset="utf-8"><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}br {mso-data-placement:same-cell;}--></style><table cellspacing="0" cellpadding="0" dir="ltr" border="1" data-sheets-root="1"><colgroup><col width="100"/><col width="150"/></colgroup><tbody><tr style="height:21px;"><td style="overflow:hidden;padding:2px 3px 2px 3px;vertical-align:bottom;background-color:#d9ead3;text-align:center;" rowspan="1" colspan="2">Merged</td></tr><tr style="height:21px;"><td style="overflow:hidden;padding:2px 3px 2px 3px;vertical-align:bottom;background-color:#ffffff;">a</td><td style="overflow:hidden;padding:2px 3px 2px 3px;vertical-align:middle;text-align:right;">10</td></tr></tbody></table></google-sheets-html-origin>`

describe('parseHtmlTable', () => {
  it('reads an Excel table: merges, class styles, in-cell breaks, widths', () => {
    const grid = parseHtmlTable(EXCEL)!
    expect(texts(grid)).toEqual([
      ['Заголовок', '', 'Line 1\nLine 2'],
      ['A', '1', 'x'],
      ['', '2', 'y'],
    ])
    expect(grid.merges).toEqual([
      cellRange({ col: 0, row: 0 }, { col: 1, row: 0 }),
      cellRange({ col: 0, row: 1 }, { col: 0, row: 2 }),
    ])
    expect(grid.cells[0]![0]).toMatchObject({
      align: 'center',
      fill: '#ffff00',
    })
    expect(grid.cells[0]![2]).toMatchObject({ valign: 'middle' })
    expect(grid.cells[1]![1]).toMatchObject({ align: 'right' })
    expect(grid.columnWidths).toEqual([64, 64, 128])
  })

  it('reads a Google Sheets table: inline styles, colgroup widths', () => {
    const grid = parseHtmlTable(SHEETS)!
    expect(texts(grid)).toEqual([
      ['Merged', ''],
      ['a', '10'],
    ])
    expect(grid.merges).toEqual([
      cellRange({ col: 0, row: 0 }, { col: 1, row: 0 }),
    ])
    expect(grid.cells[0]![0]).toMatchObject({
      align: 'center',
      fill: '#d9ead3',
    })
    expect(grid.cells[1]![1]).toMatchObject({
      align: 'right',
      valign: 'middle',
    })
    expect(grid.columnWidths).toEqual([100, 150])
  })

  it('does not take the spreadsheet default bottom alignment or a white fill', () => {
    const grid = parseHtmlTable(SHEETS)!
    expect(grid.cells[1]![0]).not.toHaveProperty('valign')
    expect(grid.cells[1]![0]).not.toHaveProperty('fill')
  })

  it('reads the font: Excel classes, Sheets inline styles and tags around the text', () => {
    const excel = parseHtmlTable(
      '<style>.xl70 {font-weight:700; color:#C00000; font-style:italic;}</style><table><tr><td class=xl70>A</td><td style="color:black">B</td></tr></table>',
    )!
    expect(excel.cells[0]![0]).toMatchObject({
      bold: true,
      color: '#c00000',
      italic: true,
    })
    expect(excel.cells[0]![1]).not.toHaveProperty('color')

    const sheets = parseHtmlTable(
      '<table><tr><td style="font-weight:bold;text-decoration:underline;font-size:10pt">S</td><td><b>all</b> <strong>bold</strong></td><td><b>half</b> plain</td></tr></table>',
    )!
    expect(sheets.cells[0]![0]).toMatchObject({ bold: true, underline: true })
    expect(sheets.cells[0]![0]).not.toHaveProperty('fontSize')
    expect(sheets.cells[0]![1]).toMatchObject({ bold: true })
    expect(sheets.cells[0]![2]).not.toHaveProperty('bold')
  })

  it('places cells around row spans with the HTML table algorithm', () => {
    const grid = parseHtmlTable(
      '<table><tr><td rowspan="2">a</td><td>b</td><td rowspan="2" colspan="2">c</td></tr><tr><td>d</td></tr><tr><td>e</td><td>f</td><td>g</td><td>h</td></tr></table>',
    )!
    expect(texts(grid)).toEqual([
      ['a', 'b', 'c', ''],
      ['', 'd', '', ''],
      ['e', 'f', 'g', 'h'],
    ])
  })

  it('turns paragraphs into lines and ignores markup', () => {
    const grid = parseHtmlTable(
      '<table><tr><td><p>one</p><p><b>two</b> <i>three</i></p></td></tr></table>',
    )!
    expect(grid.cells[0]![0]!.text).toBe('one\ntwo three')
  })

  it('returns null when there is no table', () => {
    expect(parseHtmlTable('<p>just text</p>')).toBeNull()
  })

  it('never runs scripts from the clipboard', () => {
    const html =
      '<table><tr><td><img src=x onerror="window.__pwned = true">hi<script>window.__pwned = true</script></td></tr></table>'
    const grid = parseHtmlTable(html)!
    expect(grid.cells[0]![0]!.text).toBe('hi')
    expect((window as { __pwned?: boolean }).__pwned).toBeUndefined()
  })
})

describe('parseTsv', () => {
  it('splits tabs and lines, ignores the trailing line break', () => {
    expect(texts(parseTsv('a\tb\r\nc\td\r\n'))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })

  it('reads quoted values with line breaks, tabs and doubled quotes', () => {
    expect(texts(parseTsv('"line 1\nline 2"\t"say ""hi"""\tx\ty'))).toEqual([
      ['line 1\nline 2', 'say "hi"', 'x', 'y'],
    ])
  })

  it('keeps empty cells', () => {
    expect(texts(parseTsv('a\t\tc\n\tb\t'))).toEqual([
      ['a', '', 'c'],
      ['', 'b', ''],
    ])
  })
})

describe('readClipboardTable', () => {
  it('prefers HTML over plain text', () => {
    const result = readClipboardTable({ html: SHEETS, text: 'Merged\na\t10' })
    expect(result?.isTable).toBe(true)
    expect(result?.grid.merges).toHaveLength(1)
  })

  it('treats a single piece of text as a cell value, not as a table', () => {
    expect(readClipboardTable({ text: 'hello' })).toMatchObject({
      grid: { cells: [[{ text: 'hello' }]] },
      isTable: false,
    })
  })

  it('returns null for empty clipboard', () => {
    expect(readClipboardTable({})).toBeNull()
    expect(readClipboardTable({ text: '' })).toBeNull()
  })
})

describe('serializeRange', () => {
  let data = createTable(3, 3)
  data = setText(data, { col: 0, row: 0 }, 'Title')
  data = mergeCells(data, cellRange({ col: 0, row: 0 }, { col: 1, row: 0 }))
  data = setStyle(data, cellRange({ col: 0, row: 0 }), {
    align: 'center',
    fill: '#fef3c7',
  })
  data = setText(data, { col: 2, row: 1 }, 'a\tb "c"\nd <e>')

  it('writes TSV that Excel and our parser read back', () => {
    const { text } = serializeRange(
      data,
      cellRange({ col: 0, row: 0 }, { col: 2, row: 1 }),
    )
    expect(texts(parseTsv(text))).toEqual([
      ['Title', '', ''],
      ['', '', 'a\tb "c"\nd <e>'],
    ])
  })

  it('round-trips through HTML with merges, styles and widths', () => {
    const range = cellRange({ col: 0, row: 0 }, { col: 2, row: 2 })
    const grid = parseHtmlTable(serializeRange(data, range).html)!
    const pasted = pasteGrid(createTable(3, 3), { col: 0, row: 0 }, grid)
    expect(pasted.merges).toEqual(data.merges)
    expect(pasted.cells[0]![0]).toMatchObject({
      align: 'center',
      fill: '#fef3c7',
      text: 'Title',
    })
    // HTML collapses a tab inside a cell to a space, like browsers and Excel do; TSV keeps it.
    expect(pasted.cells[1]![2]!.text).toBe('a b "c"\nd <e>')
    expect(grid.columnWidths).toEqual([120, 120, 120])
  })

  it('round-trips the font, size included', () => {
    const styled = setStyle(data, cellRange({ col: 2, row: 2 }), {
      bold: true,
      color: '#1d4ed8',
      fontSize: 24,
      italic: true,
      underline: true,
    })
    const range = cellRange({ col: 2, row: 2 })
    const grid = parseHtmlTable(serializeRange(styled, range).html)!
    expect(grid.cells[0]![0]).toMatchObject({
      bold: true,
      color: '#1d4ed8',
      fontSize: 24,
      italic: true,
      underline: true,
    })
  })

  it('drops a merge that sticks out of the copied range', () => {
    const { html } = serializeRange(
      data,
      cellRange({ col: 0, row: 0 }, { col: 0, row: 0 }),
    )
    expect(parseHtmlTable(html)!.merges).toEqual([])
  })
})
