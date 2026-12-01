import { describe, expect, it } from 'vitest'

import { createTable } from './create'
import { move, tabStep } from './navigation'
import { at, r } from './test-utils'

describe('move', () => {
  const plain = createTable(3, 3)

  it('steps to the neighbour', () => {
    expect(move(plain, at(1, 1), 'up')).toEqual(at(0, 1))
    expect(move(plain, at(1, 1), 'down')).toEqual(at(2, 1))
    expect(move(plain, at(1, 1), 'left')).toEqual(at(1, 0))
    expect(move(plain, at(1, 1), 'right')).toEqual(at(1, 2))
  })

  it('stays at the edge', () => {
    expect(move(plain, at(0, 0), 'up')).toEqual(at(0, 0))
    expect(move(plain, at(2, 2), 'right')).toEqual(at(2, 2))
  })

  const merged = { ...createTable(4, 4), merges: [r(1, 1, 2, 2)] }

  it('jumps over a 2×2 merge as a whole', () => {
    expect(move(merged, at(1, 1), 'down')).toEqual(at(3, 1))
    expect(move(merged, at(1, 1), 'right')).toEqual(at(1, 3))
    expect(move(merged, at(1, 1), 'up')).toEqual(at(0, 1))
    expect(move(merged, at(1, 1), 'left')).toEqual(at(1, 0))
  })

  it('enters a merge at its top-left', () => {
    expect(move(merged, at(3, 2), 'up')).toEqual(at(1, 1))
    expect(move(merged, at(2, 3), 'left')).toEqual(at(1, 1))
  })
})

describe('tabStep', () => {
  const merged = { ...createTable(2, 3), merges: [r(0, 1, 1, 1)] }

  it('goes right and wraps to the next row, skipping covered cells', () => {
    expect(tabStep(merged, at(0, 0))).toEqual(at(0, 1))
    expect(tabStep(merged, at(0, 2))).toEqual(at(1, 0))
    expect(tabStep(merged, at(1, 0))).toEqual(at(1, 2))
  })

  it('goes back with Shift+Tab', () => {
    expect(tabStep(merged, at(1, 2), true)).toEqual(at(1, 0))
    expect(tabStep(merged, at(1, 0), true)).toEqual(at(0, 2))
  })

  it('returns null past the ends', () => {
    expect(tabStep(merged, at(1, 2))).toBeNull()
    expect(tabStep(merged, at(0, 0), true)).toBeNull()
  })
})
