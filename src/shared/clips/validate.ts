import type { Word } from '../schemas/transcription'
import {
  ClipInputSchema,
  ClipContractSchema,
  type ClipContract,
  type ClipsMetaItem,
  type PromptBucket
} from './schema'
import { parseClipArray } from './parse'
import { formatTimestamp, parseTimestamp } from '../time'

export const CONTRACT_KEYS = [
  'startTime',
  'endTime',
  'totalDuration',
  'topic',
  'transcriptionPart',
  'viralityScore',
  'valueScore',
  'contentType',
  'viewerValue'
] as const

export interface ClipValidationContext {
  sourceDurationMs: number
  bucket: PromptBucket
  words: Word[]
}

export interface ClipValidationResult {
  clips: ClipContract[]
  metaItems: ClipsMetaItem[]
  warnings: string[]
  parseErrors: string[]
}

export class ClipValidationError extends Error {
  readonly code = 'CLIPS_VALIDATION_FAILED'

  constructor(
    message: string,
    readonly errors: string[],
    readonly raw: string
  ) {
    super(message)
    this.name = 'ClipValidationError'
  }
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}']+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

/** Multiset token-overlap ratio of the LLM text against the exact transcript text. */
export function tokenOverlapRatio(left: string, right: string): number {
  const leftTokens = tokens(left)
  if (leftTokens.length === 0) return 0
  const counts = new Map<string, number>()
  for (const token of tokens(right)) counts.set(token, (counts.get(token) ?? 0) + 1)
  let matched = 0
  for (const token of leftTokens) {
    const count = counts.get(token) ?? 0
    if (count > 0) {
      matched += 1
      counts.set(token, count - 1)
    }
  }
  return matched / leftTokens.length
}

function joinWords(words: Word[]): string {
  return words
    .map((word) => word.text.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+([,.;:!?%)\]])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function snapClip(
  startMs: number,
  endMs: number,
  words: Word[]
): { startMs: number; endMs: number; exactText: string; snapped: boolean } {
  if (words.length === 0) {
    return { startMs, endMs, exactText: '', snapped: false }
  }

  const startCandidate = words.find(
    (word) => word.startMs >= startMs && word.startMs - startMs <= 1_500
  )
  let snappedStart = startCandidate?.startMs ?? startMs
  let snappedEnd = endMs
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const word = words[index]!
    if (word.endMs <= endMs && endMs - word.endMs <= 1_500) {
      snappedEnd = word.endMs
      break
    }
  }
  if (snappedEnd <= snappedStart) {
    snappedStart = startMs
    snappedEnd = endMs
  }

  let selected = words.filter((word) => word.startMs >= snappedStart && word.endMs <= snappedEnd)
  if (selected.length === 0) {
    selected = words.filter((word) => word.startMs < snappedEnd && word.endMs > snappedStart)
  }
  return {
    startMs: snappedStart,
    endMs: snappedEnd,
    exactText: joinWords(selected),
    snapped: snappedStart !== startMs || snappedEnd !== endMs
  }
}

function bucketWarning(durationMs: number, bucket: PromptBucket): string | null {
  const tolerance = 10_000
  if (
    bucket === 'short' &&
    (durationMs < 120_000 - tolerance || durationMs > 300_000 + tolerance)
  ) {
    return `Duration ${Math.round(durationMs / 1000)}s is outside the short bucket (2–5 min).`
  }
  if (bucket === 'medium') {
    if (durationMs < 300_000 - tolerance) {
      return `Duration ${Math.round(durationMs / 1000)}s is outside the medium bucket (5–10 min).`
    }
    if (durationMs > 600_000 + 15_000) {
      return `Duration ${Math.round(durationMs / 1000)}s is outside the medium bucket (5–10 min).`
    }
    if (durationMs > 600_000) {
      return `Info: Duration ${Math.round(durationMs / 1000)}s is ${Math.round(
        (durationMs - 600_000) / 1000
      )}s over the medium maximum; kept.`
    }
  }
  if (bucket === 'long' && durationMs < 600_000 - tolerance) {
    return `Duration ${Math.round(durationMs / 1000)}s is shorter than the long bucket (10+ min).`
  }
  return null
}

export function validateClipItems(
  items: unknown[],
  context: ClipValidationContext
): ClipValidationResult {
  const clips: ClipContract[] = []
  const metaItems: ClipsMetaItem[] = []
  const runWarnings: string[] = []
  const errors: string[] = []

  items.forEach((raw, index) => {
    const parsed = ClipInputSchema.safeParse(raw)
    if (!parsed.success) {
      errors.push(
        `Clip ${index + 1}: ${parsed.error.issues
          .map((issue) => `${issue.path.join('.') || 'value'}: ${issue.message}`)
          .join('; ')}`
      )
      return
    }
    const input = parsed.data
    const warnings: string[] = []
    const extraKeys = Object.keys(input).filter(
      (key) => !(CONTRACT_KEYS as readonly string[]).includes(key)
    )
    if (extraKeys.length > 0) {
      warnings.push(`Dropped extra keys: ${extraKeys.join(', ')}`)
    }

    let startMs: number
    let endMs: number
    try {
      startMs = parseTimestamp(input.startTime)
      endMs = parseTimestamp(input.endTime)
    } catch (error) {
      errors.push(`Clip ${index + 1}: ${error instanceof Error ? error.message : String(error)}`)
      return
    }
    if (startMs >= endMs) {
      errors.push(`Clip ${index + 1}: startTime must be before endTime.`)
      return
    }

    const rawVirality = Number(input.viralityScore)
    const rawValue = Number(input.valueScore)
    if (!Number.isFinite(rawVirality) || !Number.isFinite(rawValue)) {
      errors.push(`Clip ${index + 1}: scores must be numbers.`)
      return
    }
    if (!Number.isInteger(rawVirality) || !Number.isInteger(rawValue)) {
      warnings.push('Scores were not integers.')
    }
    if (rawVirality < 1 || rawVirality > 10) {
      warnings.push(`viralityScore ${rawVirality} is outside 1–10.`)
    }
    if (rawValue < 1 || rawValue > 10) {
      warnings.push(`valueScore ${rawValue} is outside 1–10.`)
    }

    const originalDuration = endMs - startMs
    let totalDuration = originalDuration
    try {
      const declared = parseTimestamp(input.totalDuration)
      if (Math.abs(declared - originalDuration) > 1_000) {
        warnings.push(
          `totalDuration ${input.totalDuration} did not match; recomputed to ${formatTimestamp(
            originalDuration
          )}.`
        )
      }
    } catch {
      warnings.push('totalDuration was invalid; recomputed.')
    }

    if (endMs > context.sourceDurationMs) {
      warnings.push('Clip extends past the source duration.')
    }
    const bucketNote = bucketWarning(originalDuration, context.bucket)
    if (bucketNote) warnings.push(bucketNote)

    const snapped = snapClip(startMs, endMs, context.words)
    if (snapped.snapped) {
      startMs = snapped.startMs
      endMs = snapped.endMs
      totalDuration = endMs - startMs
    }
    if (!snapped.exactText) {
      warnings.push('No word-level transcript text was available for this range.')
    }
    const ratio = snapped.exactText
      ? tokenOverlapRatio(input.transcriptionPart, snapped.exactText)
      : 1
    if (snapped.exactText && ratio < 0.6) {
      warnings.push(
        `LLM text didn't match the transcript (possibly wrong timestamps; overlap ${(
          ratio * 100
        ).toFixed(0)}%).`
      )
    }
    const clip: ClipContract = {
      startTime: formatTimestamp(startMs),
      endTime: formatTimestamp(endMs),
      totalDuration: formatTimestamp(totalDuration),
      topic: input.topic,
      transcriptionPart: snapped.exactText || input.transcriptionPart,
      viralityScore: Math.round(rawVirality),
      valueScore: Math.round(rawValue),
      contentType: input.contentType,
      viewerValue: input.viewerValue
    }
    const contract = ClipContractSchema.safeParse(clip)
    if (!contract.success) {
      errors.push(`Clip ${index + 1}: ${contract.error.message}`)
      return
    }

    clips.push(contract.data)
    metaItems.push({
      id: `clip-${clips.length}`,
      index: clips.length - 1,
      selected: true,
      warnings,
      original: {
        startTime: input.startTime,
        endTime: input.endTime,
        transcriptionPart: input.transcriptionPart
      }
    })
  })

  for (let a = 0; a < clips.length; a += 1) {
    for (let b = a + 1; b < clips.length; b += 1) {
      const left = clips[a]!
      const right = clips[b]!
      const leftStart = parseTimestamp(left.startTime)
      const leftEnd = parseTimestamp(left.endTime)
      const rightStart = parseTimestamp(right.startTime)
      const rightEnd = parseTimestamp(right.endTime)
      if (Math.max(leftStart, rightStart) < Math.min(leftEnd, rightEnd)) {
        metaItems[a]?.warnings.push(`Overlaps clip ${b + 1}.`)
        metaItems[b]?.warnings.push(`Overlaps clip ${a + 1}.`)
      }
    }
  }

  return { clips, metaItems, warnings: runWarnings, parseErrors: errors }
}

export function parseAndValidateClips(
  raw: string,
  finishReason: string | null,
  context: ClipValidationContext
): ClipValidationResult {
  const parsed = parseClipArray(raw, finishReason)
  const validated = validateClipItems(parsed.items, context)
  validated.warnings.unshift(...parsed.warnings)
  return validated
}
