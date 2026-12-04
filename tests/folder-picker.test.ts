import { describe, expect, it, vi } from 'vitest'
import {
  pickFolder,
  type FolderDialogOptions,
  type FolderDialogResult
} from '@main/ipc/folder-picker'

describe('pickFolder integration', () => {
  it('passes title/defaultPath to the dialog and returns the selected path', async () => {
    const showOpenDialog = vi.fn(
      async (_parent: unknown, _options: FolderDialogOptions): Promise<FolderDialogResult> => ({
        canceled: false,
        filePaths: ['/Users/me/ClipForge/output']
      })
    )

    const result = await pickFolder(
      showOpenDialog,
      null,
      { title: 'Choose the output folder', defaultPath: '/Users/me/ClipForge/output' },
      '/fallback'
    )

    expect(result).toEqual({ path: '/Users/me/ClipForge/output' })
    expect(showOpenDialog).toHaveBeenCalledWith(null, {
      title: 'Choose the output folder',
      defaultPath: '/Users/me/ClipForge/output',
      properties: ['openDirectory', 'createDirectory']
    })
  })

  it('uses the workspace fallback and returns null when cancelled', async () => {
    const showOpenDialog = vi.fn(async () => ({ canceled: true, filePaths: [] }))
    const result = await pickFolder(showOpenDialog, 'parent', {}, '/Users/me/ClipForge/projects')
    expect(result).toEqual({ path: null })
    expect(showOpenDialog).toHaveBeenCalledWith(
      'parent',
      expect.objectContaining({ defaultPath: '/Users/me/ClipForge/projects' })
    )
  })

  it('returns null when the dialog reports no file paths', async () => {
    const result = await pickFolder(
      async () => ({ canceled: false, filePaths: [] }),
      null,
      {},
      '/x'
    )
    expect(result).toEqual({ path: null })
  })
})
