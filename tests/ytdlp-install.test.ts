import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installYtdlp, type YtdlpInstallHooks } from '@main/services/ytdlp'

let userDataDir: string

beforeEach(async () => {
  userDataDir = await mkdtemp(join(tmpdir(), 'clipforge-ytdlp-install-'))
})

afterEach(async () => {
  await rm(userDataDir, { recursive: true, force: true })
})

function baseHooks(overrides: Partial<YtdlpInstallHooks> = {}): YtdlpInstallHooks {
  return {
    fetch: vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer
    })),
    writeFile: vi.fn(async () => undefined),
    chmod: vi.fn(async () => undefined),
    rename: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    verify: vi.fn(async () => undefined),
    ensureSpace: vi.fn(async () => undefined),
    ...overrides
  }
}

describe('installYtdlp with injected fetch/fs', () => {
  it('downloads, chmods, verifies and atomically renames the binary', async () => {
    const progress: number[] = []
    const logs: string[] = []
    const hooks = baseHooks()

    const destination = await installYtdlp({
      userDataDir,
      signal: new AbortController().signal,
      reportProgress: (value) => progress.push(value),
      log: (line) => logs.push(line),
      hooks
    })

    expect(destination).toBe(join(userDataDir, 'bin', 'yt-dlp'))
    expect(hooks.fetch).toHaveBeenCalledWith(
      'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(hooks.writeFile).toHaveBeenCalledWith(
      expect.stringContaining('yt-dlp.tmp-'),
      Buffer.from([1, 2, 3, 4])
    )
    expect(hooks.chmod).toHaveBeenCalledWith(expect.stringContaining('yt-dlp.tmp-'), 0o755)
    expect(hooks.verify).toHaveBeenCalled()
    expect(hooks.rename).toHaveBeenCalled()
    expect(hooks.remove).not.toHaveBeenCalled()
    expect(progress.at(-1)).toBe(1)
    expect(logs.join('\n')).toContain('Installed')
  })

  it('removes the temp file and rejects when --version verification fails', async () => {
    const hooks = baseHooks({
      verify: vi.fn(async () => {
        throw new Error('not executable')
      })
    })

    await expect(
      installYtdlp({
        userDataDir,
        signal: new AbortController().signal,
        reportProgress: () => undefined,
        log: () => undefined,
        hooks
      })
    ).rejects.toThrow('not executable')
    expect(hooks.remove).toHaveBeenCalledWith(expect.stringContaining('yt-dlp.tmp-'))
    expect(hooks.rename).not.toHaveBeenCalled()
  })

  it('fails before writing when the GitHub download is not ok', async () => {
    const hooks = baseHooks({
      fetch: vi.fn(async () => ({
        ok: false,
        status: 503,
        arrayBuffer: async () => new ArrayBuffer(0)
      }))
    })
    await expect(
      installYtdlp({
        userDataDir,
        signal: new AbortController().signal,
        reportProgress: () => undefined,
        log: () => undefined,
        hooks
      })
    ).rejects.toMatchObject({ code: 'YTDLP_INSTALL_FAILED' })
    expect(hooks.writeFile).not.toHaveBeenCalled()
  })
})
