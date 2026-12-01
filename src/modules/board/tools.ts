import { fabric } from 'fabric'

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

/** Scene point at the center of the visible area — new objects appear where the user is looking. */
const getViewportCenter = (canvas: fabric.Canvas): fabric.Point => {
  const center = new fabric.Point(canvas.getWidth() / 2, canvas.getHeight() / 2)
  const inverse = fabric.util.invertTransform(
    canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0],
  )
  return fabric.util.transformPoint(center, inverse)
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
  const center = getViewportCenter(canvas)
  object.set({ originX: 'center', originY: 'center' })
  object.setPositionByOrigin(center, 'center', 'center')
  object.set({ originX: 'left', originY: 'top' })
  object.setCoords()
  canvas.add(object)
  canvas.setActiveObject(object)
  if (object instanceof fabric.IText) {
    object.enterEditing()
    object.selectAll()
  }
  canvas.requestRenderAll()
  return object
}
