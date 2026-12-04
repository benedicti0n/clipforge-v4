import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClipsRunSummary, ClipsState } from '@shared/clips/schema'

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    message: vi.fn(),
    warning: vi.fn()
  }
}))

import { useAppStore } from '@renderer/stores/app-store'

function runSummary(id: string): ClipsRunSummary {
  return {
    id,
    createdAt: new Date().toISOString(),
    model: 'fake/cheap',
    modelName: 'Fake Cheap',
    promptId: 'builtin-short-v1',
    promptName: 'Short',
    promptVersion: 1,
    bucket: 'short',
    origin: 'openrouter',
    costUsd: 0.0001,
    durationMs: 10,
    clipCount: 1
  }
}

function clipsState(runs: ClipsRunSummary[]): ClipsState {
  return {
    clips: [],
    meta: { runId: null, items: [] },
    runId: null,
    run: null,
    runs
  }
}

function resetStore(runs: ClipsRunSummary[]): void {
  useAppStore.setState({
    project: { id: 'proj1', name: 'Test' } as never,
    currentJob: {
      id: 'job1',
      type: 'clips.llm',
      projectId: 'proj1',
      status: 'running',
      progress: 0.5,
      logs: [],
      error: null
    },
    clipsState: clipsState(runs),
    clipsRaw: 'live raw response',
    currentClipsRunId: 'live-run',
    clipsStreaming: true
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('clips run history refresh (R3.1)', () => {
  it.each(['failed', 'cancelled'] as const)(
    'refreshes the run list when a clips job ends as %s',
    async (status) => {
      const refreshed = clipsState([runSummary('saved-run')])
      vi.stubGlobal('window', {
        api: {
          clips: {
            state: vi.fn(async () => ({ ok: true, data: refreshed }))
          }
        }
      })
      resetStore([runSummary('old-run')])

      useAppStore.getState().handleJobEvent({
        kind: 'status',
        jobId: 'job1',
        type: 'clips.llm',
        status,
        error: status === 'failed' ? { code: 'PARSE', message: 'bad response' } : null,
        at: new Date().toISOString()
      } as never)

      await vi.waitFor(() => {
        expect(useAppStore.getState().clipsState?.runs.map((run) => run.id)).toEqual(['saved-run'])
      })
      expect(useAppStore.getState().clipsRaw).toBe('live raw response')
      expect(useAppStore.getState().currentClipsRunId).toBe('live-run')
      expect(useAppStore.getState().clipsStreaming).toBe(false)
    }
  )
})
