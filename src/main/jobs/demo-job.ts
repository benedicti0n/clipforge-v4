import type { JobRunner } from './job-manager'

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Job cancelled'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new Error('Job cancelled'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Dev-only 10-second job that logs twice a second, for exercising the logs drawer. */
export const demoSleepRunner: JobRunner = async ({ reportProgress, log, signal }) => {
  const ticks = 20
  log('Demo job started — 10 seconds of logs, /2s.')
  for (let tick = 1; tick <= ticks; tick += 1) {
    if (signal.aborted) throw new Error('Job cancelled')
    log(`[demo] tick ${tick}/${ticks} — streaming from the main process`)
    reportProgress(tick / ticks)
    await abortableDelay(500, signal)
  }
  log('Demo job finished cleanly.')
}
