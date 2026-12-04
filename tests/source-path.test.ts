import { describe, expect, it } from 'vitest'
import { validateVideoFilePath } from '@shared/schemas/source'

describe('validateVideoFilePath', () => {
  it.each([
    ['/Users/me/Movies/clip.mp4', 'mp4'],
    ['/Users/me/Movies/clip.MOV', 'mov'],
    ['C:\\Videos\\clip.m4v', 'm4v'],
    ['/Users/me/My Videos/clip.webm', 'webm'],
    ['/Users/me/clip.mkv', 'mkv']
  ])('accepts %s', (path, extension) => {
    expect(validateVideoFilePath(path)).toMatchObject({ accepted: true, extension, reason: null })
  })

  it('rejects unsupported and extensionless paths', () => {
    expect(validateVideoFilePath('/tmp/notes.txt')).toMatchObject({
      accepted: false,
      extension: 'txt'
    })
    expect(validateVideoFilePath('/tmp/no-extension')).toMatchObject({
      accepted: false,
      extension: '',
      reason: expect.stringContaining('Unsupported')
    })
  })

  it('trims surrounding whitespace', () => {
    expect(validateVideoFilePath('  /tmp/clip.mp4  ').path).toBe('/tmp/clip.mp4')
  })
})
