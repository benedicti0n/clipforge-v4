import { formatShort } from './time'
import type { Segment, Word } from './schemas/transcription'
import type { SrtEntry } from './srt'

export const SEGMENT_MAX_MS = 7_000
export const SEGMENT_MAX_WORDS = 20
export const SEGMENT_PAUSE_MS = 700

function wordText(word: Word): string {
  return word.text.trim()
}

function endsSentence(text: string): boolean {
  return /[.!?]["')\]]?$/.test(text)
}

function joinWords(words: Word[]): string {
  return words
    .map(wordText)
    .filter(Boolean)
    .join(' ')
    .replace(/\s+([,.;:!?%)\]])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Groups word-level captions into display/SRT lines. A line ends at sentence punctuation,
 * a pause over 700 ms, 7 seconds of speech, or 20 words.
 */
export function groupWordsIntoSegments(words: Word[]): Segment[] {
  const segments: Segment[] = []
  let current: Word[] = []
  let startMs = 0

  const flush = (): void => {
    if (current.length === 0) return
    const endMs = current[current.length - 1]?.endMs ?? startMs
    const text = joinWords(current)
    if (text) {
      segments.push({ index: segments.length + 1, startMs, endMs, text })
    }
    current = []
  }

  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]!
    const text = wordText(word)
    if (!text) continue
    if (current.length === 0) startMs = word.startMs
    current.push(word)

    const next = words[index + 1]
    const duration = word.endMs - startMs
    const pause = next ? next.startMs - word.endMs : Number.POSITIVE_INFINITY

    if (
      endsSentence(text) ||
      pause > SEGMENT_PAUSE_MS ||
      duration >= SEGMENT_MAX_MS ||
      current.length >= SEGMENT_MAX_WORDS
    ) {
      flush()
    }
  }
  flush()
  return segments
}

/**
 * Fixes overlapping SRT timings in place (clamped) and returns warnings.
 * Timestamps outside the source duration by more than 2 seconds warn but do not fail.
 */
export function normalizeSrtEntries(
  entries: SrtEntry[],
  sourceDurationMs: number
): { entries: SrtEntry[]; warnings: string[] } {
  const warnings: string[] = []
  let previousEnd = 0
  const normalized = entries.map((entry) => {
    let { startMs, endMs } = entry
    if (startMs < previousEnd) {
      warnings.push(
        `Line ${entry.index} overlapped the previous line; start moved from ${startMs} to ${previousEnd} ms.`
      )
      startMs = previousEnd
    }
    if (endMs < startMs) endMs = startMs
    if (sourceDurationMs > 0 && endMs > sourceDurationMs + 2_000) {
      warnings.push(`Line ${entry.index} extends past the source duration by more than 2 seconds.`)
    }
    previousEnd = endMs
    return { ...entry, startMs, endMs }
  })
  return { entries: normalized, warnings }
}

/**
 * Approximates word timing from SRT lines by spreading each line's duration across its
 * words weighted by character length.
 */
export function approximateWordsFromSrt(entries: SrtEntry[]): Word[] {
  const words: Word[] = []
  for (const entry of entries) {
    const parts = entry.text.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) continue
    const weights = parts.map((part) => Math.max(1, part.length))
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
    const duration = Math.max(0, entry.endMs - entry.startMs)
    let cursor = entry.startMs

    parts.forEach((part, index) => {
      const share =
        index === parts.length - 1
          ? entry.endMs - cursor
          : (duration * weights[index]!) / totalWeight
      const end = Math.min(entry.endMs, Math.round(cursor + share))
      words.push({
        text: part,
        startMs: cursor,
        endMs: Math.max(cursor, end),
        confidence: null
      })
      cursor = Math.max(cursor, end)
    })
  }
  return words
}

export function segmentLine(segment: Segment): string {
  return `[${formatShort(segment.startMs)}–${formatShort(segment.endMs)}] ${segment.text}`
}

export function segmentsToTxt(segments: Segment[]): string {
  return segments.map(segmentLine).join('\n') + (segments.length > 0 ? '\n' : '')
}

export function segmentsToSrtEntries(segments: Segment[]): SrtEntry[] {
  return segments.map((segment) => ({
    index: segment.index,
    startMs: segment.startMs,
    endMs: segment.endMs,
    text: segment.text
  }))
}

export function srtEntriesToSegments(entries: SrtEntry[]): Segment[] {
  return entries.map((entry, index) => ({
    index: index + 1,
    startMs: entry.startMs,
    endMs: entry.endMs,
    text: entry.text
  }))
}
