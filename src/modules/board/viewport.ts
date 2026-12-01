import { fabric } from 'fabric'

const MIN_ZOOM = 0.2
const MAX_ZOOM = 5

/**
 * Wheel scrolls the board, Ctrl/Cmd + wheel (and trackpad pinch, which the browser reports the same way) zooms
 * around the pointer. Returns a function that removes the handler.
 */
export const attachViewportControls = (canvas: fabric.Canvas): (() => void) => {
  const onWheel = (opt: fabric.IEvent<WheelEvent>) => {
    const event = opt.e
    event.preventDefault()
    event.stopPropagation()

    if (event.ctrlKey || event.metaKey) {
      const zoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, canvas.getZoom() * 0.999 ** event.deltaY),
      )
      canvas.zoomToPoint(new fabric.Point(event.offsetX, event.offsetY), zoom)
    } else {
      canvas.relativePan(new fabric.Point(-event.deltaX, -event.deltaY))
    }
    canvas.requestRenderAll()
  }

  canvas.on('mouse:wheel', onWheel as (opt: fabric.IEvent) => void)
  return () => {
    canvas.off('mouse:wheel', onWheel as (opt: fabric.IEvent) => void)
  }
}
