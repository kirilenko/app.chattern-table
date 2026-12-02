import { fabric } from 'fabric'

export type PointerEvent = fabric.IEvent<MouseEvent | TouchEvent>

/** Hit areas in screen pixels: a finger needs more room than a mouse. */
export const HANDLE_HIT = { mouse: 10, touch: 18 }
export const BORDER_HIT = { mouse: 4, touch: 10 }
/** Row/column strips: a narrow band, a bit wider for a finger. */
export const LINE_HIT = { mouse: 2, touch: 6 }

/** Two pointer downs within this time count as a double click / double tap. */
export const DOUBLE_TAP_MS = 350

export const scenePoint = (
  canvas: fabric.Canvas,
  opt: PointerEvent,
): fabric.Point => {
  const pointer = opt.absolutePointer ?? canvas.getPointer(opt.e)
  return new fabric.Point(pointer.x, pointer.y)
}

/** Pointer in screen pixels of the canvas (independent of zoom), for mouse and touch alike. */
export const viewportPoint = (
  canvas: fabric.Canvas,
  opt: PointerEvent,
): { x: number; y: number } => opt.pointer ?? canvas.getPointer(opt.e, true)

export const isTouch = (opt: PointerEvent): boolean => {
  const event = opt.e as Event & { pointerType?: string }
  return event.type.startsWith('touch') || event.pointerType === 'touch'
}

/** Hit size for the kind of pointer: a finger gets the bigger one. */
export const hitSize = (
  opt: PointerEvent,
  sizes: { mouse: number; touch: number },
): number => (isTouch(opt) ? sizes.touch : sizes.mouse)
