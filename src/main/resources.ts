import { join } from 'node:path'
import type { AppPaths } from './paths'

export interface RuntimeResources {
  promptsDir: string
  renderWorkerPath: string
  remotionBundleDir: string | null
  scriptsDir: string
  browserRoot: string | null
  compositorDir: string | null
}

export function runtimeResources(
  app: { isPackaged: boolean; getAppPath: () => string },
  paths: AppPaths,
  findPrompts: (appPath: string, resourcesPath: string) => string
): RuntimeResources {
  if (app.isPackaged) {
    return {
      promptsDir: join(process.resourcesPath, 'prompts'),
      renderWorkerPath: join(app.getAppPath(), 'out', 'render-worker', 'index.mjs'),
      remotionBundleDir: join(process.resourcesPath, 'remotion-bundle'),
      scriptsDir: join(app.getAppPath(), 'out', 'scripts'),
      browserRoot: join(paths.userDataDir, 'remotion-browser'),
      compositorDir: join(process.resourcesPath, 'compositor')
    }
  }
  return {
    promptsDir: findPrompts(app.getAppPath(), process.resourcesPath),
    renderWorkerPath: join(app.getAppPath(), 'src', 'render-worker', 'index.mjs'),
    remotionBundleDir: null,
    scriptsDir: join(app.getAppPath(), 'scripts'),
    browserRoot: null,
    compositorDir: null
  }
}
