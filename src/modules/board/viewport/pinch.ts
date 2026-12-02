import type { fabric } from 'fabric'

import { clampZoom } from './zoom'

type Point = { x: number; y: number }

/** Two fingers at the start of the gesture: the viewport then, their midpoint and distance (canvas pixels). */
export type PinchStart = {
  distance: number
  midpoint: Point
  viewport: number[]
}

/**
 * Viewport for the current finger positions: the zoom follows the distance between the fingers, and the
 * board point that was under their midpoint at the start stays under the midpoint (zoom and pan at once).
 */
export const pinchViewport = (
  start: PinchStart,
  midpoint: Point,
  distance: number,
): number[] => {
  const [a = 1, , , , e = 0, f = 0] = start.viewport
  const zoom = clampZoom(a * (distance / Math.max(1, start.distance)))
  const scene = {
    x: (start.midpoint.x - e) / a,
    y: (start.midpoint.y - f) / a,
  }
  return [
    zoom,
    0,
    0,
    zoom,
    midpoint.x - scene.x * zoom,
    midpoint.y - scene.y * zoom,
  ]
}

/** Minimal shape of a touch event this module reads (real TouchEvents and test doubles alike). */
type TouchLike = Event & {
  changedTouches: ArrayLike<Touch>
  touches: ArrayLike<Touch>
}

/** Fabric internals used to call off what the first finger started (fabric 5 has no public API for it). */
type FabricInternals = fabric.Canvas & {
  _currentTransform: {
    action: string
    actionPerformed: boolean
    original: Record<string, unknown>
    target: fabric.Object
  } | null
  _groupSelector: unknown
  _isCurrentlyDrawing: boolean
  _onTouchEnd: (event: unknown) => void
  contextTop: CanvasRenderingContext2D
  mainTouchId: number | null
}

/** Properties a transform may change; restoring them puts the object back where the finger took it. */
const TRANSFORMED = [
  'angle',
  'flipX',
  'flipY',
  'left',
  'scaleX',
  'scaleY',
  'skewX',
  'skewY',
  'top',
] as const

/**
 * Two-finger zoom and pan on a touch screen. The first finger goes to fabric as usual (it may start
 * drawing, moving an object or a selection); when the second one comes, that action is undone and
 * finished, and fabric sees no touches until every finger is lifted: a pinch never leaves a stray dot
 * or a moved object behind. Returns a function that removes the handlers.
 */
export const attachPinchZoom = (canvas: fabric.Canvas): (() => void) => {
  const internals = canvas as FabricInternals
  const upper = canvas.getSelectionElement()
  const wrapper = upper.parentElement ?? upper
  /** The last single-finger event fabric saw: the "finger up" sent to fabric when a pinch starts. */
  let lastSingle: TouchLike | null = null
  let pinch: PinchStart | null = null
  /** A pinch happened: fabric gets no touches until all fingers are up. */
  let swallowing = false

  const canvasPoint = (touch: Touch): Point => {
    const rect = upper.getBoundingClientRect()
    return { x: touch.clientX - rect.left, y: touch.clientY - rect.top }
  }
  const measure = (touches: ArrayLike<Touch>) => {
    const a = canvasPoint(touches[0]!)
    const b = canvasPoint(touches[1]!)
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }

  /** Undoes what the first finger started and lets fabric finish it as a no-op. */
  const cancelFabricAction = () => {
    if (internals.mainTouchId === null || !lastSingle) return
    if (internals._isCurrentlyDrawing) {
      internals._isCurrentlyDrawing = false
      canvas.clearContext(internals.contextTop)
    }
    const transform = internals._currentTransform
    if (transform) {
      const original: Record<string, unknown> = {}
      for (const key of TRANSFORMED) {
        if (key in transform.original) original[key] = transform.original[key]
      }
      transform.target.set(original)
      transform.target.setCoords()
      transform.actionPerformed = false
    }
    internals._groupSelector = null
    const touch = lastSingle.changedTouches[0]
    internals._onTouchEnd({
      changedTouches: touch ? [touch] : [],
      preventDefault: () => {},
      stopPropagation: () => {},
      target: upper,
      touches: [],
      type: 'touchend',
    })
  }

  const onTouch = (event: Event) => {
    const touchEvent = event as TouchLike
    const count = touchEvent.touches.length

    if (count >= 2 && !swallowing) {
      cancelFabricAction()
      swallowing = true
      pinch = null
    }
    if (!swallowing) {
      if (count === 1) lastSingle = touchEvent
      return
    }

    // Fabric does not see this gesture at all.
    event.stopPropagation()
    if (event.cancelable) event.preventDefault()

    if (count >= 2) {
      const { distance, midpoint } = measure(touchEvent.touches)
      if (!pinch) {
        // Start (or restart after a finger was lifted and put back).
        pinch = { distance, midpoint, viewport: [...canvas.viewportTransform!] }
        return
      }
      canvas.setViewportTransform(pinchViewport(pinch, midpoint, distance))
      canvas.requestRenderAll()
      return
    }
    pinch = null
    if (count === 0) {
      swallowing = false
      lastSingle = null
    }
  }

  const types = ['touchstart', 'touchmove', 'touchend', 'touchcancel']
  const options = { capture: true, passive: false }
  types.forEach((type) => wrapper.addEventListener(type, onTouch, options))
  return () => {
    types.forEach((type) => wrapper.removeEventListener(type, onTouch, options))
  }
}
