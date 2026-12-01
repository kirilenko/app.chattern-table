import { fabric } from 'fabric'

/** Scene point at the center of the visible area — new objects appear where the user is looking. */
export const getViewportCenter = (canvas: fabric.Canvas): fabric.Point => {
  const center = new fabric.Point(canvas.getWidth() / 2, canvas.getHeight() / 2)
  const inverse = fabric.util.invertTransform(
    canvas.viewportTransform ?? [1, 0, 0, 1, 0, 0],
  )
  return fabric.util.transformPoint(center, inverse)
}

/** Moves the object so that its center is at the center of the visible area; origin stays left/top. */
export const centerInViewport = (
  canvas: fabric.Canvas,
  object: fabric.Object,
): void => {
  object.setPositionByOrigin(getViewportCenter(canvas), 'center', 'center')
  object.setCoords()
}
