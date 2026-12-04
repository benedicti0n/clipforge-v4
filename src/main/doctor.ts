import { execFile as execFileCallback } from 'node:child_process'
import { constants } from 'node:fs'
import { access, stat, statfs } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import type { DoctorCheck, DoctorReport } from '@shared/schemas/doctor'

const execFile = promisify(execFileCallback)
const GB = 1024 ** 3

export interface DoctorOptions {
  userDataDir: string
  getWorkspaceDir: () => string
}

interface ExecResult {
  ok: boolean
  stdout: string
  stderr: string
  error: string | null
}

function formatGigabytes(bytes: number): string {
  return `${(bytes / GB).toFixed(1)} GB`
}

export class Doctor {
  constructor(private readonly options: DoctorOptions) {}

  async run(): Promise<DoctorReport> {
    const [ffmpeg, ffprobe, ytdlp, xcode, whisper, disk] = await Promise.all([
      this.checkBinary('ffmpeg', ['-version'], /ffmpeg version (\S+)/),
      this.checkBinary('ffprobe', ['-version'], /ffprobe version (\S+)/),
      this.checkBinary('yt-dlp', ['--version'], /^(.+)$/),
      this.checkXcode(),
      this.checkWhisper(),
      this.checkDisk()
    ])

    return {
      checkedAt: new Date().toISOString(),
      platform: process.platform,
      arch: process.arch,
      freeDiskBytes: disk.freeDiskBytes,
      checks: [ffmpeg, ffprobe, ytdlp, xcode, whisper, disk.check]
    }
  }

  private searchDirectories(): string[] {
    const pathDirectories = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
    const directories = [
      join(this.options.userDataDir, 'bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/usr/bin',
      '/bin',
      ...pathDirectories
    ]
    return [...new Set(directories)]
  }

  private async findBinary(name: string): Promise<string | null> {
    for (const directory of this.searchDirectories()) {
      const candidate = join(directory, name)
      try {
        await access(candidate, constants.X_OK)
        return candidate
      } catch {
        // Keep looking.
      }
    }
    return null
  }

  private async execCommand(file: string, args: string[]): Promise<ExecResult> {
    try {
      const { stdout, stderr } = await execFile(file, args, {
        timeout: 8_000,
        maxBuffer: 1024 * 1024,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: this.searchDirectories().join(delimiter)
        }
      })
      return { ok: true, stdout, stderr, error: null }
    } catch (error) {
      const failure = error as Error & { stdout?: string; stderr?: string }
      return {
        ok: false,
        stdout: failure.stdout ?? '',
        stderr: failure.stderr ?? '',
        error: failure.message
      }
    }
  }

  private async checkBinary(
    name: string,
    versionArgs: string[],
    versionPattern: RegExp
  ): Promise<DoctorCheck> {
    const binary = await this.findBinary(name)
    if (!binary) {
      return {
        id: name,
        label: name === 'yt-dlp' ? 'yt-dlp' : name,
        status: 'missing',
        version: null,
        detail: `Not found in /opt/homebrew/bin, /usr/local/bin or PATH`,
        fixCommand: `brew install ${name === 'ffprobe' ? 'ffmpeg' : name}`
      }
    }

    const result = await this.execCommand(binary, versionArgs)
    if (!result.ok) {
      return {
        id: name,
        label: name,
        status: 'warning',
        version: null,
        detail: `${binary} exists but failed to run: ${result.error ?? 'unknown error'}`,
        fixCommand: `brew reinstall ${name === 'ffprobe' ? 'ffmpeg' : name}`
      }
    }

    const output = `${result.stdout}\n${result.stderr}`.trim()
    const match = versionPattern.exec(output)
    return {
      id: name,
      label: name,
      status: 'ok',
      version: match?.[1]?.trim() ?? 'installed',
      detail: binary,
      fixCommand: null
    }
  }

  private async checkXcode(): Promise<DoctorCheck> {
    const binary = (await this.findBinary('xcode-select')) ?? '/usr/bin/xcode-select'
    const result = await this.execCommand(binary, ['-p'])
    if (!result.ok) {
      return {
        id: 'xcode',
        label: 'Xcode Command Line Tools',
        status: 'missing',
        version: null,
        detail: 'Command Line Tools are required to build whisper.cpp',
        fixCommand: 'xcode-select --install'
      }
    }
    const path = result.stdout.trim()
    return {
      id: 'xcode',
      label: 'Xcode Command Line Tools',
      status: 'ok',
      version: path,
      detail: 'Selected developer directory',
      fixCommand: null
    }
  }

  private async checkWhisper(): Promise<DoctorCheck> {
    const folder = join(this.options.userDataDir, 'whisper.cpp')
    try {
      const info = await stat(folder)
      if (info.isDirectory()) {
        return {
          id: 'whisper',
          label: 'whisper.cpp',
          status: 'ok',
          version: null,
          detail: folder,
          fixCommand: null
        }
      }
    } catch {
      // Not installed yet.
    }
    return {
      id: 'whisper',
      label: 'whisper.cpp',
      status: 'warning',
      version: null,
      detail: 'Not installed yet — expected in Phase 0. Phase 2 installs whisper.cpp with Metal.',
      fixCommand: null
    }
  }

  private async checkDisk(): Promise<{ check: DoctorCheck; freeDiskBytes: number | null }> {
    const workspaceDir = this.options.getWorkspaceDir()
    try {
      const stats = await statfs(workspaceDir)
      const free = Number(stats.bavail) * Number(stats.bsize)
      const total = Number(stats.blocks) * Number(stats.bsize)
      const low = free < 10 * GB
      return {
        freeDiskBytes: free,
        check: {
          id: 'disk',
          label: 'Free disk space',
          status: low ? 'warning' : 'ok',
          version: formatGigabytes(free),
          detail: `${formatGigabytes(free)} free of ${formatGigabytes(total)} on the workspace volume${
            low ? ' — under 10 GB, exports may fail' : ''
          }`,
          fixCommand: null
        }
      }
    } catch (error) {
      return {
        freeDiskBytes: null,
        check: {
          id: 'disk',
          label: 'Free disk space',
          status: 'warning',
          version: null,
          detail: error instanceof Error ? error.message : 'Could not read disk usage',
          fixCommand: null
        }
      }
    }
  }
}
