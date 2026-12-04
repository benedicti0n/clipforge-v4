import type { ClipsRunSummary, ClipsState } from './schema'

export interface ClipsRunEndActions {
  stopStreaming: () => void
  onDone: () => void
  onFailure: () => void
}

/**
 * Dispatches the state refresh for a finished clips job. Successful runs load the
 * full clips state; failed/cancelled runs only refresh the run list so the live
 * raw response and fix-up context are kept.
 */
export function handleClipsRunEnd(status: string, actions: ClipsRunEndActions): void {
  if (status !== 'done' && status !== 'failed' && status !== 'cancelled') return
  actions.stopStreaming()
  if (status === 'done') actions.onDone()
  else actions.onFailure()
}

/** Replaces only the run list, preserving the current clip/viewer state. */
export function mergeClipsRunList(
  current: ClipsState | null,
  runs: ClipsRunSummary[]
): ClipsState | null {
  return current ? { ...current, runs } : null
}
