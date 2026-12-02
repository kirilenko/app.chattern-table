import { fabric } from 'fabric'

import type { Cell, CellObject, TableData } from '@/modules/table-model'

import { FONT_FAMILY, FONT_SIZE, LINE_HEIGHT, TEXT_COLOR } from './constants'

/** Text look of a cell; the in-place editor uses the same options, so text does not jump. */
export const cellTextboxOptions = (cell: Cell): fabric.ITextboxOptions => ({
  fill: cell.color ?? TEXT_COLOR,
  fontFamily: FONT_FAMILY,
  fontSize: cell.fontSize ?? FONT_SIZE,
  fontStyle: cell.italic ? 'italic' : 'normal',
  fontWeight: cell.bold ? 'bold' : 'normal',
  lineHeight: LINE_HEIGHT,
  originX: 'left',
  originY: 'top',
  textAlign: cell.align,
  underline: !!cell.underline,
})

/**
 * Wraps the text to `width` by words; when a single word is longer than the cell (a long word in a big
 * font) the text is broken by letters instead of sticking out into the next cell.
 */
export const wrapToWidth = (textbox: fabric.Textbox, width: number) => {
  textbox.set({ splitByGrapheme: false, width })
  textbox.initDimensions()
  if ((textbox.dynamicMinWidth ?? 0) > width) {
    textbox.set({ splitByGrapheme: true, width })
    textbox.initDimensions()
  }
}

/** Bounding size of a serialized object, taking its scale, stroke and rotation into account. */
export const serializedSize = (
  object: CellObject,
): { height: number; width: number } => {
  const stroke = Number(object.strokeWidth ?? 0)
  const width =
    (Number(object.width ?? 0) + stroke) * Math.abs(Number(object.scaleX ?? 1))
  const height =
    (Number(object.height ?? 0) + stroke) * Math.abs(Number(object.scaleY ?? 1))
  const angle = fabric.util.degreesToRadians(Number(object.angle ?? 0))
  const cos = Math.abs(Math.cos(angle))
  const sin = Math.abs(Math.sin(angle))
  return {
    height: width * sin + height * cos,
    width: width * cos + height * sin,
  }
}

export const allCellObjects = (data: TableData): CellObject[] =>
  data.cells.flatMap((cells) => cells.flatMap((cell) => cell.objects))
