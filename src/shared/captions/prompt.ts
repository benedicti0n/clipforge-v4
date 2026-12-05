import type { CaptionsOptions } from './schema'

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
