import { fabric } from 'fabric'

import { attachPinchZoom } from './pinch'
import { clampZoom } from './zoom'

/**
 * Wheel scrolls the board, Ctrl/Cmd + wheel (and trackpad pinch, which the browser reports the same way) zooms
 * around the pointer; on a touch screen two fingers zoom and move the board. Returns a function that removes
 * the handlers.
 */
export const attachViewportControls = (canvas: fabric.Canvas): (() => void) => {
  const onWheel = (opt: fabric.IEvent<WheelEvent>) => {
    const event = opt.e
    event.preventDefault()
    event.stopPropagation()

    if (event.ctrlKey || event.metaKey) {
      const zoom = clampZoom(canvas.getZoom() * 0.999 ** event.deltaY)
      canvas.zoomToPoint(new fabric.Point(event.offsetX, event.offsetY), zoom)
    } else {
      canvas.relativePan(new fabric.Point(-event.deltaX, -event.deltaY))
    }
    canvas.requestRenderAll()
  }

  canvas.on('mouse:wheel', onWheel as (opt: fabric.IEvent) => void)
  const detachPinch = attachPinchZoom(canvas)
  return () => {
    canvas.off('mouse:wheel', onWheel as (opt: fabric.IEvent) => void)
    detachPinch()
  }
}
