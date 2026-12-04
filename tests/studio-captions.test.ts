import { describe, expect, it } from 'vitest'
import type { Word } from '@shared/schemas/transcription'
import {
  activeWordIndex,
  applyCaptionTextOverrides,
  buildCaptionPages,
  normalizeCaptionTexts,
  wordsForClip
} from '@shared/studio/captions'

const words: Word[] = [
  { text: 'Hello', startMs: 0, endMs: 500, confidence: 1 },
  { text: 'world', startMs: 500, endMs: 1_000, confidence: 1 },
  { text: 'again', startMs: 2_000, endMs: 2_500, confidence: 1 },
  { text: 'later', startMs: 4_000, endMs: 4_500, confidence: 1 }
]

describe('clip words', () => {
  it('filters to the clip and shifts times to zero', () => {
    expect(wordsForClip(words, 500, 3_000)).toEqual([
      { text: 'world', startMs: 0, endMs: 500, confidence: 1 },
      { text: 'again', startMs: 1_500, endMs: 2_000, confidence: 1 }
    ])
  })

  it('drops words whose visible span collapses at the boundary', () => {
    expect(wordsForClip(words, 500, 2_500).map((word) => word.text)).toEqual(['world', 'again'])
    expect(wordsForClip(words, 4_500, 5_000)).toEqual([])
  })

  it('normalizes spacing so every word except the first starts with one space', () => {
    const normalized = normalizeCaptionTexts([
      { text: ' Hello', startMs: 0, endMs: 100, confidence: null },
      { text: 'world ', startMs: 100, endMs: 200, confidence: null },
      { text: '  again', startMs: 200, endMs: 300, confidence: null }
    ])
    expect(normalized.map((word) => word.text)).toEqual(['Hello', ' world', ' again'])
  })

  it('applies text overrides by word index and re-normalizes spacing', () => {
    const edited = applyCaptionTextOverrides(words, {
      '1': 'there',
      '3': ' later'
    })
    expect(edited.map((word) => word.text)).toEqual(['Hello', ' there', ' again', ' later'])
  })
})

describe('caption pages', () => {
  it('splits long TikTok pages by the preset word limit and keeps word indices', () => {
    const pages = buildCaptionPages(words, 2, 5_000)
    expect(pages).toHaveLength(2)
    expect(pages[0]!.words.map((word) => word.index)).toEqual([0, 1])
    expect(pages[0]!.words.map((word) => word.text)).toEqual(['Hello', ' world'])
    expect(pages[1]!.words.map((word) => word.index)).toEqual([2, 3])
    expect(pages[0]!.endMs).toBe(1_000)
    expect(pages[1]!.startMs).toBe(2_000)
    expect(pages[1]!.endMs).toBe(4_500)
  })

  it('starts a new page when the combine window is exceeded', () => {
    const pages = buildCaptionPages(words, 10, 1_000)
    expect(pages).toHaveLength(3)
    expect(pages.map((page) => page.text)).toEqual(['Hello world', 'again', 'later'])
  })

  it('finds the active word, including gaps after the last word', () => {
    const pages = buildCaptionPages(words, 4, 5_000)
    expect(activeWordIndex(pages[0]!, 300)).toBe(0)
    expect(activeWordIndex(pages[0]!, 700)).toBe(1)
    expect(activeWordIndex(pages[0]!, 3_000)).toBe(3)
  })

  it('returns no pages for an empty clip', () => {
    expect(buildCaptionPages([], 4, 1_000)).toEqual([])
  })
})
