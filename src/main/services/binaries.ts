import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { runProcess } from './process'

export interface BinaryLookup {
  path: string | null
  source: 'homebrew' | 'managed' | 'path' | 'none'
}

export function binarySearchDirectories(userDataDir: string): string[] {
  const pathDirectories = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  return [
    ...new Set([
      '/opt/homebrew/bin',
      '/usr/local/bin',
      ...pathDirectories,
      join(userDataDir, 'bin')
    ])
  ]
}

export async function findBinary(name: string, userDataDir: string): Promise<BinaryLookup> {
  for (const directory of binarySearchDirectories(userDataDir)) {
    const candidate = join(directory, name)
    try {
      await access(candidate, constants.X_OK)
      const source: BinaryLookup['source'] =
        directory.startsWith('/opt/homebrew') || directory.startsWith('/usr/local')
          ? 'homebrew'
          : directory === join(userDataDir, 'bin')
            ? 'managed'
            : 'path'
      return { path: candidate, source }
    } catch {
      // Keep looking.
    }
  }
  return { path: null, source: 'none' }
}

export async function binaryVersion(binary: string): Promise<string | null> {
  try {
    const result = await runProcess(binary, ['--version'], { timeoutMs: 10_000 })
    return result.stdout.trim().split(/\r?\n/)[0] ?? null
  } catch {
    return null
  }
}
