import { describe, expect, it } from 'vitest'
import {
  parseAndValidateClips,
  snapClip,
  tokenOverlapRatio,
  validateClipItems
} from '@shared/clips/validate'
import type { Word } from '@shared/schemas/transcription'

const words: Word[] = [
  { text: 'Hello', startMs: 0, endMs: 500, confidence: 1 },
  { text: 'world', startMs: 500, endMs: 1_000, confidence: 1 },
  { text: 'This', startMs: 1_100, endMs: 1_400, confidence: 1 },
  { text: 'is', startMs: 1_400, endMs: 1_600, confidence: 1 },
  { text: 'exact', startMs: 1_600, endMs: 2_000, confidence: 1 },
  { text: 'text.', startMs: 2_000, endMs: 2_500, confidence: 1 }
]

const context = { sourceDurationMs: 300_000, bucket: 'short' as const, words }

function candidate(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    startTime: '00:00:00,000',
    endTime: '00:00:02,500',
    totalDuration: '00:00:02,500',
    topic: 'A topic',
    transcriptionPart: 'Hello world This is exact text.',
    viralityScore: 8,
    valueScore: 9,
    contentType: 'education',
    viewerValue: 'Learn something useful.',
    ...overrides
  }
}

describe('snapClip and overlap ratio', () => {
  it('snaps to word boundaries and extracts exact text', () => {
    const snapped = snapClip(600, 2_300, words)
    expect(snapped).toMatchObject({ startMs: 1_100, endMs: 2_000, snapped: true })
    expect(snapped.exactText).toBe('This is exact')
  })

  it('computes token overlap', () => {
    expect(tokenOverlapRatio('Hello world', 'Hello world')).toBe(1)
    expect(tokenOverlapRatio('hello there', 'hello world')).toBeCloseTo(0.5)
    expect(tokenOverlapRatio('', 'hello')).toBe(0)
  })
})

describe('validateClipItems', () => {
  it('returns a valid nine-key clip with exact transcript text', () => {
    const result = validateClipItems([candidate()], context)
    expect(Object.keys(result.clips[0]!)).toEqual([
      'startTime',
      'endTime',
      'totalDuration',
      'topic',
      'transcriptionPart',
      'viralityScore',
      'valueScore',
      'contentType',
      'viewerValue'
    ])
    expect(result.clips[0]?.transcriptionPart).toBe('Hello world This is exact text.')
    expect(result.metaItems[0]?.original.transcriptionPart).toBe('Hello world This is exact text.')
  })

  it('warns on extra keys, string scores, bad duration and bucket fit', () => {
    const result = validateClipItems(
      [
        candidate({
          viralityScore: '8',
          valueScore: '9',
          totalDuration: '00:00:09,000',
          extra: 'dropped'
        })
      ],
      context
    )
    const warnings = result.metaItems[0]!.warnings.join(' ')
    expect(warnings).toContain('extra')
    expect(warnings).toContain('totalDuration')
    expect(warnings).toContain('short bucket')
    expect(result.clips[0]?.viralityScore).toBe(8)
  })

  it('warns for score ranges and mismatched LLM text', () => {
    const result = validateClipItems(
      [
        candidate({
          viralityScore: 12,
          valueScore: 0,
          transcriptionPart: 'totally different words'
        })
      ],
      context
    )
    const warnings = result.metaItems[0]!.warnings.join(' ')
    expect(warnings).toContain('viralityScore 12')
    expect(warnings).toContain("didn't match")
  })

  it('warns on overlapping clips', () => {
    const result = validateClipItems(
      [candidate(), candidate({ startTime: '00:00:02,000', endTime: '00:00:02,500' })],
      context
    )
    expect(result.metaItems[0]?.warnings.join(' ')).toContain('Overlaps')
    expect(result.metaItems[1]?.warnings.join(' ')).toContain('Overlaps')
  })

  it('accepts an empty array as a valid answer', () => {
    const result = parseAndValidateClips('[]', 'stop', context)
    expect(result.clips).toEqual([])
    expect(result.metaItems).toEqual([])
  })

  it('marks a medium clip up to 15s over the max as info, and more as a warning', () => {
    const medium = { sourceDurationMs: 700_000, bucket: 'medium' as const, words: [] }
    const at612 = validateClipItems(
      [
        candidate({
          startTime: '00:00:00,000',
          endTime: '00:10:12,000',
          totalDuration: '00:10:12,000'
        })
      ],
      medium
    )
    expect(at612.metaItems[0]?.warnings.join(' ')).toContain('Info: Duration 612s')
    const at620 = validateClipItems(
      [
        candidate({
          startTime: '00:00:00,000',
          endTime: '00:10:20,000',
          totalDuration: '00:10:20,000'
        })
      ],
      medium
    )
    expect(at620.metaItems[0]?.warnings.join(' ')).toContain('outside the medium bucket')
  })

  it('drops schema-invalid items and allows an empty result', () => {
    const empty = validateClipItems([{ nope: true }], context)
    expect(empty.clips).toHaveLength(0)
    expect(empty.parseErrors.length).toBe(1)
    const result = validateClipItems(
      [candidate(), { nope: true }, candidate({ startTime: 'bad', endTime: 'also bad' })],
      context
    )
    expect(result.clips).toHaveLength(1)
    expect(result.parseErrors.length).toBe(2)
  })
})
