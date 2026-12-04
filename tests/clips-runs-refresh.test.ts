import { describe, expect, it, vi } from 'vitest'
import type { ClipsRunSummary, ClipsState } from '@shared/clips/schema'
import { handleClipsRunEnd, mergeClipsRunList } from '@shared/clips/run-refresh'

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
    clipCount: 1,
    finishReason: 'stop'
  }
}

function clipsState(): ClipsState {
  return {
    clips: [],
    meta: { runId: null, items: [] },
    runId: null,
    run: null,
    runs: [runSummary('old-run')]
  }
}

describe('clips run history refresh (R3.1)', () => {
  it.each(['done', 'failed', 'cancelled'])(
    'dispatches a refresh when a run ends as %s',
    (status) => {
      const actions = {
        stopStreaming: vi.fn(),
        onDone: vi.fn(),
        onFailure: vi.fn()
      }
      handleClipsRunEnd(status, actions)
      expect(actions.stopStreaming).toHaveBeenCalledOnce()
      if (status === 'done') {
        expect(actions.onDone).toHaveBeenCalledOnce()
        expect(actions.onFailure).not.toHaveBeenCalled()
      } else {
        expect(actions.onFailure).toHaveBeenCalledOnce()
        expect(actions.onDone).not.toHaveBeenCalled()
      }
    }
  )

  it.each(['queued', 'running'])('does nothing while a run is %s', (status) => {
    const actions = {
      stopStreaming: vi.fn(),
      onDone: vi.fn(),
      onFailure: vi.fn()
    }
    handleClipsRunEnd(status, actions)
    expect(actions.stopStreaming).not.toHaveBeenCalled()
    expect(actions.onDone).not.toHaveBeenCalled()
    expect(actions.onFailure).not.toHaveBeenCalled()
  })

  it('merges only the run list into the current clips state', () => {
    const current = clipsState()
    const merged = mergeClipsRunList(current, [runSummary('saved-run')])
    expect(merged?.runs.map((run) => run.id)).toEqual(['saved-run'])
    expect(merged?.clips).toBe(current.clips)
    expect(merged?.meta).toBe(current.meta)
    expect(merged?.runId).toBe(current.runId)
    expect(mergeClipsRunList(null, [])).toBeNull()
  })
})
