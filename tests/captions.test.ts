import { describe, expect, it } from 'vitest'
import { fillCaptionsPrompt, optionsPromptVars, truncateTranscript } from '@shared/captions/prompt'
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

  it('requires a first-person voice for the main caption text', () => {
    const third = { x: { post: 'This clip explains why ideas matter.' } }
    expect(humanizerViolations(third, { ...options, platforms: ['x'] })).toContain(
      'Write in the first person (I, my, me) so it sounds like your opinion.'
    )
    const first = { x: { post: 'I think this clip explains why ideas matter.' } }
    expect(humanizerViolations(first, { ...options, platforms: ['x'] })).not.toContain(
      'Write in the first person (I, my, me) so it sounds like your opinion.'
    )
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
  it('scales captions from the output height', () => {
    expect(captionFontPx(7, 1920, 1080)).toBeCloseTo(75.6, 5)
    expect(captionFontPx(7, 1080, 1920)).toBeCloseTo(134.4, 5)
    expect(captionFontPx(7, 1080, 1080)).toBeCloseTo(75.6, 5)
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
