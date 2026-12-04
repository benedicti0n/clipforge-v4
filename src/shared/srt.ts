import { formatTimestamp, parseTimestamp, TimestampError } from './time'

export const SRT_ERROR_CODE = 'INVALID_SRT' as const

export class SrtParseError extends Error {
  readonly code = SRT_ERROR_CODE

  constructor(message: string) {
    super(message)
    this.name = 'SrtParseError'
  }
}

export interface SrtEntry {
  index: number
  startMs: number
  endMs: number
  text: string
}

const TIMESTAMP_SOURCE = '(?:\\d{1,3}:)?\\d{2}:\\d{2}[,.]\\d{3}'
const TIMING_RE = new RegExp(`^(${TIMESTAMP_SOURCE})\\s*-->\\s*(${TIMESTAMP_SOURCE})(?:\\s+.*)?$`)
const INDEX_RE = /^\d+$/

function normalizeNewlines(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

/**
 * Parses SRT text. Tolerates a UTF-8 BOM, CRLF line endings, missing index lines,
 * extra blank lines and cue settings after the end timestamp.
 */
export function parseSrt(text: string): SrtEntry[] {
  if (typeof text !== 'string') {
    throw new SrtParseError('parseSrt: expected a string')
  }

  const blocks = normalizeNewlines(text)
    .split(/\n{2,}/)
    .map((block) => block.replace(/^\n+|\n+$/g, ''))
    .filter((block) => block.trim().length > 0)

  const entries: SrtEntry[] = []

  for (const [blockPosition, block] of blocks.entries()) {
    const lines = block.split('\n')
    const first = (lines[0] ?? '').trim()
    let index = entries.length + 1
    let timingLinePosition = 0

    if (INDEX_RE.test(first)) {
      index = Number(first)
      timingLinePosition = 1
    } else if (!first.includes('-->')) {
      throw new SrtParseError(
        `parseSrt: block ${blockPosition + 1} does not start with an index or timestamp`
      )
    }

    const timingLine = (lines[timingLinePosition] ?? '').trim()
    const timing = TIMING_RE.exec(timingLine)
    if (!timing) {
      throw new SrtParseError(
        `parseSrt: block ${blockPosition + 1} has an invalid timing line: "${timingLine}"`
      )
    }

    let startMs: number
    let endMs: number
    try {
      startMs = parseTimestamp(timing[1] ?? '')
      endMs = parseTimestamp(timing[2] ?? '')
    } catch (error) {
      const message = error instanceof TimestampError ? error.message : String(error)
      throw new SrtParseError(`parseSrt: block ${blockPosition + 1}: ${message}`)
    }

    if (startMs > endMs) {
      throw new SrtParseError(
        `parseSrt: block ${blockPosition + 1} starts after it ends (${timing[1]} --> ${timing[2]})`
      )
    }

    const textLines = lines
      .slice(timingLinePosition + 1)
      .join('\n')
      .trim()
    entries.push({ index, startMs, endMs, text: textLines })
  }

  return entries
}

/** Serializes entries to SRT using `\n` line endings and a trailing blank line. */
export function serializeSrt(entries: readonly SrtEntry[]): string {
  if (!Array.isArray(entries)) {
    throw new SrtParseError('serializeSrt: expected an array of entries')
  }

  return entries
    .map((entry, position) => {
      const index = entry.index > 0 ? entry.index : position + 1
      return `${index}\n${formatTimestamp(entry.startMs)} --> ${formatTimestamp(
        entry.endMs
      )}\n${entry.text.trim()}`
    })
    .join('\n\n')
    .concat(entries.length > 0 ? '\n' : '')
}
