import { describe, expect, it } from 'vitest'
import { durationMin, formatElapsed, formatKm, formatPace, formatSpeedKmH } from './format'

describe('formatKm', () => {
  it('renders metres as km with 2 decimals', () => {
    expect(formatKm(0)).toBe('0.00')
    expect(formatKm(5234)).toBe('5.23')
    expect(formatKm(21100)).toBe('21.10')
  })
})

describe('formatElapsed', () => {
  it('uses mm:ss under an hour', () => {
    expect(formatElapsed(0)).toBe('0:00')
    expect(formatElapsed(59000)).toBe('0:59')
    expect(formatElapsed(605000)).toBe('10:05')
  })
  it('uses h:mm:ss from one hour', () => {
    // node -e: 3600000+82000 = 3682000 → 1:01:22
    expect(formatElapsed(3682000)).toBe('1:01:22')
  })
  it('clamps negatives to zero', () => {
    expect(formatElapsed(-500)).toBe('0:00')
  })
})

describe('formatPace', () => {
  it('withholds pace until 100 m and 30 s', () => {
    expect(formatPace(60000, 99)).toBe('—:—')
    expect(formatPace(29000, 500)).toBe('—:—')
  })
  it('computes average min/km', () => {
    // node -e: 1500000 ms over 5000 m → 300000 ms/km → 5:00
    expect(formatPace(1500000, 5000)).toBe('5:00')
    // node -e: 330000 ms over 1000 m → 5.5 min → 5:30
    expect(formatPace(330000, 1000)).toBe('5:30')
  })
})

describe('formatSpeedKmH', () => {
  it('withholds speed until 100 m and 30 s (same guards as pace)', () => {
    expect(formatSpeedKmH(60000, 99)).toBe('—')
    expect(formatSpeedKmH(29000, 500)).toBe('—')
  })
  it('computes average km/h to 1 decimal', () => {
    // node -e: 10000 m in 3600000 ms (1 h) → 10.0 km/h
    expect(formatSpeedKmH(3600000, 10000)).toBe('10.0')
    // node -e: 15000 m in 1800000 ms (0.5 h) → 30.0 km/h
    expect(formatSpeedKmH(1800000, 15000)).toBe('30.0')
    // node -e: 4000 m in 900000 ms (15 min) → 16.0 km/h
    expect(formatSpeedKmH(900000, 4000)).toBe('16.0')
  })
})

describe('durationMin', () => {
  it('keeps one decimal so short-run pace stays right', () => {
    expect(durationMin(1350000)).toBe(22.5) // 22:30
    expect(durationMin(1000)).toBe(0.1) // the column must be > 0
  })
})
