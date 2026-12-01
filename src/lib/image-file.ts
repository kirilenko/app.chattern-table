import { fabric } from 'fabric'

/** Longest side of an image put into a cell; bigger photos are scaled down to keep the JSON light. */
export const MAX_IMAGE_SIZE = 1024

const loadElement = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The file is not an image'))
    image.src = url
  })

/**
 * An image file (picked, pasted or dropped) as a fabric image with a data URL source, scaled down to
 * `MAX_IMAGE_SIZE`. In production the file would go to a server and the model would keep its URL.
 */
export const imageFromFile = async (file: Blob): Promise<fabric.Image> => {
  const objectUrl = URL.createObjectURL(file)
  try {
    const element = await loadElement(objectUrl)
    const scale = Math.min(
      1,
      MAX_IMAGE_SIZE / Math.max(element.naturalWidth, element.naturalHeight),
    )
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(element.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(element.naturalHeight * scale))
    canvas
      .getContext('2d')
      ?.drawImage(element, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/webp', 0.9)
    return await new Promise((resolve) =>
      fabric.Image.fromURL(dataUrl, (image) => resolve(image)),
    )
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export const isImageFile = (file: File | null | undefined): file is File =>
  !!file && file.type.startsWith('image/')

/** Longest side of an image placed on the board, in scene units: a big photo should not cover the screen. */
export const BOARD_IMAGE_SIZE = 400

/** Scales an object down (never up) so that its longest side is at most `size`. */
export const fitObject = (object: fabric.Object, size: number): void => {
  const longest = Math.max(object.getScaledWidth(), object.getScaledHeight())
  if (longest > size) object.scale((object.scaleX ?? 1) * (size / longest))
}
