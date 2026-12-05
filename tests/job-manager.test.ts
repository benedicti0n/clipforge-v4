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

  it('forwards progress detail for export frames and stage', async () => {
    const manager = new JobManager({ progressIntervalMs: 0 })
    const events: JobEvent[] = []
    const jobId = manager.start('studio.export', async ({ reportProgress }) => {
      reportProgress(0.5, {
        stage: 'Rendering',
        renderedFrames: 120,
        encodedFrames: 0,
        etaMs: 4_000
      })
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    manager.on('event', (event: JobEvent) => {
      if (event.jobId === jobId && event.kind === 'progress') events.push(event)
    })
    await waitForStatus(manager, jobId, 'done')
    const last = events.at(-1)
    expect(last?.kind).toBe('progress')
    if (last?.kind === 'progress') {
      expect(last.detail).toMatchObject({
        stage: 'Rendering',
        renderedFrames: 120,
        encodedFrames: 0,
        etaMs: 4_000
      })
    }
  })

  it('runs one heavy job at a time and queues the rest in order', async () => {
    const manager = new JobManager()
    const order: string[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    const first = manager.start(
      'heavy.one',
      async () => {
        order.push('one')
        await gate
        order.push('one:end')
      },
      { heavy: true }
    )
    const second = manager.start(
      'heavy.two',
      async () => {
        order.push('two')
      },
      { heavy: true }
    )
    const third = manager.start(
      'heavy.three',
      async () => {
        order.push('three')
      },
      { heavy: true }
    )

    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(manager.get(first)?.status).toBe('running')
    expect(manager.get(second)?.status).toBe('queued')
    expect(manager.get(third)?.status).toBe('queued')
    expect(manager.get(second)?.logs).toContain('Waiting for heavy.one to finish')

    release()
    await waitForStatus(manager, second, 'done')
    await waitForStatus(manager, third, 'done')
    expect(order).toEqual(['one', 'one:end', 'two', 'three'])
  })

  it('cancels a queued heavy job without running it', async () => {
    const manager = new JobManager()
    const order: string[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    const first = manager.start(
      'heavy.blocker',
      async () => {
        order.push('blocker')
        await gate
      },
      { heavy: true }
    )
    const queued = manager.start(
      'heavy.cancelled',
      async () => {
        order.push('cancelled')
      },
      { heavy: true }
    )
    const last = manager.start(
      'heavy.last',
      async () => {
        order.push('last')
      },
      { heavy: true }
    )

    await new Promise((resolve) => setTimeout(resolve, 20))
    const cancelled = waitForStatus(manager, queued, 'cancelled')
    expect(manager.cancel(queued)).toBe(true)
    await cancelled
    release()
    await waitForStatus(manager, last, 'done')
    expect(order).toEqual(['blocker', 'last'])
    expect(manager.get(first)?.status).toBe('done')
  })

  it('lets light jobs run while a heavy job is active', async () => {
    const manager = new JobManager()
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    manager.start('heavy.blocker', async () => gate, { heavy: true })
    const light = manager.start('light.job', async () => undefined)
    await waitForStatus(manager, light, 'done')
    release()
  })
})
