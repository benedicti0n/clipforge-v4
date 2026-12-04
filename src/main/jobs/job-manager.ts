import { EventEmitter } from 'node:events'
import { nanoid } from 'nanoid'
import { AppError } from '@shared/errors'
import type { JobEvent, JobSnapshot, JobStatus } from '@shared/schemas/jobs'

export interface JobContext {
  reportProgress(progress: number): void
  log(line: string): void
  signal: AbortSignal
}

export type JobRunner = (context: JobContext) => Promise<void>

interface JobError {
  code: string
  message: string
}

interface JobRecord {
  id: string
  type: string
  status: JobStatus
  progress: number
  logs: string[]
  error: JobError | null
  createdAt: string
  updatedAt: string
  controller: AbortController
  lastProgressEmit: number
  pendingProgressTimer: NodeJS.Timeout | null
}

export interface JobManagerOptions {
  maxLogLines?: number
  progressIntervalMs?: number
}

/**
 * Tracks long-running main-process jobs. Emits a single `event` channel that main
 * forwards to the renderer (`job:event`). Progress is throttled to <= 10 events/s.
 */
export class JobManager extends EventEmitter {
  private readonly jobs = new Map<string, JobRecord>()
  private readonly maxLogLines: number
  private readonly progressIntervalMs: number

  constructor(options: JobManagerOptions = {}) {
    super()
    this.maxLogLines = options.maxLogLines ?? 2000
    this.progressIntervalMs = options.progressIntervalMs ?? 100
  }

  start(type: string, runner: JobRunner): string {
    const now = new Date().toISOString()
    const record: JobRecord = {
      id: nanoid(12),
      type,
      status: 'queued',
      progress: 0,
      logs: [],
      error: null,
      createdAt: now,
      updatedAt: now,
      controller: new AbortController(),
      lastProgressEmit: 0,
      pendingProgressTimer: null
    }

    this.jobs.set(record.id, record)
    this.emitStatus(record)

    void Promise.resolve().then(() => this.execute(record, runner))
    return record.id
  }

  get(id: string): JobSnapshot | null {
    const record = this.jobs.get(id)
    if (!record) return null
    return {
      id: record.id,
      type: record.type,
      status: record.status,
      progress: record.progress,
      logs: [...record.logs],
      error: record.error,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt
    }
  }

  cancel(id: string): boolean {
    const record = this.jobs.get(id)
    if (!record || (record.status !== 'running' && record.status !== 'queued')) {
      return false
    }
    record.controller.abort()
    this.clearProgressTimer(record)
    this.finish(record, 'cancelled', null)
    return true
  }

  cancelAll(): void {
    for (const record of this.jobs.values()) {
      if (record.status === 'running' || record.status === 'queued') {
        record.controller.abort()
        this.clearProgressTimer(record)
        this.finish(record, 'cancelled', null)
      }
    }
  }

  private async execute(record: JobRecord, runner: JobRunner): Promise<void> {
    if (record.controller.signal.aborted) {
      if (record.status !== 'cancelled') this.finish(record, 'cancelled', null)
      return
    }

    record.status = 'running'
    record.updatedAt = new Date().toISOString()
    this.emitStatus(record)

    const context: JobContext = {
      reportProgress: (progress) => this.reportProgress(record, progress),
      log: (line) => this.appendLog(record, line),
      signal: record.controller.signal
    }

    try {
      await runner(context)
      if (record.status === 'running') {
        this.emitProgress(record, 1, true)
        this.finish(record, 'done', null)
      }
    } catch (error) {
      if (record.status !== 'running') return
      if (record.controller.signal.aborted) {
        this.finish(record, 'cancelled', null)
        return
      }
      const message = error instanceof Error ? error.message : String(error)
      const code = error instanceof AppError ? error.code : 'JOB_FAILED'
      this.appendLog(record, `[error] ${message}`)
      this.finish(record, 'failed', { code, message })
    } finally {
      this.clearProgressTimer(record)
    }
  }

  private reportProgress(record: JobRecord, progress: number): void {
    if (record.status !== 'running') return
    record.progress = Math.max(0, Math.min(1, progress))
    const now = Date.now()
    const elapsed = now - record.lastProgressEmit

    if (elapsed >= this.progressIntervalMs) {
      this.emitProgress(record, record.progress, true)
      return
    }

    if (!record.pendingProgressTimer) {
      record.pendingProgressTimer = setTimeout(() => {
        record.pendingProgressTimer = null
        if (record.status === 'running') {
          this.emitProgress(record, record.progress, true)
        }
      }, this.progressIntervalMs - elapsed)
    }
  }

  private emitProgress(record: JobRecord, progress: number, updateTimestamp: boolean): void {
    record.progress = Math.max(0, Math.min(1, progress))
    record.lastProgressEmit = Date.now()
    if (updateTimestamp) record.updatedAt = new Date().toISOString()
    this.emit('event', {
      kind: 'progress',
      jobId: record.id,
      progress: record.progress,
      at: record.updatedAt
    } satisfies JobEvent)
  }

  private appendLog(record: JobRecord, line: string): void {
    record.logs.push(line)
    if (record.logs.length > this.maxLogLines) {
      record.logs.splice(0, record.logs.length - this.maxLogLines)
    }
    record.updatedAt = new Date().toISOString()
    this.emit('event', {
      kind: 'log',
      jobId: record.id,
      line,
      at: record.updatedAt
    } satisfies JobEvent)
  }

  private finish(record: JobRecord, status: JobStatus, error: JobError | null): void {
    record.status = status
    record.error = error
    if (status === 'done') record.progress = 1
    record.updatedAt = new Date().toISOString()
    this.emitStatus(record)
  }

  private emitStatus(record: JobRecord): void {
    this.emit('event', {
      kind: 'status',
      jobId: record.id,
      type: record.type,
      status: record.status,
      error: record.error,
      at: record.updatedAt
    } satisfies JobEvent)
  }

  private clearProgressTimer(record: JobRecord): void {
    if (record.pendingProgressTimer) {
      clearTimeout(record.pendingProgressTimer)
      record.pendingProgressTimer = null
    }
  }
}
