import { fabric } from 'fabric'

import {
  type CellAddress,
  type CellObject,
  replaceObject,
  type TableData,
} from '@/modules/table-model'

import {
  allCellObjects,
  cellTextboxOptions,
  serializedSize,
  wrapToWidth,
} from './cell-content'
import type { CellObjectRef } from './cell-geometry'
import {
  fitColumnWidth,
  type Measure,
  type TableLayout,
  USER_SIZED_KEY,
} from './layout'

/**
 * The fabric objects a table draws but never adds to the canvas: a `Textbox` per cell with text and a
 * live object per serialized cell object (images load asynchronously). Positions are relative to the
 * table center, like children of a `fabric.Group`.
 */
export class CellChildren {
  private readonly textboxes = new Map<string, fabric.Textbox>()
  /** Measures cell text for the layout; never drawn. */
  private readonly measuringTextbox = new fabric.Textbox('', {})
  private readonly liveObjects = new WeakMap<CellObject, fabric.Object>()
  private readonly loading = new Set<CellObject>()
  private readyCallbacks: (() => void)[] = []
  /** Called after each object finishes loading: the table positions it and redraws. */
  private readonly onLoaded: () => void

  constructor(onLoaded: () => void) {
    this.onLoaded = onLoaded
  }

  /** Text and object sizes for `computeLayout`, with the cells' own fonts. */
  measure(): Measure {
    return {
      object: serializedSize,
      text: (text, width, cell) => {
        const textbox = this.measuringTextbox
        textbox.set({ ...cellTextboxOptions(cell), text })
        wrapToWidth(textbox, width)
        return textbox.height!
      },
    }
  }

  /** Width that fits the widest cell of the column (`null` for an empty column). */
  fitColumnWidth(model: TableData, col: number): number | null {
    // fabric.Text never wraps: its width is the longest line, measured with the cell's font.
    const line = new fabric.Text('', {})
    return fitColumnWidth(model, col, this.measure(), (text, cell) => {
      const { fontFamily, fontSize, fontStyle, fontWeight, lineHeight } =
        cellTextboxOptions(cell)
      line.set({
        fontFamily,
        fontSize,
        fontStyle,
        fontWeight,
        lineHeight,
        text,
      })
      line.initDimensions()
      return line.width!
    })
  }

  /**
   * `model` with the cell object shown `displayWidth` wide (aspect kept): its own scale changes and it
   * is marked as sized by the user. The live fabric object is reused, nothing is enlivened again.
   */
  withObjectWidth(
    model: TableData,
    { cell, index }: CellObjectRef,
    displayWidth: number,
  ): TableData {
    const serialized = model.cells[cell.row]?.[cell.col]?.objects[index]
    if (!serialized) return model
    const natural = serializedSize(serialized)
    if (natural.width <= 0) return model
    const factor = displayWidth / natural.width
    const resized: CellObject = {
      ...serialized,
      scaleX: Number(serialized.scaleX ?? 1) * factor,
      scaleY: Number(serialized.scaleY ?? 1) * factor,
      [USER_SIZED_KEY]: true,
    }
    const live = this.liveObjects.get(serialized)
    if (live) this.adopt(resized, live)
    return replaceObject(model, cell, index, resized)
  }

  /** The fabric object drawn for a serialized cell object, if it is loaded. */
  liveObjectFor(serialized: CellObject): fabric.Object | undefined {
    return this.liveObjects.get(serialized)
  }

  /** Uses an existing fabric object for a serialized one (nothing is enlivened again). */
  adopt(serialized: CellObject, live: fabric.Object) {
    live.objectCaching = false
    this.liveObjects.set(serialized, live)
  }

  /** Calls back once every cell object is loaded (right away if nothing is loading). */
  whenReady(callback: () => void) {
    if (this.loading.size) this.readyCallbacks.push(callback)
    else callback()
  }

  /** Positions textboxes and objects by the layout; textboxes of cells without text are dropped. */
  sync(model: TableData, layout: TableLayout) {
    const halfWidth = layout.width / 2
    const halfHeight = layout.height / 2
    const used = new Set<string>()

    for (const { address, objects, text } of layout.cells) {
      const cell = model.cells[address.row]![address.col]!
      const key = `${address.row}:${address.col}`

      if (text) {
        used.add(key)
        let textbox = this.textboxes.get(key)
        if (!textbox) {
          textbox = new fabric.Textbox('', { objectCaching: false })
          this.textboxes.set(key, textbox)
        }
        textbox.set({
          ...cellTextboxOptions(cell),
          left: text.x - halfWidth,
          text: cell.text,
          top: text.y - halfHeight,
        })
        wrapToWidth(textbox, text.width)
      }

      for (const slot of objects) {
        const serialized = cell.objects[slot.index]!
        const live = this.liveObjects.get(serialized)
        if (!live) continue
        live.set({
          angle: Number(serialized.angle ?? 0),
          left: slot.x + slot.width / 2 - halfWidth,
          originX: 'center',
          originY: 'center',
          scaleX: Number(serialized.scaleX ?? 1) * slot.scale,
          scaleY: Number(serialized.scaleY ?? 1) * slot.scale,
          top: slot.y + slot.height / 2 - halfHeight,
        })
      }
    }
    for (const key of this.textboxes.keys()) {
      if (!used.has(key)) this.textboxes.delete(key)
    }
  }

  /** Turns serialized cell objects that are not loaded yet into live fabric objects. */
  load(model: TableData) {
    for (const serialized of allCellObjects(model)) {
      if (this.liveObjects.has(serialized) || this.loading.has(serialized))
        continue
      this.loading.add(serialized)
      fabric.util.enlivenObjects(
        [serialized],
        ([live]: fabric.Object[]) => {
          this.loading.delete(serialized)
          if (live) this.adopt(serialized, live)
          this.onLoaded()
          if (!this.loading.size) {
            const callbacks = this.readyCallbacks
            this.readyCallbacks = []
            callbacks.forEach((callback) => callback())
          }
        },
        '',
      )
    }
  }

  /**
   * Draws cell objects and texts (the context is at the table center). `isShown` hides an object being
   * dragged out; the text of `editingCell` is drawn by the editor instead.
   */
  render(
    ctx: CanvasRenderingContext2D,
    model: TableData,
    layout: TableLayout,
    isShown: (cell: CellAddress, index: number) => boolean,
    editingCell: CellAddress | null,
  ) {
    for (const { address, objects } of layout.cells) {
      const cell = model.cells[address.row]![address.col]!
      for (const slot of objects) {
        if (isShown(address, slot.index))
          this.liveObjects.get(cell.objects[slot.index]!)?.render(ctx)
      }
      const editing =
        editingCell?.row === address.row && editingCell.col === address.col
      if (!editing)
        this.textboxes.get(`${address.row}:${address.col}`)?.render(ctx)
    }
  }
}
