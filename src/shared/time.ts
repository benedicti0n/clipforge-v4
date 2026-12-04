export const TIME_ERROR_CODE = 'INVALID_TIMESTAMP' as const

/** Typed error thrown for malformed timestamps. */
export class TimestampError extends Error {
  readonly code = TIME_ERROR_CODE

  constructor(message: string) {
    super(message)
    this.name = 'TimestampError'
  }
}

/** Matches `HH:MM:SS,mmm`, `HH:MM:SS.mmm` and `MM:SS,mmm` / `MM:SS.mmm`. */
const TIMESTAMP_RE = /^(?:(\d{1,3}):)?(\d{2}):(\d{2})[,.](\d{3})$/

function assertNonNegativeMs(ms: number, fn: string): void {
  if (!Number.isFinite(ms) || ms < 0) {
    throw new TimestampError(`${fn}: expected a finite, non-negative millisecond value, got ${ms}`)
  }
}

/**
 * Parses a subtitle timestamp into milliseconds.
 * Accepts `HH:MM:SS,mmm`, `HH:MM:SS.mmm`, `MM:SS,mmm` and `MM:SS.mmm`.
 */
export function parseTimestamp(value: string): number {
  if (typeof value !== 'string') {
    throw new TimestampError('parseTimestamp: expected a string')
  }
  const input = value.trim()
  const match = TIMESTAMP_RE.exec(input)
  if (!match) {
    throw new TimestampError(
      `parseTimestamp: "${value}" is not a valid timestamp (expected HH:MM:SS,mmm)`
    )
  }
  const hours = match[1] === undefined ? 0 : Number(match[1])
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const millis = Number(match[4])

  if (minutes > 59 || seconds > 59) {
    throw new TimestampError(`parseTimestamp: "${value}" has out-of-range minutes or seconds`)
  }

  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis
}

/** Formats milliseconds as `HH:MM:SS,mmm` (the SRT form). */
export function formatTimestamp(ms: number): string {
  assertNonNegativeMs(ms, 'formatTimestamp')
  const total = Math.floor(ms)
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor((total % 3_600_000) / 60_000)
  const seconds = Math.floor((total % 60_000) / 1000)
  const millis = total % 1000
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')},${String(millis).padStart(3, '0')}`
}

/** Formats milliseconds as `mm:ss`, or `h:mm:ss` once the duration reaches an hour. */
export function formatShort(ms: number): string {
  assertNonNegativeMs(ms, 'formatShort')
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

/** Duration from `a` to `b`, in milliseconds. */
export function durationBetween(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new TimestampError('durationBetween: expected finite millisecond values')
  }
  return b - a
}
