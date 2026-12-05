import { createTikTokStyleCaptions } from '@remotion/captions'
import type { Word } from '../schemas/transcription'

export type WordWithIndex = Word & { index?: number }

export interface CaptionWord extends Word {
  index: number
}

export interface CaptionPage {
  startMs: number
  endMs: number
  text: string
  words: CaptionWord[]
}

/** Words that overlap the clip, shifted so 0 ms is the clip start. */
export function wordsForClip<T extends Word>(
  words: T[],
  clipStartMs: number,
  clipEndMs: number
): T[] {
  const durationMs = clipEndMs - clipStartMs
  return words
    .filter((word) => word.endMs > clipStartMs && word.startMs < clipEndMs)
    .map((word) => ({
      ...word,
      startMs: Math.max(0, word.startMs - clipStartMs),
      endMs: Math.min(durationMs, word.endMs - clipStartMs)
    }))
    .filter((word) => word.endMs > word.startMs)
}

/** The single caption-timing path shared by the Player and the export render. */
export function wordsForTrim<T extends Word>(
  words: T[],
  clipStartMs: number,
  trimStartMs: number,
  trimEndMs: number
): T[] {
  return wordsForClip(words, trimStartMs - clipStartMs, trimEndMs - clipStartMs)
}

/** Every word except the first gets exactly one leading space. */
export function normalizeCaptionTexts<T extends Word>(words: T[]): T[] {
  return words.map((word, index) => {
    const text = word.text.trim()
    return { ...word, text: index === 0 ? text : ` ${text}` }
  })
}

/** Applies per-word text edits keyed by the word's index inside the clip. */
export function applyCaptionTextOverrides(
  words: WordWithIndex[],
  overrides: Record<string, string>
): WordWithIndex[] {
  const replaced = words.map((word, index) => {
    const key = String(word.index ?? index)
    const override = overrides[key]
    return override === undefined ? word : { ...word, text: override }
  })
  return normalizeCaptionTexts(replaced)
}

function manualPages(words: WordWithIndex[], maxWords: number, combineMs: number): CaptionPage[] {
  const pages: CaptionPage[] = []
  let page: CaptionWord[] = []
  const flush = (): void => {
    if (page.length === 0) return
    pages.push({
      startMs: page[0]!.startMs,
      endMs: page[page.length - 1]!.endMs,
      text: page.map((word) => word.text).join(''),
      words: page
    })
    page = []
  }
  words.forEach((word, index) => {
    const pageStart = page[0]?.startMs ?? word.startMs
    if (page.length >= maxWords || word.startMs - pageStart > combineMs) flush()
    page.push({ ...word, index: word.index ?? index })
  })
  flush()
  return pages
}

/**
 * Uses Remotion's TikTok pager for time grouping, then splits any page that is
 * longer than the preset's word limit. Word indices stay stable for text edits.
 */
export function buildCaptionPages(
  words: WordWithIndex[],
  maxWords: number,
  combineMs: number
): CaptionPage[] {
  if (words.length === 0) return []
  const normalized = normalizeCaptionTexts(words)
  const limit = Math.max(1, Math.floor(maxWords))
  let cursor = 0
  try {
    const { pages } = createTikTokStyleCaptions({
      captions: normalized.map((word) => ({ ...word, timestampMs: null })),
      combineTokensWithinMilliseconds: combineMs,
      breakOnSilenceAfterMilliseconds: Math.max(300, combineMs)
    })
    const totalTokens = pages.reduce((sum, page) => sum + page.tokens.length, 0)
    if (totalTokens !== normalized.length) return manualPages(normalized, limit, combineMs)

    const result: CaptionPage[] = []
    for (const page of pages) {
      for (let start = 0; start < page.tokens.length; start += limit) {
        const chunk = page.tokens.slice(start, start + limit)
        if (chunk.length === 0) continue
        const pageWords: CaptionWord[] = chunk.map((token) => {
          const position = cursor
          cursor += 1
          const source = normalized[position]
          return {
            text: token.text,
            startMs: token.fromMs,
            endMs: token.toMs,
            confidence: source?.confidence ?? null,
            index: source?.index ?? position
          }
        })
        result.push({
          startMs: pageWords[0]!.startMs,
          endMs: pageWords[pageWords.length - 1]!.endMs,
          text: pageWords.map((word) => word.text).join(''),
          words: pageWords
        })
      }
    }
    return result
  } catch {
    return manualPages(normalized, limit, combineMs)
  }
}

export function activeWordIndex(page: CaptionPage, timeMs: number): number {
  for (let index = 0; index < page.words.length; index += 1) {
    const word = page.words[index]!
    if (timeMs >= word.startMs && timeMs < word.endMs) return index
  }
  return page.words.length - 1
}

export function captionPageDurationMs(page: CaptionPage): number {
  return Math.max(1, page.endMs - page.startMs)
}
