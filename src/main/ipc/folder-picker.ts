export const FOLDER_DIALOG_PROPERTIES = ['openDirectory', 'createDirectory'] as const

export interface FolderDialogOptions {
  title: string
  defaultPath: string
  properties: readonly ('openDirectory' | 'createDirectory')[]
}

export interface FolderDialogResult {
  canceled: boolean
  filePaths: string[]
}

export type ShowOpenDialog = (
  parent: unknown,
  options: FolderDialogOptions
) => Promise<FolderDialogResult>

export interface PickFolderInput {
  title?: string
  defaultPath?: string
}

/** Picker logic kept separate from Electron so it can be tested with a fake dialog. */
export async function pickFolder(
  showOpenDialog: ShowOpenDialog,
  parent: unknown,
  input: PickFolderInput,
  fallbackPath: string
): Promise<{ path: string | null }> {
  const result = await showOpenDialog(parent, {
    title: input.title ?? 'Choose a folder',
    defaultPath: input.defaultPath ?? fallbackPath,
    properties: FOLDER_DIALOG_PROPERTIES
  })
  return { path: result.canceled ? null : (result.filePaths[0] ?? null) }
}
