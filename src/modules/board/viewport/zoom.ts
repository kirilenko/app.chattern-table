export const MIN_ZOOM = 0.2
export const MAX_ZOOM = 5

export const clampZoom = (zoom: number): number =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
