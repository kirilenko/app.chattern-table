export {
  colCount,
  createCell,
  createTable,
  type CreateTableOptions,
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_ROW_HEIGHT,
  DEFAULT_STYLE,
  MIN_COLUMN_WIDTH,
  MIN_ROW_HEIGHT,
  pickStyle,
  rowCount,
} from './create'
export { move, tabStep } from './navigation'
export {
  addObject,
  clearContent,
  removeObject,
  replaceObject,
  setColumnWidth,
  setRowMinHeight,
  setStyle,
  setText,
} from './ops/content'
export {
  canDeleteLines,
  deleteColumns,
  deleteLines,
  deleteRows,
} from './ops/delete'
export { insertColumns, insertLines, insertRows } from './ops/insert'
export {
  canMerge,
  canUnmerge,
  mergeCells,
  unmergeCell,
  unmergeRange,
} from './ops/merge'
export {
  type CellGrid,
  type GridCell,
  gridSize,
  pasteGrid,
  tableFromGrid,
} from './ops/paste'
export {
  addressEquals,
  cellArea,
  cellRange,
  clampAddress,
  columnRange,
  expandRange,
  findMerge,
  forEachAddress,
  fullRange,
  getCell,
  isCovered,
  isInsideTable,
  isSingleCell,
  masterOf,
  rangeContains,
  rangeEquals,
  rangesIntersect,
  rangeSize,
  rowRange,
  visibleCellsIn,
} from './range'
export type {
  Axis,
  Cell,
  CellAddress,
  CellObject,
  CellRange,
  CellStyle,
  Column,
  Direction,
  HorizontalAlign,
  Row,
  TableData,
  VerticalAlign,
} from './types'
