import { writeFile } from 'node:fs/promises'

export interface SaveDialogOptions {
  title: string
  defaultPath: string
  filters: Array<{ name: string; extensions: string[] }>
}

export interface SaveDialogResult {
  canceled: boolean
  filePath?: string | null
}

export type ShowSaveDialog = (
  parent: unknown,
  options: SaveDialogOptions
) => Promise<SaveDialogResult>

/** Save-dialog + write logic separated from Electron so it can be tested with a fake dialog. */
export async function saveTranscriptFile(
  showSaveDialog: ShowSaveDialog,
  parent: unknown,
  options: SaveDialogOptions,
  content: string,
  writeFileFn: (path: string, text: string) => Promise<void> = (path, text) =>
    writeFile(path, text, 'utf8')
): Promise<{ saved: boolean; path: string | null }> {
  const result = await showSaveDialog(parent, options)
  if (result.canceled || !result.filePath) return { saved: false, path: null }
  await writeFileFn(result.filePath, content)
  return { saved: true, path: result.filePath }
}
