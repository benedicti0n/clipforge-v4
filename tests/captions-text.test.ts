import { describe, expect, it } from 'vitest'
import { parseCaptionsText } from '@shared/captions/text'

const all = ['youtube', 'instagram', 'tiktok', 'linkedin', 'x'] as const

const normal = `[YOUTUBE_TITLE]
A real title
[YOUTUBE_DESCRIPTION]
First line.

Second line.
[INSTAGRAM_CAPTION]
Insta hook
[INSTAGRAM_HASHTAGS]
#one #two
[TIKTOK_CAPTION]
TikTok hook
[TIKTOK_HASHTAGS]
#three
[LINKEDIN_POST]
LinkedIn post
[X_POST]
X post
[END]`

describe('plain-text captions parser', () => {
  it('parses a normal response', () => {
    const parsed = parseCaptionsText(normal, [...all])
    expect(parsed.recognized).toBe(true)
    expect(parsed.missing).toEqual([])
    expect(parsed.captions.youtube).toEqual({
      title: 'A real title',
      description: 'First line.\n\nSecond line.'
    })
    expect(parsed.captions.instagram).toEqual({
      caption: 'Insta hook',
      hashtags: ['#one', '#two']
    })
    expect(parsed.captions.x?.post).toBe('X post')
  })

  it('strips code fences', () => {
    const parsed = parseCaptionsText('```text\n' + normal + '\n```', [...all])
    expect(parsed.captions.youtube?.title).toBe('A real title')
  })

  it('accepts bold and hash-wrapped markers', () => {
    const messy = normal
      .replace('[YOUTUBE_TITLE]', '** [YOUTUBE_TITLE] **')
      .replace('[X_POST]', '### [X_POST] ###')
    const parsed = parseCaptionsText(messy, [...all])
    expect(parsed.captions.youtube?.title).toBe('A real title')
    expect(parsed.captions.x?.post).toBe('X post')
  })

  it('accepts lowercase markers and missing END', () => {
    const messy = normal
      .replace(/\[([A-Z_]+)\]/g, (_, marker) => `[${marker.toLowerCase()}]`)
      .replace('[end]', '')
    const parsed = parseCaptionsText(messy, [...all])
    expect(parsed.captions.youtube?.title).toBe('A real title')
    expect(parsed.captions.linkedin?.post).toBe('LinkedIn post')
  })

  it('ignores chatter before the first marker', () => {
    const parsed = parseCaptionsText(`Here are your captions:\n\n${normal}`, [...all])
    expect(parsed.captions.youtube?.title).toBe('A real title')
    expect(parsed.warnings).toEqual([])
  })

  it('splits hashtags on spaces and commas and adds #', () => {
    const messy = normal.replace('#one #two', 'one, two, #two')
    const parsed = parseCaptionsText(messy, [...all])
    expect(parsed.captions.instagram?.hashtags).toEqual(['#one', '#two'])
  })

  it('returns empty platforms with warnings when sections are missing', () => {
    const parsed = parseCaptionsText('[YOUTUBE_TITLE]\nOnly a title\n[END]', [...all])
    expect(parsed.captions.youtube).toEqual({ title: 'Only a title', description: '' })
    expect(parsed.missing).toEqual(['instagram', 'tiktok', 'linkedin', 'x'])
    expect(parsed.warnings[0]).toContain('Missing caption sections')
  })

  it('does not fail on garbage and ignores unrequested platforms', () => {
    const parsed = parseCaptionsText('not captions at all', ['x'])
    expect(parsed.recognized).toBe(false)
    expect(parsed.captions).toEqual({})
    expect(parsed.missing).toEqual(['x'])
    expect(parsed.warnings[0]).toContain('section markers')
  })
})
