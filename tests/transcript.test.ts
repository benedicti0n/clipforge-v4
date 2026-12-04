import { describe, expect, it } from 'vitest'
import {
  approximateWordsFromSrt,
  groupWordsIntoSegments,
  normalizeSrtEntries,
  segmentLine,
  segmentsToSrtEntries,
  segmentsToTxt,
  srtEntriesToSegments
} from '@shared/transcript'
import { parseSrt, serializeSrt } from '@shared/srt'
import type { Word } from '@shared/schemas/transcription'

function word(text: string, startMs: number, endMs: number): Word {
  return { text, startMs, endMs, confidence: 0.9 }
}

describe('groupWordsIntoSegments', () => {
  it('returns an empty array for no words', () => {
    expect(groupWordsIntoSegments([])).toEqual([])
  })

  it('splits on sentence punctuation and joins punctuation cleanly', () => {
    const segments = groupWordsIntoSegments([
      word('Hello', 0, 300),
      word('world', 300, 600),
      word('.', 600, 650),
      word('Next', 700, 1_000),
      word('line', 1_000, 1_200)
    ])
    expect(segments).toEqual([
      { index: 1, startMs: 0, endMs: 650, text: 'Hello world.' },
      { index: 2, startMs: 700, endMs: 1_200, text: 'Next line' }
    ])
  })

  it('splits when the pause is over 700 ms', () => {
    const segments = groupWordsIntoSegments([word('one', 0, 400), word('two', 1_200, 1_600)])
    expect(segments).toHaveLength(2)
  })

  it('splits at 20 words and at 7 seconds', () => {
    const twenty = Array.from({ length: 25 }, (_, index) =>
      word(`w${index}`, index * 200, index * 200 + 180)
    )
    const segments = groupWordsIntoSegments(twenty)
    expect(segments.length).toBeGreaterThanOrEqual(2)
    expect(segments[0]?.text.split(' ')).toHaveLength(20)

    const slow = Array.from({ length: 4 }, (_, index) =>
      word(`s${index}`, index * 2_500, index * 2_500 + 2_000)
    )
    expect(groupWordsIntoSegments(slow).length).toBeGreaterThanOrEqual(2)
  })

  it('handles 5,000 words quickly', () => {
    const many = Array.from({ length: 5_000 }, (_, index) =>
      word(`word${index}`, index * 300, index * 300 + 250)
    )
    const started = performance.now()
    const segments = groupWordsIntoSegments(many)
    expect(segments.length).toBeGreaterThan(200)
    expect(performance.now() - started).toBeLessThan(250)
  })
})

describe('SRT approximation and validation', () => {
  it('spreads line duration across words weighted by length', () => {
    const words = approximateWordsFromSrt([
      { index: 1, startMs: 1_000, endMs: 2_000, text: 'short extraordinarily' }
    ])
    expect(words).toHaveLength(2)
    expect(words[0]?.startMs).toBe(1_000)
    expect(words[1]?.endMs).toBe(2_000)
    expect((words[0]?.endMs ?? 0) - 1_000).toBeLessThan(
      (words[1]?.endMs ?? 0) - (words[1]?.startMs ?? 0)
    )
  })

  it('normalizes overlaps and warns about duration overruns', () => {
    const result = normalizeSrtEntries(
      [
        { index: 1, startMs: 0, endMs: 5_000, text: 'one' },
        { index: 2, startMs: 4_000, endMs: 6_000, text: 'two' },
        { index: 3, startMs: 60_000, endMs: 70_000, text: 'far' }
      ],
      10_000
    )
    expect(result.entries[1]?.startMs).toBe(5_000)
    expect(result.warnings.length).toBeGreaterThanOrEqual(2)
  })
})

describe('transcript writers', () => {
  const segments = [
    { index: 1, startMs: 0, endMs: 6_000, text: 'Hello world.' },
    { index: 2, startMs: 65_000, endMs: 70_000, text: 'Second line.' }
  ]

  it('formats the timestamped TXT lines used by the UI', () => {
    expect(segmentsToTxt(segments)).toBe('[00:00–00:06] Hello world.\n[01:05–01:10] Second line.\n')
    expect(segmentLine(segments[1]!)).toBe('[01:05–01:10] Second line.')
  })

  it('writes SRT that parses back to the same entries', () => {
    const entries = segmentsToSrtEntries(segments)
    const text = serializeSrt(entries)
    expect(parseSrt(text)).toEqual(entries)
    expect(srtEntriesToSegments(entries)).toEqual(segments)
  })
})
