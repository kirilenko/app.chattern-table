import {
  type Cell,
  type CellAddress,
  cellArea,
  type CellObject,
  type CellRange,
  type HorizontalAlign,
  isCovered,
  type TableData,
  type VerticalAlign,
} from '@/modules/table-model'

import {
  CELL_PADDING,
  FIT_MAX_COLUMN_WIDTH,
  OBJECT_GAP,
  OBJECT_MAX_HEIGHT,
} from './constants'

export type Rect = { height: number; width: number; x: number; y: number }

export type ObjectSlot = Rect & { index: number; scale: number }

export type CellLayout = {
  address: CellAddress
  area: CellRange
  /** Cell rectangle in table coordinates (top-left of the table is 0,0). */
  box: Rect
  objects: ObjectSlot[]
  /** Text block; its width is the full content width, horizontal alignment is done by the text itself. */
  text: Rect | null
}

export type TableLayout = {
  cells: CellLayout[]
  /** Column boundaries: `colX[i]` is the left edge of column i, `colX[cols]` is the table width. */
  colX: number[]
  height: number
  /** Row boundaries, like `colX`. */
  rowY: number[]
  width: number
}

export type Measure = {
  /** Natural size of a cell object before fitting (its bounding box). */
  object: (object: CellObject) => { height: number; width: number }
  /** Height of the text wrapped at `width`. */
  text: (text: string, width: number, cell: Cell) => number
}

/**
 * Marks a cell object whose size the user set by dragging its corner. Such an object keeps that size
 * (up to the cell width); the automatic height limit is only for objects put in as they are.
 */
export const USER_SIZED_KEY = 'cellSized'

export const isUserSized = (object: CellObject): boolean =>
  object[USER_SIZED_KEY] === true

type Content = {
  height: number
  lines: { height: number; slots: ObjectSlot[]; width: number }[]
  textHeight: number
}

const cumulative = (sizes: number[]): number[] =>
  sizes.reduce<number[]>(
    (acc, size) => [...acc, acc[acc.length - 1]! + size],
    [0],
  )

const alignOffset = (
  free: number,
  align: HorizontalAlign | VerticalAlign,
): number => {
  if (align === 'center' || align === 'middle') return free / 2
  if (align === 'right' || align === 'bottom') return free
  return 0
}

/** Objects go in a row and wrap; each is scaled down to fit the content width and the max height. */
const measureContent = (
  cell: Cell,
  contentWidth: number,
  measure: Measure,
): Content => {
  const lines: Content['lines'] = []
  let line: Content['lines'][number] = { height: 0, slots: [], width: 0 }

  cell.objects.forEach((object, index) => {
    const natural = measure.object(object)
    if (natural.width <= 0 || natural.height <= 0) return
    const scale = Math.min(
      1,
      contentWidth / natural.width,
      isUserSized(object) ? Infinity : OBJECT_MAX_HEIGHT / natural.height,
    )
    const width = natural.width * scale
    const height = natural.height * scale
    const gap = line.slots.length ? OBJECT_GAP : 0
    if (line.slots.length && line.width + gap + width > contentWidth) {
      lines.push(line)
      line = { height: 0, slots: [], width: 0 }
    }
    const x = line.width + (line.slots.length ? OBJECT_GAP : 0)
    line.slots.push({ height, index, scale, width, x, y: 0 })
    line.width = x + width
    line.height = Math.max(line.height, height)
  })
  if (line.slots.length) lines.push(line)

  const objectsHeight =
    lines.reduce((sum, item) => sum + item.height, 0) +
    Math.max(0, lines.length - 1) * OBJECT_GAP
  const textHeight = cell.text ? measure.text(cell.text, contentWidth, cell) : 0
  const gap = lines.length && textHeight ? OBJECT_GAP : 0
  return { height: objectsHeight + gap + textHeight, lines, textHeight }
}

/**
 * Column widths come from the model; row heights grow to fit the content. A merge spanning several
 * rows that needs more room adds it to its last row. Content is aligned inside the cell box.
 */
export const computeLayout = (
  data: TableData,
  measure: Measure,
): TableLayout => {
  const colX = cumulative(data.columns.map((column) => column.width))
  const visible: { address: CellAddress; area: CellRange; cell: Cell }[] = []
  data.cells.forEach((cells, row) =>
    cells.forEach((cell, col) => {
      const address = { col, row }
      if (!isCovered(data, address))
        visible.push({ address, area: cellArea(data, address), cell })
    }),
  )

  const contents = visible.map(({ area, cell }) => {
    const width = colX[area.end.col + 1]! - colX[area.start.col]!
    return measureContent(cell, Math.max(0, width - 2 * CELL_PADDING), measure)
  })

  const heights = data.rows.map((row) => row.minHeight)
  // Single-row cells first, then merges from the shortest span, so a merge only adds what is missing.
  const order = visible
    .map((item, i) => ({ i, span: item.area.end.row - item.area.start.row }))
    .sort((a, b) => a.span - b.span)
  for (const { i } of order) {
    const { area } = visible[i]!
    const needed = contents[i]!.height + 2 * CELL_PADDING
    let current = 0
    for (let row = area.start.row; row <= area.end.row; row++)
      current += heights[row]!
    if (needed > current) heights[area.end.row]! += needed - current
  }
  const rowY = cumulative(heights)

  const cells = visible.map(({ address, area, cell }, i): CellLayout => {
    const content = contents[i]!
    const box: Rect = {
      height: rowY[area.end.row + 1]! - rowY[area.start.row]!,
      width: colX[area.end.col + 1]! - colX[area.start.col]!,
      x: colX[area.start.col]!,
      y: rowY[area.start.row]!,
    }
    const contentWidth = Math.max(0, box.width - 2 * CELL_PADDING)
    const innerHeight = box.height - 2 * CELL_PADDING
    let y =
      box.y +
      CELL_PADDING +
      alignOffset(innerHeight - content.height, cell.valign)

    const objects: ObjectSlot[] = []
    for (const line of content.lines) {
      const lineX =
        box.x +
        CELL_PADDING +
        alignOffset(contentWidth - line.width, cell.align)
      for (const slot of line.slots) {
        objects.push({
          ...slot,
          x: lineX + slot.x,
          // Smaller objects sit on the middle line of their row.
          y: y + (line.height - slot.height) / 2,
        })
      }
      // After the last line this leaves exactly one gap between the objects and the text.
      y += line.height + OBJECT_GAP
    }
    const text: Rect | null = content.textHeight
      ? {
          height: content.textHeight,
          width: contentWidth,
          x: box.x + CELL_PADDING,
          y,
        }
      : null

    return { address, area, box, objects, text }
  })

  return {
    cells,
    colX,
    height: rowY[rowY.length - 1]!,
    rowY,
    width: colX[colX.length - 1]!,
  }
}

/** Column index at table-local x, or -1 outside. */
export const columnAt = (layout: TableLayout, x: number): number =>
  indexAt(layout.colX, x)

/** Row index at table-local y, or -1 outside. */
export const rowAt = (layout: TableLayout, y: number): number =>
  indexAt(layout.rowY, y)

const indexAt = (edges: number[], value: number): number => {
  if (value < edges[0]! || value > edges[edges.length - 1]!) return -1
  for (let i = 0; i < edges.length - 1; i++) {
    if (value < edges[i + 1]!) return i
  }
  return edges.length - 2
}

export const findCellLayout = (
  layout: TableLayout,
  address: CellAddress,
): CellLayout | undefined =>
  layout.cells.find(
    (cell) =>
      cell.address.row === address.row && cell.address.col === address.col,
  )

/**
 * Width that fits the widest cell of a column (double click on its border): the longest text line
 * without wrapping, or the cell's objects in one row at their in-cell size, whichever is wider.
 * Merges spanning several columns are skipped (like Excel). `null` for an empty column.
 */
export const fitColumnWidth = (
  data: TableData,
  col: number,
  measure: Measure,
  textWidth: (text: string, cell: Cell) => number,
): number | null => {
  let needed = 0
  data.cells.forEach((cells, row) => {
    const address = { col, row }
    const cell = cells[col]
    if (!cell || isCovered(data, address)) return
    const area = cellArea(data, address)
    if (area.start.col !== area.end.col) return

    const objectWidths = cell.objects
      .map((object) => {
        const size = measure.object(object)
        if (size.width <= 0 || size.height <= 0) return 0
        return isUserSized(object)
          ? size.width
          : size.width * Math.min(1, OBJECT_MAX_HEIGHT / size.height)
      })
      .filter((width) => width > 0)
    const objects =
      objectWidths.reduce((sum, width) => sum + width, 0) +
      Math.max(0, objectWidths.length - 1) * OBJECT_GAP
    const text = cell.text ? textWidth(cell.text, cell) : 0
    if (objects || text)
      needed = Math.max(needed, Math.max(objects, text) + 2 * CELL_PADDING)
  })
  // A pixel of slack, so the measured text does not wrap on rounding.
  return needed ? Math.min(FIT_MAX_COLUMN_WIDTH, Math.ceil(needed) + 1) : null
}
