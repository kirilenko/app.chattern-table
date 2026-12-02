import { fabric } from 'fabric'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { attachPinchZoom, pinchViewport } from './pinch'
import { MAX_ZOOM } from './zoom'

describe('pinchViewport', () => {
  const start = {
    distance: 100,
    midpoint: { x: 200, y: 100 },
    viewport: [1, 0, 0, 1, 0, 0],
  }

  it('zooms by the change of the finger distance around the midpoint', () => {
    const vpt = pinchViewport(start, { x: 200, y: 100 }, 200)
    expect(vpt[0]).toBe(2)
    // The board point under the midpoint (200, 100) stays there.
    expect(200 * vpt[0]! + vpt[4]!).toBe(200)
    expect(100 * vpt[3]! + vpt[5]!).toBe(100)
  })

  it('moves the board with the midpoint', () => {
    const vpt = pinchViewport(start, { x: 250, y: 130 }, 100)
    expect(vpt).toEqual([1, 0, 0, 1, 50, 30])
  })

  it('keeps the zoom within limits and starts from a zoomed, moved board', () => {
    expect(pinchViewport(start, start.midpoint, 10_000)[0]).toBe(MAX_ZOOM)
    const zoomed = { ...start, viewport: [2, 0, 0, 2, -100, -50] }
    // Scene point under (200, 100) is (150, 75); at zoom 3 it stays under the midpoint.
    const vpt = pinchViewport(zoomed, { x: 200, y: 100 }, 150)
    expect(vpt[0]).toBe(3)
    expect(150 * 3 + vpt[4]!).toBe(200)
    expect(75 * 3 + vpt[5]!).toBe(100)
  })
})

describe('attachPinchZoom', () => {
  let canvas: fabric.Canvas
  let detach: () => void

  beforeEach(() => {
    canvas = new fabric.Canvas(document.createElement('canvas'), {
      height: 600,
      width: 800,
    })
    detach = attachPinchZoom(canvas)
  })

  afterEach(() => {
    detach()
    canvas.dispose()
  })

  const touch = (id: number, x: number, y: number) =>
    ({ clientX: x, clientY: y, identifier: id, pageX: x, pageY: y }) as Touch

  /** Dispatches a touch event on the upper canvas, as a finger on the board would. */
  const fire = (type: string, touches: Touch[], changed: Touch[]) => {
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperties(event, {
      changedTouches: { value: changed },
      touches: { value: touches },
    })
    canvas.getSelectionElement().dispatchEvent(event)
  }

  type Internals = {
    _currentTransform: {
      actionPerformed: boolean
      target: fabric.Object
    } | null
    _isCurrentlyDrawing: boolean
  }
  const internals = () => canvas as unknown as Internals

  /**
   * One finger down and moved, then a second finger, then both move apart and lift. `onFirstMove` runs
   * after the first finger's move (jsdom does not apply fabric's drag, the test does it instead).
   */
  const pinchAfterFirstFinger = (onFirstMove?: () => void) => {
    const a0 = touch(0, 100, 100)
    fire('touchstart', [a0], [a0])
    const a1 = touch(0, 140, 120)
    fire('touchmove', [a1], [a1])
    onFirstMove?.()
    const b0 = touch(1, 240, 120)
    fire('touchstart', [a1, b0], [b0])
    const a2 = touch(0, 90, 120)
    const b2 = touch(1, 290, 120)
    fire('touchmove', [a2, b2], [a2, b2])
    fire('touchend', [b2], [a2])
    fire('touchend', [], [b2])
  }

  it('zooms the board with two fingers', () => {
    pinchAfterFirstFinger()
    // The distance grew from 100 to 200.
    expect(canvas.getZoom()).toBe(2)
  })

  it('a pinch that starts while drawing leaves no stroke', () => {
    canvas.isDrawingMode = true
    canvas.freeDrawingBrush = new fabric.PencilBrush(canvas)
    pinchAfterFirstFinger(() => {
      expect(internals()._isCurrentlyDrawing).toBe(true)
    })
    expect(canvas.getObjects()).toHaveLength(0)
    expect(internals()._isCurrentlyDrawing).toBe(false)
  })

  it('an object moved by the first finger goes back, with no modification event', () => {
    const rect = new fabric.Rect({ height: 100, left: 50, top: 50, width: 100 })
    canvas.add(rect)
    const modified = vi.fn()
    canvas.on('object:modified', modified)
    pinchAfterFirstFinger(() => {
      // What fabric's drag does on a real screen: the object follows the finger.
      const transform = internals()._currentTransform
      expect(transform?.target).toBe(rect)
      rect.set({ left: 90, top: 70 })
      transform!.actionPerformed = true
    })
    expect(rect.left).toBe(50)
    expect(rect.top).toBe(50)
    expect(modified).not.toHaveBeenCalled()
  })

  it('fabric sees no touches after a pinch until every finger is lifted', () => {
    const down = vi.fn()
    canvas.on('mouse:down', down)
    pinchAfterFirstFinger()
    expect(down).toHaveBeenCalledTimes(1)
    // A new single touch after the gesture goes to fabric again.
    const t = touch(2, 300, 300)
    fire('touchstart', [t], [t])
    fire('touchend', [], [t])
    expect(down).toHaveBeenCalledTimes(2)
  })
})
