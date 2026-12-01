import { fabric } from 'fabric'

import { BOARD_IMAGE_SIZE, fitObject, imageFromFile } from '@/lib/image-file'
import { centerInViewport } from '@/lib/viewport'

export type BoardTool = 'pen' | 'select'

export type BoardShape = 'ellipse' | 'rect' | 'text'

const PEN_COLOR = '#1e3a8a'
const PEN_WIDTH = 3

export const applyTool = (canvas: fabric.Canvas, tool: BoardTool): void => {
  canvas.isDrawingMode = tool === 'pen'
  if (tool === 'pen') {
    const brush = new fabric.PencilBrush(canvas)
    brush.color = PEN_COLOR
    brush.width = PEN_WIDTH
    canvas.freeDrawingBrush = brush
    canvas.discardActiveObject()
  }
  canvas.requestRenderAll()
}

const createShape = (shape: BoardShape): fabric.Object => {
  switch (shape) {
    case 'ellipse':
      return new fabric.Ellipse({
        fill: '#fde68a',
        rx: 60,
        ry: 40,
        stroke: '#b45309',
        strokeWidth: 2,
      })
    case 'rect':
      return new fabric.Rect({
        fill: '#bfdbfe',
        height: 80,
        stroke: '#1d4ed8',
        strokeWidth: 2,
        width: 120,
      })
    case 'text':
      return new fabric.IText('Текст', {
        fill: '#111827',
        fontFamily: 'Roboto, sans-serif',
        fontSize: 28,
      })
  }
}

export const addShape = (
  canvas: fabric.Canvas,
  shape: BoardShape,
): fabric.Object => {
  const object = createShape(shape)
  centerInViewport(canvas, object)
  canvas.add(object)
  canvas.setActiveObject(object)
  if (object instanceof fabric.IText) {
    object.enterEditing()
    object.selectAll()
  }
  canvas.requestRenderAll()
  return object
}

/** Puts an image file in the middle of the visible area, scaled down to a comfortable size, and selects it. */
export const addImage = async (
  canvas: fabric.Canvas,
  file: Blob,
): Promise<fabric.Image> => {
  const image = await imageFromFile(file)
  fitObject(image, BOARD_IMAGE_SIZE)
  centerInViewport(canvas, image)
  canvas.add(image)
  canvas.setActiveObject(image)
  canvas.requestRenderAll()
  return image
}
