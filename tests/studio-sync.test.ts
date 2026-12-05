import { describe, expect, it } from 'vitest'
import { chooseVideoSource, chromiumPlayable, trimBeforeFrames } from '@shared/studio/sync'
import { wordsForTrim } from '@shared/studio/captions'

describe('video source selection', () => {
  it('recognises Chromium-playable codecs', () => {
    expect(chromiumPlayable('h264')).toBe(true)
    expect(chromiumPlayable('VP9')).toBe(true)
    expect(chromiumPlayable('hevc')).toBe(false)
    expect(chromiumPlayable(null)).toBe(false)
  })

  it('prefers the original source with an exact trim', () => {
    const choice = chooseVideoSource({
      sourceUrl: 'source.mp4',
      sourceCodec: 'h264',
      cutUrl: 'cut.mp4',
      cutStartMs: 1_000,
      cutMode: 'copy',
      clipStartMs: 2_000
    })
    expect(choice).toEqual({ videoSrc: 'source.mp4', cutStartMs: 0, fromSource: true })
    expect(trimBeforeFrames(2_000, choice.cutStartMs, 30)).toBe(60)
  })

  it('uses a re-encoded fallback cut at zero offset', () => {
    const choice = chooseVideoSource({
      sourceUrl: 'source.mkv',
      sourceCodec: 'hevc',
      cutUrl: 'cut.mp4',
      cutStartMs: 2_000,
      cutMode: 'reencode',
      clipStartMs: 2_000
    })
    expect(choice).toEqual({ videoSrc: 'cut.mp4', cutStartMs: 2_000, fromSource: false })
    expect(trimBeforeFrames(2_000, choice.cutStartMs, 30)).toBe(0)
  })

  it('falls back to a stream-copy cut when there is no source', () => {
    const choice = chooseVideoSource({
      sourceUrl: null,
      sourceCodec: 'h264',
      cutUrl: 'cut.mp4',
      cutStartMs: 500,
      cutMode: 'copy',
      clipStartMs: 2_000
    })
    expect(choice).toEqual({ videoSrc: 'cut.mp4', cutStartMs: 500, fromSource: false })
    expect(trimBeforeFrames(2_000, choice.cutStartMs, 30)).toBe(45)
  })

  it('throws when nothing can be played', () => {
    expect(() =>
      chooseVideoSource({
        sourceUrl: null,
        sourceCodec: 'hevc',
        cutUrl: null,
        cutStartMs: 0,
        cutMode: null,
        clipStartMs: 0
      })
    ).toThrow('No video source')
  })
})

describe('caption timing relative to the clip', () => {
  const words = [
    { index: 0, startMs: 200, endMs: 500, text: 'before', confidence: 1 },
    { index: 1, startMs: 700, endMs: 1_000, text: 'first', confidence: 1 },
    { index: 2, startMs: 1_000, endMs: 1_300, text: 'second', confidence: 1 },
    { index: 3, startMs: 3_000, endMs: 3_400, text: 'after', confidence: 1 }
  ]

  it('keeps the same offset for Player and export trims', () => {
    const trimmed = wordsForTrim(words, 2_000, 2_000, 4_000)
    expect(trimmed.map((word) => word.startMs)).toEqual([200, 700, 1_000])
    expect(trimmed.map((word) => word.text)).toEqual(['before', 'first', 'second'])
  })

  it('handles a trim that starts after the clip start', () => {
    const trimmed = wordsForTrim(words, 2_000, 2_500, 4_000)
    expect(trimmed.map((word) => word.startMs)).toEqual([200, 500])
  })
})
