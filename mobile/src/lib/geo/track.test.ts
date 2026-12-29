import { describe, expect, it } from 'vitest'
import { chunkIndex, chunkKey, fromRow, toRow } from './track'

describe('track rows', () => {
  it('rounds to what GPS can resolve and round-trips', () => {
    const row = toRow({
      timestamp: 1700000000000.4,
      latitude: -33.44889012,
      longitude: -70.66926549,
      accuracy: 4.7321,
      speed: 2.7777,
      altitude: 570.26,
    })
    expect(row).toEqual([1700000000000, -33.44889, -70.669265, 4.7, 2.78, 570.3])
    expect(toRow(fromRow(row))).toEqual(row)
  })

  it('stores missing readings as null, not zero', () => {
    expect(toRow({ timestamp: 1, latitude: 0, longitude: 0, accuracy: null })).toEqual([
      1, 0, 0, null, null, null,
    ])
  })
})

describe('chunk keys', () => {
  it('reads back the index numerically, so chunk 10 sorts after 9', () => {
    expect(chunkKey('abc', 10)).toBe('run_track:abc:10')
    expect(chunkIndex(chunkKey('abc', 10))).toBeGreaterThan(chunkIndex(chunkKey('abc', 9)))
  })
})
