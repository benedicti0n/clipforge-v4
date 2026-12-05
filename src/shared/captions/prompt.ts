import { jsonrepair } from 'jsonrepair'
import { CaptionsPlatformsSchema, type CaptionsOptions, type CaptionsPlatforms } from './schema'

export function fillCaptionsPrompt(
  template: string,
  variables: {
    language: string
    tone: string
    emojiRule: string
    ctaRule: string
    hashtagCount: number
    platforms: string
    extraInstructions: string
  }
): string {
  return template
    .replaceAll('{{language}}', variables.language)
    .replaceAll('{{tone}}', variables.tone)
    .replaceAll('{{emojiRule}}', variables.emojiRule)
    .replaceAll('{{ctaRule}}', variables.ctaRule)
    .replaceAll('{{hashtagCount}}', String(variables.hashtagCount))
    .replaceAll('{{platforms}}', variables.platforms)
    .replaceAll('{{extraInstructions}}', variables.extraInstructions)
}

export function truncateTranscript(text: string, max = 12_000, head = 8_000, tail = 3_000): string {
  if (text.length <= max) return text
  return `${text.slice(0, head)}\n[…]\n${text.slice(-tail)}`
}

export function optionsPromptVars(options: CaptionsOptions): {
  language: string
  tone: string
  emojiRule: string
  ctaRule: string
  hashtagCount: number
  platforms: string
  extraInstructions: string
} {
  return {
    language: options.language,
    tone: options.tone,
    emojiRule:
      options.emojis === 'none'
        ? 'No emojis at all.'
        : 'At most 2 emojis per caption, only where natural.',
    ctaRule: options.cta
      ? 'End with a natural call to action to follow or watch the full episode.'
      : 'Do not add a call to action.',
    hashtagCount: options.hashtagCount,
    platforms: options.platforms.join(', '),
    extraInstructions: options.extraInstructions.trim()
      ? `Extra instructions: ${options.extraInstructions.trim()}`
      : ''
  }
}

export function captionsJsonSchema(platforms: string[]): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  for (const platform of platforms) {
    if (platform === 'youtube') {
      properties.youtube = {
        type: 'object',
        properties: { title: { type: 'string' }, description: { type: 'string' } },
        required: ['title', 'description'],
        additionalProperties: false
      }
    } else if (platform === 'instagram' || platform === 'tiktok') {
      properties[platform] = {
        type: 'object',
        properties: {
          caption: { type: 'string' },
          hashtags: { type: 'array', items: { type: 'string' } }
        },
        required: ['caption', 'hashtags'],
        additionalProperties: false
      }
    } else {
      properties[platform] = {
        type: 'object',
        properties: { post: { type: 'string' } },
        required: ['post'],
        additionalProperties: false
      }
    }
  }
  return {
    type: 'object',
    properties,
    required: platforms,
    additionalProperties: false
  }
}

export function parseCaptionsObject(raw: string): CaptionsPlatforms {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('The response did not contain a JSON object.')
  const extracted = raw.slice(start, end + 1)
  let parsed: unknown
  try {
    parsed = JSON.parse(extracted)
  } catch {
    parsed = JSON.parse(jsonrepair(extracted))
  }
  return CaptionsPlatformsSchema.parse(parsed)
}
