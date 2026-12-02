import { fabric } from 'fabric'
import { describe, expect, it, vi } from 'vitest'

import {
  cellRange,
  getCell,
  setColumnWidth,
  setText,
} from '@/modules/table-model'

import {
  canvas,
  cellPoint,
  controller,
  doubleTap,
  down,
  key,
  moveTo,
  setupControllerFixture,
  table,
} from './test-fixture'

setupControllerFixture()

describe('objects in cells', () => {
  const rectIn = (cell: { col: number; row: number }) => {
    const rect = new fabric.Rect({
      fill: 'red',
      height: 20,
      strokeWidth: 0,
      width: 40,
    })
    controller.addObjectToCell(table, cell, rect)
    return rect
  }

  const objectMoving = (object: fabric.Object, point: fabric.Point) =>
    canvas.fire('object:moving', {
      absolutePointer: point,
      e: new MouseEvent('mousemove'),
      pointer: point,
      target: object,
    })

  it('a board object held over a cell lights it up and goes into it on release', () => {
    vi.useFakeTimers()
    const rect = new fabric.Rect({ height: 20, left: 500, top: 500, width: 40 })
    canvas.add(rect)
    objectMoving(rect, cellPoint(2, 0))
    expect(table.dropCell).toBeNull()
    vi.advanceTimersByTime(600)
    expect(table.dropCell).toEqual({ col: 0, row: 2 })
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    expect(canvas.getObjects()).not.toContain(rect)
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
    expect(table.dropCell).toBeNull()
  })

  it('the target cell frame is drawn over the board, above the dragged object', () => {
    vi.useFakeTimers()
    const rect = new fabric.Rect({
      height: 80,
      left: 500,
      top: 500,
      width: 120,
    })
    canvas.add(rect)
    const frame = vi.spyOn(table, 'renderDropFrame')
    objectMoving(rect, cellPoint(2, 0))
    vi.advanceTimersByTime(600)
    canvas.renderAll()
    expect(frame).toHaveBeenCalled()
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    frame.mockClear()
    canvas.renderAll()
    expect(frame).not.toHaveBeenCalled()
  })

  it('an object only moved across a table (no pause) stays on the board', () => {
    vi.useFakeTimers()
    const rect = new fabric.Rect({ height: 20, left: 500, top: 500, width: 40 })
    canvas.add(rect)
    objectMoving(rect, cellPoint(2, 0))
    vi.advanceTimersByTime(100)
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    expect(canvas.getObjects()).toContain(rect)
  })

  it('a table is never dropped into itself', () => {
    vi.useFakeTimers()
    objectMoving(table, cellPoint(2, 0))
    vi.advanceTimersByTime(600)
    canvas.fire('mouse:up', {})
    vi.useRealTimers()
    expect(canvas.getObjects()).toContain(table)
    expect(table.dropCell).toBeNull()
  })

  it('in table mode an object is dragged out of its cell onto the board as one step', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    const onObject = new fabric.Point(
      slot.x + slot.width / 2,
      slot.y + slot.height / 2,
    )

    // First click selects the object, the next press drags it.
    down(table, onObject)
    canvas.fire('mouse:up', {})
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    expect(table.selectedObject).toEqual({ cell: { col: 0, row: 2 }, index: 0 })
    down(table, onObject)
    moveTo(new fabric.Point(600, 500))
    canvas.fire('mouse:up', {})

    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(0)
    const onBoard = canvas.getObjects().find((object) => object.type === 'rect')
    expect(onBoard).toBeDefined()
    expect(onBoard?.excludeFromExport).toBe(false)
    expect(onBoard?.getCenterPoint().x).toBeCloseTo(600)
    expect(canvas.getActiveObject()).toBe(onBoard)
    expect(controller.state.table).toBeNull()
    expect(modified).toHaveBeenCalled()
  })

  it('an object dragged out of one cell can be dropped into another cell', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    down(
      table,
      new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2),
    )
    canvas.fire('mouse:up', {})
    down(
      table,
      new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2),
    )
    moveTo(cellPoint(2, 2))
    expect(table.dropCell).toEqual({ col: 2, row: 2 })
    canvas.fire('mouse:up', {})
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(0)
    expect(getCell(table.model, { col: 2, row: 2 }).objects).toHaveLength(1)
    expect(canvas.getObjects().some((object) => object.type === 'rect')).toBe(
      false,
    )
    expect(controller.state.table).toBe(table)
  })

  const slotPoint = () => {
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    return new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2)
  }

  it('dragging from an unselected object selects cells, it does not pull the object out', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    down(table, slotPoint())
    moveTo(cellPoint(2, 2))
    canvas.fire('mouse:up', {})
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
    expect(table.selection?.range).toEqual(
      cellRange({ col: 0, row: 2 }, { col: 2, row: 2 }),
    )
    expect(table.selectedObject).toBeNull()
  })

  it('Delete removes only the selected object, Esc deselects it before leaving table mode', () => {
    table.setModel(setText(table.model, { col: 0, row: 2 }, 'caption'))
    rectIn({ col: 0, row: 2 })
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    down(table, slotPoint())
    canvas.fire('mouse:up', {})
    key('Delete')
    expect(getCell(table.model, { col: 0, row: 2 })).toMatchObject({
      objects: [expect.objectContaining({ type: 'rect' })],
      text: 'caption',
    })
    expect(table.selectedObject).toBeNull()

    down(table, slotPoint())
    canvas.fire('mouse:up', {})
    key('Escape')
    expect(table.selectedObject).toBeNull()
    expect(controller.state.table).toBe(table)
    key('Escape')
    expect(controller.state.table).toBeNull()
  })

  it('"move to board" puts the selected object on the board where it was drawn', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    down(table, slotPoint())
    canvas.fire('mouse:up', {})
    expect(controller.state.selectedObject).toEqual({
      cell: { col: 0, row: 2 },
      index: 0,
    })
    const rect = table.objectRect(table.selectedObject!)!
    controller.moveSelectedObjectToBoard()
    const onBoard = canvas
      .getObjects()
      .find((object) => object.type === 'rect')!
    expect(onBoard.getCenterPoint().x).toBeCloseTo(rect.x + rect.width / 2)
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(0)
    expect(canvas.getActiveObject()).toBe(onBoard)
    expect(controller.state.table).toBeNull()
  })

  describe('resizing a selected object', () => {
    const select = () => {
      doubleTap(table, cellPoint(0, 0))
      down(table, slotPoint())
      canvas.fire('mouse:up', {})
    }
    /** Bottom-right corner handle of the selected object's frame. */
    const corner = () => {
      const rect = table.objectRect(table.selectedObject!)!
      return { rect, x: rect.x + rect.width + 2, y: rect.y + rect.height + 2 }
    }
    const shown = () => table.objectRect(table.selectedObject!)!

    it('dragging a corner scales the object, keeps its aspect, one undo step', () => {
      rectIn({ col: 0, row: 2 })
      select()
      const modified = vi.fn<(opt: fabric.IEvent) => void>()
      canvas.on('object:modified', modified)
      const { rect, x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(rect.x + 60, y))
      expect(shown().width).toBeCloseTo(60)
      expect(shown().height).toBeCloseTo(30)
      expect(modified).not.toHaveBeenCalled()
      canvas.fire('mouse:up', {})
      expect(modified).toHaveBeenCalledTimes(1)
      const [object] = getCell(table.model, { col: 0, row: 2 }).objects
      expect(object).toMatchObject({ cellSized: true })
      expect(table.selectedObject).toEqual({
        cell: { col: 0, row: 2 },
        index: 0,
      })
    })

    it('makes the object smaller', () => {
      rectIn({ col: 0, row: 2 })
      select()
      const { rect, y } = corner()
      down(table, new fabric.Point(rect.x + rect.width + 2, y))
      moveTo(new fabric.Point(rect.x + 20, rect.y + 10))
      canvas.fire('mouse:up', {})
      expect(shown().width).toBeCloseTo(20)
    })

    it('never gets wider than the cell; a wider column lets it grow', () => {
      rectIn({ col: 0, row: 2 })
      select()
      const { x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(x + 500, y))
      canvas.fire('mouse:up', {})
      expect(shown().width).toBeCloseTo(100 - 16)
      table.setModel(setColumnWidth(table.model, 0, 400))
      expect(shown().width).toBeGreaterThan(84)
    })

    /** Enlarges the selected object to `width` by its bottom-right corner. */
    const resizeTo = (width: number) => {
      const { rect, x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(rect.x + width, y))
      canvas.fire('mouse:up', {})
    }
    /** Presses the middle of the selected object and drags it to `point`. */
    const dragSelectedTo = (point: fabric.Point) => {
      const rect = shown()
      down(
        table,
        new fabric.Point(rect.x + rect.width / 2, rect.y + rect.height / 2),
      )
      moveTo(point)
      canvas.fire('mouse:up', {})
    }

    it('a resized object moved a little and dropped in its own cell keeps its size', () => {
      rectIn({ col: 0, row: 2 })
      select()
      resizeTo(70)
      const model = table.model
      const modified = vi.fn<(opt: fabric.IEvent) => void>()
      canvas.on('object:modified', modified)
      const rect = shown()
      dragSelectedTo(
        new fabric.Point(
          rect.x + rect.width / 2 + 10,
          rect.y + rect.height / 2 + 8,
        ),
      )
      expect(shown().width).toBeCloseTo(70)
      expect(table.model).toBe(model)
      expect(modified).not.toHaveBeenCalled()
      expect(table.selectedObject).toEqual({
        cell: { col: 0, row: 2 },
        index: 0,
      })
      expect(canvas.getObjects().some((object) => object.type === 'rect')).toBe(
        false,
      )
    })

    it('a tall object moved a little stays in its cell (the row does not shrink under the pointer)', () => {
      const tall = new fabric.Rect({ height: 150, strokeWidth: 0, width: 20 })
      controller.addObjectToCell(table, { col: 0, row: 2 }, tall)
      select()
      const model = table.model
      const rect = shown()
      // Near the bottom of the tall row: after an early removal this point would be outside the row.
      dragSelectedTo(
        new fabric.Point(rect.x + rect.width / 2, rect.y + rect.height - 5),
      )
      expect(table.model).toBe(model)
      expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
      expect(table.hiddenObject).toBeNull()
    })

    it('a resized object moved to another cell keeps its size there', () => {
      rectIn({ col: 0, row: 2 })
      select()
      resizeTo(70)
      dragSelectedTo(cellPoint(2, 2))
      const [object] = getCell(table.model, { col: 2, row: 2 }).objects
      expect(object).toMatchObject({ cellSized: true })
      const slot = table.objectRect({ cell: { col: 2, row: 2 }, index: 0 })!
      expect(slot.width).toBeCloseTo(70)
    })

    it('a user-sized object is not cut by the automatic height limit', () => {
      const tall = new fabric.Rect({ height: 400, strokeWidth: 0, width: 20 })
      controller.addObjectToCell(table, { col: 0, row: 2 }, tall)
      select()
      expect(shown().height).toBeCloseTo(160)
      const { rect, x, y } = corner()
      down(table, new fabric.Point(x, y))
      moveTo(new fabric.Point(rect.x + 30, y))
      canvas.fire('mouse:up', {})
      expect(shown().height).toBeCloseTo(600)
    })
  })

  it('a click on a cell object selects it and its cell', () => {
    rectIn({ col: 0, row: 2 })
    doubleTap(table, cellPoint(0, 0))
    const slot = table.tableLayout.cells.find(
      (cell) => cell.address.row === 2 && cell.address.col === 0,
    )!.objects[0]!
    down(
      table,
      new fabric.Point(slot.x + slot.width / 2, slot.y + slot.height / 2),
    )
    canvas.fire('mouse:up', {})
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toHaveLength(1)
    expect(table.selection?.cursor).toEqual({ col: 0, row: 2 })
    expect(table.selectedObject).toEqual({ cell: { col: 0, row: 2 }, index: 0 })
  })

  it('puts an object into a cell as one step; the table draws it, the canvas does not hold it', () => {
    doubleTap(table, cellPoint(2, 0))
    const modified = vi.fn<(opt: fabric.IEvent) => void>()
    canvas.on('object:modified', modified)
    const rect = new fabric.Rect({ fill: 'red', height: 30, width: 60 })
    controller.addObjectToCell(table, { col: 0, row: 2 }, rect)
    expect(getCell(table.model, { col: 0, row: 2 }).objects).toEqual([
      expect.objectContaining({ type: 'rect', width: 60 }),
    ])
    expect(canvas.getObjects()).not.toContain(rect)
    expect(modified).toHaveBeenCalledTimes(1)
    expect(table.height).toBeGreaterThan(120)
  })
})
