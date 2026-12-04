import { describe, expect, it } from 'vitest'
import { contentTypeFor, isPathInside, parseRange } from '@main/media/path-guard'

describe('isPathInside', () => {
  it('accepts a nested file', () => {
    expect(
      isPathInside('/Users/me/ClipForge/projects', '/Users/me/ClipForge/projects/p1/a.mp4')
    ).toBe(true)
  })

  it('accepts the root itself', () => {
    expect(isPathInside('/Users/me/ClipForge', '/Users/me/ClipForge')).toBe(true)
  })

  it('rejects a sibling with a shared prefix', () => {
    expect(isPathInside('/Users/me/ClipForge', '/Users/me/ClipForge-evil/a.mp4')).toBe(false)
  })

  it('rejects traversal outside the root', () => {
    expect(
      isPathInside(
        '/Users/me/ClipForge/projects',
        '/Users/me/ClipForge/projects/../../../etc/passwd'
      )
    ).toBe(false)
  })

  it('rejects an absolute path elsewhere', () => {
    expect(isPathInside('/Users/me/ClipForge', '/System/Library')).toBe(false)
  })
})

describe('parseRange', () => {
  it('returns none when the header is absent', () => {
    expect(parseRange(undefined, 1_000)).toEqual({ ok: false, reason: 'none' })
  })

  it('parses a closed range', () => {
    expect(parseRange('bytes=0-99', 1_000)).toEqual({ ok: true, start: 0, end: 99 })
  })

  it('parses an open-ended range', () => {
    expect(parseRange('bytes=900-', 1_000)).toEqual({ ok: true, start: 900, end: 999 })
  })

  it('parses a suffix range', () => {
    expect(parseRange('bytes=-100', 1_000)).toEqual({ ok: true, start: 900, end: 999 })
  })

  it('clamps the end to the file size', () => {
    expect(parseRange('bytes=0-5000', 1_000)).toEqual({ ok: true, start: 0, end: 999 })
  })

  it('reports an out-of-range start as unsatisfiable', () => {
    expect(parseRange('bytes=2000-3000', 1_000)).toEqual({ ok: false, reason: 'unsatisfiable' })
  })

  it('rejects malformed or multi-range headers', () => {
    expect(parseRange('bytes=abc', 1_000)).toEqual({ ok: false, reason: 'invalid' })
    expect(parseRange('bytes=0-10,20-30', 1_000)).toEqual({ ok: false, reason: 'invalid' })
    expect(parseRange('bytes=20-10', 1_000)).toEqual({ ok: false, reason: 'invalid' })
    expect(parseRange('items=0-10', 1_000)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('treats any range on an empty file as unsatisfiable', () => {
    expect(parseRange('bytes=0-0', 0)).toEqual({ ok: false, reason: 'unsatisfiable' })
  })
})

describe('contentTypeFor', () => {
  it.each([
    ['clip.mp4', 'video/mp4'],
    ['clip.MOV', 'video/quicktime'],
    ['clip.webm', 'video/webm'],
    ['audio.wav', 'audio/wav'],
    ['frame.png', 'image/png'],
    ['photo.jpg', 'image/jpeg'],
    ['logo.svg', 'image/svg+xml'],
    ['notes.srt', 'text/plain; charset=utf-8'],
    ['thing.bin', 'application/octet-stream']
  ])('maps %s', (file, expected) => {
    expect(contentTypeFor(file)).toBe(expected)
  })
})
