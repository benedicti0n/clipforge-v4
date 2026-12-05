import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export interface AppPaths {
  userDataDir: string
  workspaceDir: string
  outputDir: string
  logsDir: string
  binDir: string
  whisperDir: string
  promptsDir: string
  watermarksDir: string
  thumbnailsDir: string
  captionPresetsDir: string
  cacheDir: string
  remotionBundleDir: string
  watermarkProfilesFile: string
  settingsFile: string
  secretsFile: string
}

export interface PathInputs {
  homeDir: string
  appDataDir: string
}

/**
 * Resolves ClipForge's on-disk locations.
 * - userData: ~/Library/Application Support/ClipForge
 * - projects: ~/ClipForge/projects
 * - output:   ~/ClipForge/output
 */
export function buildAppPaths({ homeDir, appDataDir }: PathInputs): AppPaths {
  const userDataDir = join(appDataDir, 'ClipForge')
  const workspaceDir = join(homeDir, 'ClipForge', 'projects')
  const outputDir = join(homeDir, 'ClipForge', 'output')

  return {
    userDataDir,
    workspaceDir,
    outputDir,
    logsDir: join(userDataDir, 'logs'),
    binDir: join(userDataDir, 'bin'),
    whisperDir: join(userDataDir, 'whisper.cpp'),
    promptsDir: join(userDataDir, 'prompts'),
    watermarksDir: join(userDataDir, 'watermarks'),
    thumbnailsDir: join(userDataDir, 'thumbnails'),
    captionPresetsDir: join(userDataDir, 'caption-presets'),
    cacheDir: join(userDataDir, 'cache'),
    remotionBundleDir: join(userDataDir, 'remotion-bundle'),
    watermarkProfilesFile: join(userDataDir, 'watermark-profiles.json'),
    settingsFile: join(userDataDir, 'settings.json'),
    secretsFile: join(userDataDir, 'secrets.bin')
  }
}

export async function ensureAppPaths(paths: AppPaths): Promise<void> {
  const directories = [
    paths.userDataDir,
    paths.workspaceDir,
    paths.outputDir,
    paths.logsDir,
    paths.binDir,
    paths.promptsDir,
    paths.watermarksDir,
    paths.thumbnailsDir,
    paths.captionPresetsDir,
    paths.cacheDir,
    paths.remotionBundleDir
  ]
  await Promise.all(directories.map((directory) => mkdir(directory, { recursive: true })))
}
