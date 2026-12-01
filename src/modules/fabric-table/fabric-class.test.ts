import { fabric } from 'fabric'
import { describe, expect, it, vi } from 'vitest'

// Contract check: `class extends fabric.Object` works with fabric 5 (options, defaults, toObject, clone,
// loadFromJSON, rendering internal children, caching). The Table class relies on every point here.

type ProbeOptions = fabric.IObjectOptions & { cells?: string[] }
type ProbeObject = Record<string, unknown> & { cells: string[]; type: string }

class Probe extends fabric.Object {
  declare cells: string[]
  declare children: fabric.Textbox[]

  constructor(options?: ProbeOptions) {
    super(options)
  }

  static fromObject(object: ProbeOptions, callback: (o: Probe) => void) {
    callback(new Probe(object))
  }

  override initialize(options?: ProbeOptions) {
    super.initialize(options)
    this.cells = [...(options?.cells ?? this.cells)]
    this.children = this.cells.map(
      (text, i) =>
        new fabric.Textbox(text, {
          fontSize: 12,
          left: -this.width! / 2 + i * 50,
          top: -this.height! / 2,
          width: 50,
        }),
    )
    return this
  }

  // @types/fabric types toObject() as `any`; the real Table narrows it to its serialized shape
  override toObject(propertiesToInclude?: string[]): ProbeObject {
    const base = super.toObject(propertiesToInclude) as ProbeObject
    return { ...base, cells: [...this.cells] }
  }

  override _render(ctx: CanvasRenderingContext2D) {
    ctx.strokeRect(
      -this.width! / 2,
      -this.height! / 2,
      this.width!,
      this.height!,
    )
    this.children.forEach((child) => child.render(ctx))
  }
}

Object.assign(Probe.prototype, {
  cacheProperties: [...fabric.Object.prototype.cacheProperties!, 'cells'],
  cells: ['default'],
  type: 'probe',
})

;(fabric as unknown as Record<string, unknown>).Probe = Probe

describe('class extends fabric.Object (fabric 5)', () => {
  it('keeps constructor options (no class-field trap) and prototype defaults', () => {
    const p = new Probe({ cells: ['a', 'b'], height: 30, left: 10, width: 100 })
    expect(p.cells).toEqual(['a', 'b'])
    expect(p.left).toBe(10)
    expect(p.type).toBe('probe')
    expect(new Probe({ height: 1, width: 1 }).cells).toEqual(['default'])
    expect(p).toBeInstanceOf(fabric.Object)
  })

  it('documents the trap: a field initializer overwrites what initialize() set from options', () => {
    class Trap extends fabric.Object {
      cells: string[] = []
      override initialize(options?: ProbeOptions) {
        super.initialize(options)
        this.cells = options?.cells ?? []
        return this
      }
    }
    expect(new Trap({ cells: ['lost'] } as ProbeOptions).cells).toEqual([])
  })

  it('serializes custom data', () => {
    const object = new Probe({
      cells: ['x'],
      height: 30,
      width: 100,
    }).toObject()
    expect(object.type).toBe('probe')
    expect(object.cells).toEqual(['x'])
  })

  it('clones through static fromObject', () => {
    const p = new Probe({ cells: ['x', 'y'], height: 30, left: 5, width: 100 })
    let clone: Probe | undefined
    p.clone((c: Probe) => (clone = c))
    expect(clone).toBeInstanceOf(Probe)
    expect(clone?.cells).toEqual(['x', 'y'])
    expect(clone?.left).toBe(5)
    expect(clone?.cells).not.toBe(p.cells)
  })

  it('round-trips through canvas.toJSON / loadFromJSON', () => {
    const canvas = new fabric.StaticCanvas(null, { height: 200, width: 200 })
    canvas.add(
      new Probe({ cells: ['1', '2'], height: 30, left: 20, width: 100 }),
    )
    const json = JSON.parse(JSON.stringify(canvas.toJSON())) as object
    const target = new fabric.StaticCanvas(null, { height: 200, width: 200 })
    let done = false
    target.loadFromJSON(json, () => (done = true))
    expect(done).toBe(true)
    const [loaded] = target.getObjects()
    expect(loaded).toBeInstanceOf(Probe)
    expect((loaded as Probe).cells).toEqual(['1', '2'])
  })

  it('renders internal children that are not on the canvas', () => {
    const canvas = new fabric.StaticCanvas(null, { height: 200, width: 200 })
    const p = new Probe({
      cells: ['hello'],
      height: 30,
      left: 20,
      objectCaching: false,
      top: 20,
      width: 100,
    })
    canvas.add(p)
    const spy = vi.spyOn(p.children[0]!, 'render')
    canvas.renderAll()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(canvas.getObjects()).toHaveLength(1)
  })

  it('invalidates cache when a cache property changes', () => {
    const p = new Probe({ cells: ['a'], height: 30, width: 100 })
    p.set('cells', ['b'])
    expect(p.dirty).toBe(true)
  })
})
