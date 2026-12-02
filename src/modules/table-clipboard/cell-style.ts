import type { GridCell, HorizontalAlign } from '@/modules/table-model'

export type Declarations = Map<string, string>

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

export const parseDeclarations = (css: string): Declarations => {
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
export const parseClassStyles = (doc: Document): Map<string, Declarations> => {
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

/** Text colors that mean "default text color". */
const DEFAULT_TEXT_COLORS = new Set([
  '#000',
  '#000000',
  'auto',
  'black',
  'inherit',
  'initial',
  'rgb(0, 0, 0)',
  'rgb(0,0,0)',
  'windowtext',
])

const isBoldWeight = (value: string | undefined): boolean => {
  if (!value) return false
  const weight = value.toLowerCase()
  return weight === 'bold' || weight === 'bolder' || Number(weight) >= 600
}

const toTextColor = (value: string | undefined): string | undefined => {
  const color = value?.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|^[a-z]+$/i)?.[0]
  if (!color) return undefined
  const normalized = color.toLowerCase()
  return DEFAULT_TEXT_COLORS.has(normalized) ? undefined : normalized
}

/** True when every piece of text in the cell sits inside one of the given tags (e.g. `<b>` for bold). */
const allTextInside = (cell: HTMLTableCellElement, tags: string[]): boolean => {
  const walker = cell.ownerDocument.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
  let found = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim()) continue
    found = true
    if (!node.parentElement?.closest(tags.join(','))) return false
  }
  return found
}

/** Font of a cell: from its style (Sheets inline, Excel classes) or from tags wrapping all its text. */
const cellFont = (
  cell: HTMLTableCellElement,
  declarations: Declarations,
): Pick<GridCell, 'bold' | 'color' | 'fontSize' | 'italic' | 'underline'> => {
  const font: Pick<
    GridCell,
    'bold' | 'color' | 'fontSize' | 'italic' | 'underline'
  > = {}
  const decoration = `${declarations.get('text-decoration') ?? ''} ${declarations.get('text-decoration-line') ?? ''}`
  if (
    isBoldWeight(declarations.get('font-weight')) ||
    allTextInside(cell, ['b', 'strong'])
  )
    font.bold = true
  if (
    /italic|oblique/i.test(declarations.get('font-style') ?? '') ||
    allTextInside(cell, ['i', 'em'])
  )
    font.italic = true
  if (/underline/i.test(decoration) || allTextInside(cell, ['u']))
    font.underline = true
  const color = toTextColor(declarations.get('color'))
  if (color) font.color = color
  // Only px sizes (our own copies). Excel and Sheets write pt, usually their small 10–11pt default,
  // which would make every pasted table tiny.
  const size = declarations.get('font-size')?.match(/^([\d.]+)px$/)
  if (size) font.fontSize = Number(size[1])
  return font
}

/**
 * Style of a clipboard cell (alignment, fill, font) from its inline style, the Excel classes and the
 * tags around its text. Only what differs from a default table cell is returned.
 */
export const cellStyle = (
  cell: HTMLTableCellElement,
  classes: Map<string, Declarations>,
): Omit<GridCell, 'text'> => {
  const declarations = cellDeclarations(cell, classes)
  const style: Omit<GridCell, 'text'> = cellFont(cell, declarations)
  const align = toAlign(declarations.get('text-align'))
  const valign = toValign(declarations.get('vertical-align'))
  const fill = toFill(declarations)
  if (align) style.align = align
  if (valign) style.valign = valign
  if (fill) style.fill = fill
  return style
}
