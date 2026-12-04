import { describe, expect, it } from 'vitest'
import type { JobEvent, JobStatus } from '@shared/ipc-contract'
import { JobManager } from '@main/jobs/job-manager'

function waitForStatus(
  manager: JobManager,
  jobId: string,
  status: JobStatus
): Promise<JobEvent & { kind: 'status' }> {
  return new Promise((resolve) => {
    const listener = (event: JobEvent): void => {
      if (event.kind === 'status' && event.jobId === jobId && event.status === status) {
        manager.off('event', listener)
        resolve(event)
      }
    }
    manager.on('event', listener)
  })
}

describe('JobManager', () => {
  it('runs a job, collects logs and reaches done', async () => {
    const manager = new JobManager({ progressIntervalMs: 50 })
    const jobId = manager.start('unit.test', async ({ log, reportProgress }) => {
      log('first')
      reportProgress(0.5)
      log('second')
    })
    await waitForStatus(manager, jobId, 'done')
    const snapshot = manager.get(jobId)
    expect(snapshot?.status).toBe('done')
    expect(snapshot?.progress).toBe(1)
    expect(snapshot?.logs).toEqual(['first', 'second'])
  })

  it('caps logs with the ring buffer', async () => {
    const manager = new JobManager({ maxLogLines: 5 })
    const jobId = manager.start('ring', async ({ log }) => {
      for (let index = 0; index < 10; index += 1) log(`line ${index}`)
    })
    await waitForStatus(manager, jobId, 'done')
    expect(manager.get(jobId)?.logs).toEqual(['line 5', 'line 6', 'line 7', 'line 8', 'line 9'])
  })

  it('aborts a running job on cancel', async () => {
    const manager = new JobManager()
    let aborted = false
    const jobId = manager.start(
      'cancel',
      ({ signal }) =>
        new Promise<void>((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              aborted = true
              reject(new Error('aborted'))
            },
            { once: true }
          )
        })
    )

    await new Promise((resolve) => setTimeout(resolve, 10))
    const cancelled = waitForStatus(manager, jobId, 'cancelled')
    expect(manager.cancel(jobId)).toBe(true)
    await cancelled
    expect(aborted).toBe(true)
    expect(manager.get(jobId)?.status).toBe('cancelled')
  })

  it('returns false when cancelling an unknown or finished job', async () => {
    const manager = new JobManager()
    expect(manager.cancel('missing')).toBe(false)
    const jobId = manager.start('quick', async () => undefined)
    await waitForStatus(manager, jobId, 'done')
    expect(manager.cancel(jobId)).toBe(false)
  })

  it('marks thrown errors as failed', async () => {
    const manager = new JobManager()
    const jobId = manager.start('fail', async () => {
      throw new Error('boom')
    })
    const event = await waitForStatus(manager, jobId, 'failed')
    expect(event.kind).toBe('status')
    if (event.kind === 'status') {
      expect(event.error?.message).toBe('boom')
      expect(event.error?.code).toBe('JOB_FAILED')
    }
    expect(manager.get(jobId)?.logs.at(-1)).toBe('[error] boom')
  })

  it('throttles progress events to at most 10 per second', async () => {
    const manager = new JobManager({ progressIntervalMs: 100 })
    const events: JobEvent[] = []
    const jobId = manager.start('throttle', async ({ reportProgress }) => {
      for (let index = 1; index <= 100; index += 1) reportProgress(index / 100)
    })
    manager.on('event', (event: JobEvent) => {
      if (event.jobId === jobId && event.kind === 'progress') events.push(event)
    })
    await waitForStatus(manager, jobId, 'done')
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(events.length).toBeLessThanOrEqual(10)
    expect(events.at(-1)).toMatchObject({ kind: 'progress', progress: 1 })
  })
})
