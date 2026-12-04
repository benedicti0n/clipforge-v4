import { describe, expect, it } from 'vitest'
import { parseYouTubeUrl, YouTubeUrlError } from '@shared/youtube'

describe('parseYouTubeUrl', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123', 'dQw4w9WgXcQ']
  ])('accepts %s', (input, id) => {
    const parsed = parseYouTubeUrl(input)
    expect(parsed.videoId).toBe(id)
    expect(parsed.canonicalUrl).toBe(`https://www.youtube.com/watch?v=${id}`)
  })

  it.each([
    '',
    'not a url',
    'https://example.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/watch?list=PL123',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/shorts/',
    'ftp://youtube.com/watch?v=dQw4w9WgXcQ'
  ])('rejects %s', (input) => {
    expect(() => parseYouTubeUrl(input)).toThrow(YouTubeUrlError)
  })

  it('explains playlist-only URLs', () => {
    expect(() => parseYouTubeUrl('https://www.youtube.com/playlist?list=PL123')).toThrow(
      /Playlist links are not supported/
    )
  })
})
