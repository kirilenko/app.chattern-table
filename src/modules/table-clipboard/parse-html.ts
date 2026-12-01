import {
  type CellGrid,
  type CellRange,
  cellRange,
  type GridCell,
  type HorizontalAlign,
} from '@/modules/table-model'

type Declarations = Map<string, string>

const BLOCK_TAGS = new Set([
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'P',
])

/** Backgrounds that mean "no fill" on a white table. */
const NO_FILL = new Set([
  '#fff',
  '#ffffff',
  'inherit',
  'initial',
  'none',
  'rgb(255, 255, 255)',
  'rgb(255,255,255)',
  'transparent',
  'white',
  'windowtext',
])

const parseDeclarations = (css: string): Declarations => {
  const result: Declarations = new Map()
  for (const part of css.split(';')) {
    const colon = part.indexOf(':')
    if (colon < 0) continue
    const name = part.slice(0, colon).trim().toLowerCase()
    const value = part
      .slice(colon + 1)
      .replace(/!important/i, '')
      .trim()
    if (name && value) result.set(name, value)
  }
  return result
}

/** Excel puts cell styles into classes (`.xl65 { … }`) in a `<style>` block; Sheets uses inline styles. */
const parseClassStyles = (doc: Document): Map<string, Declarations> => {
  const result = new Map<string, Declarations>()
  for (const style of Array.from(doc.querySelectorAll('style'))) {
    for (const [, name, body] of (style.textContent ?? '').matchAll(
      /\.([\w-]+)\s*\{([^}]*)\}/g,
    )) {
      result.set(name!, parseDeclarations(body!))
    }
  }
  return result
}

const cellDeclarations = (
  cell: HTMLTableCellElement,
  classes: Map<string, Declarations>,
): Declarations => {
  const result: Declarations = new Map()
  const align = cell.getAttribute('align')
  const valign = cell.getAttribute('valign')
  const bgcolor = cell.getAttribute('bgcolor')
  if (align) result.set('text-align', align)
  if (valign) result.set('vertical-align', valign)
  if (bgcolor) result.set('background-color', bgcolor)
  for (const name of Array.from(cell.classList)) {
    classes.get(name)?.forEach((value, key) => result.set(key, value))
  }
  parseDeclarations(cell.getAttribute('style') ?? '').forEach((value, key) =>
    result.set(key, value),
  )
  return result
}

const toAlign = (value: string | undefined): HorizontalAlign | undefined => {
  switch (value?.toLowerCase()) {
    case 'center':
      return 'center'
    case 'end':
    case 'right':
      return 'right'
    case 'justify':
    case 'left':
    case 'start':
      return 'left'
    default:
      return undefined
  }
}

/**
 * Only top and middle are taken: bottom is the default of Excel and Sheets for every cell, while our
 * default is top; importing it would glue every pasted text to the bottom without the user asking.
 */
const toValign = (value: string | undefined): GridCell['valign'] => {
  switch (value?.toLowerCase()) {
    case 'center':
    case 'middle':
      return 'middle'
    case 'top':
      return 'top'
    default:
      return undefined
  }
}

const toFill = (declarations: Declarations): string | undefined => {
  const raw =
    declarations.get('background-color') ?? declarations.get('background')
  const color = raw?.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|^[a-z]+$/i)?.[0]
  if (!color) return undefined
  const normalized = color.toLowerCase()
  return NO_FILL.has(normalized) ? undefined : normalized
}

/** Visible text of a cell: whitespace collapsed like the browser does, `<br>` and blocks become line breaks. */
const cellText = (cell: HTMLTableCellElement): string => {
  let text = ''
  const newline = () => {
    if (text && !text.endsWith('\n')) text += '\n'
  }
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += (child.nodeValue ?? '').replace(/\s+/g, ' ')
      } else if (child instanceof Element) {
        if (child.tagName === 'BR') {
          text += '\n'
        } else if (child.tagName === 'STYLE' || child.tagName === 'SCRIPT') {
          continue
        } else if (BLOCK_TAGS.has(child.tagName)) {
          newline()
          walk(child)
          newline()
        } else {
          walk(child)
        }
      }
    }
  }
  walk(cell)
  return text
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
}

const PT_TO_PX = 96 / 72

const columnWidths = (
  table: HTMLTableElement,
): (number | null)[] | undefined => {
  const widths: (number | null)[] = []
  for (const col of Array.from(table.querySelectorAll('col'))) {
    const span = Math.max(1, Number(col.getAttribute('span')) || 1)
    const attribute = Number(col.getAttribute('width'))
    const style = parseDeclarations(col.getAttribute('style') ?? '').get(
      'width',
    )
    const styleMatch = style?.match(/^([\d.]+)(px|pt)?$/)
    const fromStyle = styleMatch
      ? Number(styleMatch[1]) * (styleMatch[2] === 'pt' ? PT_TO_PX : 1)
      : NaN
    const width = attribute > 0 ? attribute : fromStyle > 0 ? fromStyle : null
    for (let i = 0; i < span; i++) widths.push(width)
  }
  return widths.length ? widths : undefined
}

/**
 * The first `<table>` of clipboard HTML (Excel, Google Sheets, web pages) as a grid with merges,
 * alignment, fill and column widths. Parsed with DOMParser: nothing runs, nothing is inserted into the page.
 * Cells are placed with the HTML table algorithm, so `rowspan`/`colspan` shift the following cells.
 */
export const parseHtmlTable = (html: string): CellGrid | null => {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const table = doc.querySelector('table')
  if (!table || !table.rows.length) return null

  const classes = parseClassStyles(doc)
  const cells: (GridCell | undefined)[][] = []
  const merges: CellRange[] = []
  let width = 0

  Array.from(table.rows).forEach((tr, row) => {
    cells[row] ??= []
    let col = 0
    for (const td of Array.from(tr.cells)) {
      while (cells[row][col]) col++
      const colSpan = Math.max(1, td.colSpan || 1)
      // rowspan="0" means "to the end of the section"; treated as a single row.
      const rowSpan = Math.max(1, td.rowSpan || 1)
      for (let r = row; r < row + rowSpan; r++) {
        cells[r] ??= []
        for (let c = col; c < col + colSpan; c++) cells[r]![c] = { text: '' }
      }
      const declarations = cellDeclarations(td, classes)
      const cell: GridCell = { text: cellText(td) }
      const align = toAlign(declarations.get('text-align'))
      const valign = toValign(declarations.get('vertical-align'))
      const fill = toFill(declarations)
      if (align) cell.align = align
      if (valign) cell.valign = valign
      if (fill) cell.fill = fill
      cells[row][col] = cell
      if (colSpan > 1 || rowSpan > 1) {
        merges.push(
          cellRange(
            { col, row },
            { col: col + colSpan - 1, row: row + rowSpan - 1 },
          ),
        )
      }
      col += colSpan
      width = Math.max(width, col)
    }
  })

  return {
    cells: cells.map((row = []) =>
      Array.from({ length: width }, (_, col) => row[col] ?? { text: '' }),
    ),
    columnWidths: columnWidths(table),
    merges,
  }
}
