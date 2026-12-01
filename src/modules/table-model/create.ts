import type { Cell, CellStyle, TableData } from './types'

export const DEFAULT_COLUMN_WIDTH = 120
export const DEFAULT_ROW_HEIGHT = 40
export const MIN_COLUMN_WIDTH = 32
export const MIN_ROW_HEIGHT = 24

export const DEFAULT_STYLE: CellStyle = {
  align: 'left',
  fill: null,
  valign: 'top',
}

/** The style part of a cell (alignment, fill, font), without content. */
export const pickStyle = ({
  align,
  bold,
  color,
  fill,
  fontSize,
  italic,
  underline,
  valign,
}: CellStyle): CellStyle => {
  const style: CellStyle = { align, fill, valign }
  if (bold !== undefined) style.bold = bold
  if (color !== undefined) style.color = color
  if (fontSize !== undefined) style.fontSize = fontSize
  if (italic !== undefined) style.italic = italic
  if (underline !== undefined) style.underline = underline
  return style
}

export const createCell = (patch: Partial<Cell> = {}): Cell => ({
  ...DEFAULT_STYLE,
  objects: [],
  text: '',
  ...patch,
})

/** Empty cell that keeps the style of `source` — new rows/columns inherit the look of their neighbours. */
export const createCellLike = (source: Cell | undefined): Cell =>
  source ? createCell(pickStyle(source)) : createCell()

export type CreateTableOptions = {
  columnWidth?: number
  rowHeight?: number
}

export const createTable = (
  rows: number,
  cols: number,
  options: CreateTableOptions = {},
): TableData => {
  if (rows < 1 || cols < 1)
    throw new RangeError(`Table must be at least 1×1, got ${rows}×${cols}`)
  return {
    cells: Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => createCell()),
    ),
    columns: Array.from({ length: cols }, () => ({
      width: options.columnWidth ?? DEFAULT_COLUMN_WIDTH,
    })),
    merges: [],
    rows: Array.from({ length: rows }, () => ({
      minHeight: options.rowHeight ?? DEFAULT_ROW_HEIGHT,
    })),
  }
}

export const rowCount = (data: TableData): number => data.rows.length

export const colCount = (data: TableData): number => data.columns.length
