import { describe, expect, it } from 'vitest'

import { createTable } from './create'
import {
  cellRange,
  expandRange,
  isCovered,
  masterOf,
  visibleCellsIn,
} from './range'
import { at, r } from './test-utils'

describe('cellRange', () => {
  it('normalizes any two corners', () => {
    expect(cellRange(at(3, 1), at(0, 4))).toEqual(r(0, 1, 3, 4))
  })
})

describe('merges lookup', () => {
  const data = { ...createTable(4, 4), merges: [r(1, 1, 2, 2)] }

  it('resolves covered cells to the top-left', () => {
    expect(masterOf(data, at(2, 2))).toEqual(at(1, 1))
    expect(masterOf(data, at(0, 0))).toEqual(at(0, 0))
    expect(isCovered(data, at(1, 1))).toBe(false)
    expect(isCovered(data, at(2, 1))).toBe(true)
  })

  it('lists only visible cells', () => {
    expect(visibleCellsIn(data, r(1, 1, 2, 3))).toEqual([
      at(1, 1),
      at(1, 3),
      at(2, 3),
    ])
  })
})

describe('expandRange', () => {
  it('grows the selection to whole merges', () => {
    const data = { ...createTable(5, 5), merges: [r(1, 1, 2, 2)] }
    expect(expandRange(data, r(0, 0, 1, 1))).toEqual(r(0, 0, 2, 2))
  })

  it('repeats until stable (chained merges)', () => {
    // The first merge is reached only after the selection has grown into the second one.
    const data = {
      ...createTable(5, 5),
      merges: [r(1, 0, 2, 0), r(0, 1, 1, 1)],
    }
    expect(expandRange(data, r(0, 0, 0, 1))).toEqual(r(0, 0, 2, 1))
  })

  it('leaves a range without merges as is', () => {
    expect(expandRange(createTable(3, 3), r(0, 0, 1, 1))).toEqual(r(0, 0, 1, 1))
  })
})
