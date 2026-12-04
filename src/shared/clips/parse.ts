import { jsonrepair } from 'jsonrepair'

export class ClipParseError extends Error {
  readonly code = 'CLIPS_PARSE_FAILED'

  constructor(
    message: string,
    readonly raw: string
  ) {
    super(message)
    this.name = 'ClipParseError'
  }
}

export interface ParsedClipArray {
  items: unknown[]
  repaired: boolean
  truncated: boolean
  warnings: string[]
  rawJson: string
}

/** Strips markdown fences/prose around the first JSON array. */
export function extractJsonArray(raw: string): string {
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0) {
    throw new ClipParseError('The response did not contain a JSON array.', raw)
  }
  if (end < start) {
    throw new ClipParseError('The response contained an unclosed JSON array.', raw)
  }
  return raw.slice(start, end + 1).trim()
}

/**
 * Parses a clips response. `finishReason === 'length'` means the model was cut off, so
 * a repaired array drops its last (likely incomplete) item.
 */
export function parseClipArray(raw: string, finishReason: string | null): ParsedClipArray {
  const warnings: string[] = []
  const start = raw.indexOf('[')
  if (start < 0) {
    throw new ClipParseError('The response did not contain a JSON array.', raw)
  }
  const end = raw.lastIndexOf(']')
  const originallyClosed = end >= start
  const extracted = (originallyClosed ? raw.slice(start, end + 1) : raw.slice(start)).trim()

  let repaired = false
  let parsed: unknown
  try {
    parsed = JSON.parse(extracted)
  } catch {
    try {
      parsed = JSON.parse(jsonrepair(extracted))
      repaired = true
      warnings.push('Response was not valid JSON; repaired it before validation.')
    } catch (error) {
      throw new ClipParseError(
        `Could not repair the JSON: ${error instanceof Error ? error.message : String(error)}`,
        raw
      )
    }
  }

  if (!Array.isArray(parsed)) {
    throw new ClipParseError('The model returned JSON but not an array.', raw)
  }

  const items = [...parsed]
  const truncated = finishReason === 'length'
  if (truncated && !originallyClosed && items.length > 0) {
    items.pop()
    warnings.push(
      `Response was cut off; ${items.length} complete clip${items.length === 1 ? '' : 's'} kept.`
    )
  } else if (truncated) {
    warnings.push('The model hit its token limit, but the returned array looks complete.')
  }

  return { items, repaired, truncated, warnings, rawJson: extracted }
}
