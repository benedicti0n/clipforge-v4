import { describe, expect, it } from 'vitest'
import {
  durationBetween,
  formatShort,
  formatTimestamp,
  parseTimestamp,
  TimestampError
} from '@shared/time'

describe('parseTimestamp', () => {
  it('parses HH:MM:SS,mmm', () => {
    expect(parseTimestamp('01:02:03,004')).toBe(3_723_004)
  })

  it('accepts a dot as the millisecond separator', () => {
    expect(parseTimestamp('00:00:01.250')).toBe(1_250)
  })

  it('accepts MM:SS,mmm without hours', () => {
    expect(parseTimestamp('01:23,456')).toBe(83_456)
  })

  it('trims surrounding whitespace', () => {
    expect(parseTimestamp('  00:00:02,000  ')).toBe(2_000)
  })

  it('parses hours above 99', () => {
    expect(parseTimestamp('100:00:00,000')).toBe(360_000_000)
  })

  it.each(['', '1:2:3', '00:00:01', '00:60:00,000', '00:00:60,000', 'nope', '00:00:01,00'])(
    'rejects invalid input %j',
    (value) => {
      expect(() => parseTimestamp(value)).toThrow(TimestampError)
    }
  )
})

describe('formatTimestamp', () => {
  it('formats a full timestamp', () => {
    expect(formatTimestamp(3_723_004)).toBe('01:02:03,004')
  })

  it('pads milliseconds and hours', () => {
    expect(formatTimestamp(1)).toBe('00:00:00,001')
    expect(formatTimestamp(360_000_000)).toBe('100:00:00,000')
  })

  it('round-trips parsed timestamps', () => {
    expect(formatTimestamp(parseTimestamp('12:34:56,789'))).toBe('12:34:56,789')
  })

  it('rejects negative or non-finite values', () => {
    expect(() => formatTimestamp(-1)).toThrow(TimestampError)
    expect(() => formatTimestamp(Number.NaN)).toThrow(TimestampError)
  })
})

describe('formatShort', () => {
  it('uses mm:ss under an hour', () => {
    expect(formatShort(65_000)).toBe('01:05')
  })

  it('uses h:mm:ss from one hour', () => {
    expect(formatShort(3_723_000)).toBe('1:02:03')
  })

  it('floors partial seconds', () => {
    expect(formatShort(1_999)).toBe('00:01')
  })
})

describe('durationBetween', () => {
  it('returns the millisecond difference', () => {
    expect(durationBetween(1_000, 4_500)).toBe(3_500)
  })

  it('rejects non-finite values', () => {
    expect(() => durationBetween(0, Number.POSITIVE_INFINITY)).toThrow(TimestampError)
  })
})
