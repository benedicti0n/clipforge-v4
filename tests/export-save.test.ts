import { describe, expect, it, vi } from 'vitest'
import { saveTranscriptFile, type SaveDialogOptions } from '@main/ipc/export-save'

describe('saveTranscriptFile', () => {
  const options: SaveDialogOptions = {
    title: 'Save transcript',
    defaultPath: '/Users/me/Downloads/project-transcript.srt',
    filters: [{ name: 'SubRip subtitles', extensions: ['srt'] }]
  }

  it('writes content when the save dialog returns a path', async () => {
    const showSaveDialog = vi.fn(async () => ({
      canceled: false,
      filePath: '/Users/me/Downloads/project-transcript.srt'
    }))
    const writeFileFn = vi.fn(async () => undefined)
    const result = await saveTranscriptFile(
      showSaveDialog,
      'parent',
      options,
      '1\n00:00:00,000 --> 00:00:01,000\nHello\n',
      writeFileFn
    )

    expect(result).toEqual({
      saved: true,
      path: '/Users/me/Downloads/project-transcript.srt'
    })
    expect(showSaveDialog).toHaveBeenCalledWith('parent', options)
    expect(writeFileFn).toHaveBeenCalledWith(
      '/Users/me/Downloads/project-transcript.srt',
      '1\n00:00:00,000 --> 00:00:01,000\nHello\n'
    )
  })

  it('does not write when cancelled or no path is returned', async () => {
    const writeFileFn = vi.fn(async () => undefined)
    await expect(
      saveTranscriptFile(async () => ({ canceled: true }), null, options, 'x', writeFileFn)
    ).resolves.toEqual({ saved: false, path: null })
    await expect(
      saveTranscriptFile(
        async () => ({ canceled: false, filePath: null }),
        null,
        options,
        'x',
        writeFileFn
      )
    ).resolves.toEqual({ saved: false, path: null })
    expect(writeFileFn).not.toHaveBeenCalled()
  })
})
