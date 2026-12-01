export const CELL_PADDING = 8
export const OBJECT_GAP = 6
/** One object in a cell is never taller than this, so a big picture does not blow up the row. */
export const OBJECT_MAX_HEIGHT = 160

export const FONT_FAMILY = 'Roboto, Helvetica, Arial, sans-serif'
export const FONT_SIZE = 16
export const LINE_HEIGHT = 1.25
export const TEXT_COLOR = '#111827'

export const TABLE_BACKGROUND = '#ffffff'
export const GRID_COLOR = '#9ca3af'
export const GRID_WIDTH = 1

export const SELECTION_FILL = 'rgba(37, 99, 235, 0.12)'
export const CURSOR_COLOR = '#2563eb'
export const CURSOR_WIDTH = 2

/** "+" handles on the table edges in table mode; sizes are screen pixels (independent of zoom). */
export const INSERT_HANDLE_OFFSET = 14
export const INSERT_HANDLE_RADIUS = 4
export const INSERT_HANDLE_HOVER_RADIUS = 9
export const INSERT_HANDLE_COLOR = '#93c5fd'
export const INSERT_HANDLE_HOVER_COLOR = '#2563eb'

/** Cell highlighted as a drop target while an object is dragged over it. */
export const DROP_FILL = 'rgba(37, 99, 235, 0.18)'
export const DROP_COLOR = '#2563eb'

/** Auto-fit (double click on a column border) never makes a column wider than this. */
export const FIT_MAX_COLUMN_WIDTH = 480

/** Row/column selector strips along the top and left edges in table mode; screen pixels. */
export const LINE_HANDLE_OFFSET = 3
export const LINE_HANDLE_THICKNESS = 7
/** Gap from the cell borders, so the strips never cover the "+" handles there. */
export const LINE_HANDLE_INSET = 10
export const LINE_HANDLE_COLOR = '#e5e7eb'
export const LINE_HANDLE_HOVER_COLOR = '#93c5fd'
