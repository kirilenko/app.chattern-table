export type HorizontalAlign = 'center' | 'left' | 'right'

export type VerticalAlign = 'bottom' | 'middle' | 'top'

/** Serialized board object (fabric `toObject()` output). Opaque to the model. */
export type CellObject = Record<string, unknown> & { type: string }

/**
 * Look of a whole cell. Font fields are optional: a missing one means the default, so boards saved
 * before they existed load as they were. Formatting single characters is out of scope.
 */
export type CellStyle = {
  align: HorizontalAlign
  bold?: boolean
  /** Text color; missing or `null` is the default text color. */
  color?: string | null
  fill: string | null
  /** Font size in px; missing is the default size. */
  fontSize?: number
  italic?: boolean
  underline?: boolean
  valign: VerticalAlign
}

/** A cell holds text and any number of board objects (pictures, shapes, drawings, even another table). */
export type Cell = CellStyle & {
  objects: CellObject[]
  text: string
}

export type Column = { width: number }

/** Rows grow with content; `minHeight` is the lower bound (default or set by the user). */
export type Row = { minHeight: number }

export type CellAddress = { col: number; row: number }

/** Inclusive rectangle; `start` is top-left, `end` is bottom-right. */
export type CellRange = { end: CellAddress; start: CellAddress }

export type TableData = {
  /** `cells[row][col]`. Cells covered by a merge (except its top-left) keep data but it is not shown. */
  cells: Cell[][]
  columns: Column[]
  /** Merged areas; each is at least 2 cells, they never overlap. */
  merges: CellRange[]
  rows: Row[]
}

export type Direction = 'down' | 'left' | 'right' | 'up'

export type Axis = 'col' | 'row'
