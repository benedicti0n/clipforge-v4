import { spawn, type ChildProcess } from 'node:child_process'

export class ProcessError extends Error {
  readonly code = 'PROCESS_FAILED'

  constructor(
    message: string,
    readonly exitCode: number | null,
    readonly stderr: string
  ) {
    super(message)
    this.name = 'ProcessError'
  }
}

export interface ProcessOptions {
  signal?: AbortSignal
  cwd?: string
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
  maxOutputBytes?: number
  onStdoutLine?: (line: string) => void
  onStderrLine?: (line: string) => void
}

export interface ProcessResult {
  stdout: string
  stderr: string
  code: number
}

function lineReader(onLine: (line: string) => void): {
  push: (chunk: string) => void
  flush: () => void
} {
  let buffer = ''
  return {
    push(chunk) {
      buffer += chunk
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) onLine(line)
    },
    flush() {
      if (buffer) {
        onLine(buffer)
        buffer = ''
      }
    }
  }
}

function killProcessGroup(child: ChildProcess): void {
  const pid = child.pid
  if (!pid) return
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
  const force = setTimeout(() => {
    if (child.exitCode === null) {
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }
  }, 2_000)
  force.unref()
}

/**
 * Runs a child process with argument arrays, streams lines, and kills the whole
 * process group on abort (important for yt-dlp's ffmpeg merge child).
 */
export function runProcess(
  file: string,
  args: string[],
  options: ProcessOptions = {}
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    const maxOutput = options.maxOutputBytes ?? 20 * 1024 * 1024
    let stdout = ''
    let stderr = ''
    let settled = false
    let timedOut = false
    let timer: NodeJS.Timeout | null = null

    const stdoutLines = lineReader((line) => options.onStdoutLine?.(line))
    const stderrLines = lineReader((line) => options.onStderrLine?.(line))

    const cleanup = (): void => {
      options.signal?.removeEventListener('abort', onAbort)
      if (timer) clearTimeout(timer)
    }

    const fail = (error: Error): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }

    const onAbort = (): void => {
      killProcessGroup(child)
      fail(new Error('Job cancelled'))
    }

    if (options.signal?.aborted) {
      onAbort()
      return
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true
          killProcessGroup(child)
        }, options.timeoutMs)
      : null

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')

    child.stdout?.on('data', (chunk: string) => {
      if (settled) return
      stdout += chunk
      if (stdout.length > maxOutput) {
        killProcessGroup(child)
        fail(new ProcessError(`${file} produced too much output`, null, stderr))
        return
      }
      stdoutLines.push(chunk)
    })

    child.stderr?.on('data', (chunk: string) => {
      if (settled) return
      stderr += chunk
      if (stderr.length > maxOutput) {
        killProcessGroup(child)
        fail(new ProcessError(`${file} produced too much error output`, null, stderr))
        return
      }
      stderrLines.push(chunk)
    })

    child.on('error', (error) => fail(error))

    child.on('close', (code) => {
      if (settled) return
      stdoutLines.flush()
      stderrLines.flush()
      settled = true
      cleanup()
      if (options.signal?.aborted) {
        reject(new Error('Job cancelled'))
        return
      }
      if (timedOut) {
        reject(new ProcessError(`${file} timed out`, code, stderr))
        return
      }
      if (code === 0) {
        resolve({ stdout, stderr, code: 0 })
        return
      }
      const lastError = stderr.trim().split('\n').slice(-3).join(' ')
      reject(
        new ProcessError(
          `${file} exited with code ${code}${lastError ? `: ${lastError}` : ''}`,
          code,
          stderr
        )
      )
    })
  })
}
