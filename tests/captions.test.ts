import { describe, expect, it } from 'vitest'
import {
  captionsJsonSchema,
  fillCaptionsPrompt,
  optionsPromptVars,
  parseCaptionsObject,
  truncateTranscript
} from '@shared/captions/prompt'
import {
  applySafeFixes,
  captionsMarkdown,
  humanizerViolations,
  platformClipboardText
} from '@shared/captions/humanizer'
import type { CaptionsOptions, CaptionsPlatforms } from '@shared/captions/schema'
import { exportBitrateFor } from '@shared/export'
import { captionFontPx } from '@shared/studio/player'

const options: CaptionsOptions = {
  platforms: ['youtube', 'instagram', 'tiktok', 'linkedin', 'x'],
  tone: 'casual',
  hashtagCount: 2,
  cta: true,
  emojis: 'light',
  language: 'English',
  extraInstructions: ''
}

describe('captions prompt', () => {
  it('fills prompt variables and describes options', () => {
    const vars = optionsPromptVars(options)
    expect(
      fillCaptionsPrompt(
        '{{language}}|{{tone}}|{{hashtagCount}}|{{platforms}}|{{ctaRule}}|{{emojiRule}}|{{extraInstructions}}',
        vars
      )
    ).toContain('English|casual|2|youtube, instagram, tiktok, linkedin, x|')
    expect(vars.ctaRule).toContain('call to action')
    expect(vars.emojiRule).toContain('2 emojis')
  })

  it('truncates long transcripts to head and tail', () => {
    const text = `${'a'.repeat(9_000)}${'b'.repeat(5_000)}`
    const cut = truncateTranscript(text)
    expect(cut.length).toBeLessThan(12_000)
    expect(cut).toContain('[…]')
    expect(cut.startsWith('a'.repeat(100))).toBe(true)
    expect(cut.endsWith('b'.repeat(100))).toBe(true)
  })

  it('builds a strict object schema for the requested platforms', () => {
    const schema = captionsJsonSchema(['youtube', 'x']) as {
      type: string
      required: string[]
      additionalProperties: boolean
      properties: Record<string, unknown>
    }
    expect(schema.type).toBe('object')
    expect(schema.required).toEqual(['youtube', 'x'])
    expect(schema.additionalProperties).toBe(false)
    expect(schema.properties.youtube).toBeTruthy()
  })

  it('parses fenced and repaired objects', () => {
    const clean = parseCaptionsObject('```json\n{"x":{"post":"Hello"}}\n```')
    expect(clean.x?.post).toBe('Hello')
    const repaired = parseCaptionsObject('{"x":{"post":"Hello",}}')
    expect(repaired.x?.post).toBe('Hello')
    expect(() => parseCaptionsObject('not json')).toThrow('JSON object')
  })
})

describe('humanizer', () => {
  const bad: CaptionsPlatforms = {
    youtube: { title: 'The game-changer — unlock growth', description: 'Dive into this.' },
    instagram: { caption: 'Fast, simple, powerful 😀😀😀', hashtags: ['#one'] },
    tiktok: { caption: 'Try this', hashtags: ['#a', '#b'] },
    linkedin: { post: 'A thoughtful post' },
    x: { post: 'Short — post' }
  }

  it('detects dashes, banned phrases, emoji and hashtag violations', () => {
    const violations = humanizerViolations(bad, options)
    expect(violations.some((v) => v.includes('dashes'))).toBe(true)
    expect(violations.some((v) => v.toLowerCase().includes('game-changer'))).toBe(true)
    expect(violations.some((v) => v.includes('emojis'))).toBe(true)
    expect(violations.some((v) => v.includes('exactly 2 hashtags'))).toBe(true)
  })

  it('applies safe dash and hashtag fixes', () => {
    const fixed = applySafeFixes(bad, options)
    expect(JSON.stringify(fixed)).not.toMatch(/[—–]/)
    expect(fixed.instagram?.hashtags.length).toBe(1)
    expect(fixed.tiktok?.hashtags).toEqual(['#a', '#b'])
  })

  it('writes markdown and platform clipboard text', () => {
    const markdown = captionsMarkdown({
      youtube: { title: 'Title', description: 'Description' },
      x: { post: 'Post' }
    })
    expect(markdown).toContain('## YouTube')
    expect(markdown).toContain('**Title**')
    expect(
      platformClipboardText({ instagram: { caption: 'Cap', hashtags: ['#a'] } }, 'instagram')
    ).toBe('Cap\n\n#a')
  })
})

describe('R5 sizing helpers', () => {
  it('scales captions from the short side, not height', () => {
    expect(captionFontPx(9, 1920, 1080)).toBe(97.2)
    expect(captionFontPx(9, 1080, 1920)).toBe(97.2)
    expect(captionFontPx(9, 1080, 1080)).toBe(97.2)
  })

  it('uses the new VideoToolbox bitrate table', () => {
    expect(exportBitrateFor(1080, 1920, 'standard')).toBe(8_000_000)
    expect(exportBitrateFor(1920, 1080, 'standard')).toBe(8_000_000)
    expect(exportBitrateFor(1080, 1080, 'standard')).toBe(6_000_000)
    expect(exportBitrateFor(1080, 1350, 'standard')).toBe(6_000_000)
    expect(exportBitrateFor(1280, 720, 'standard')).toBe(5_000_000)
    expect(exportBitrateFor(1080, 1920, 'high')).toBe(12_000_000)
  })
})
