import type { WhisperModel, WhisperModelInfo } from './schemas/transcription'
import { WHISPER_MODEL_IDS } from './schemas/transcription'

/**
 * Keeps the preferred model when it is cached, otherwise selects the smallest cached model.
 * Large models are intentionally allowed, but only if the user actually downloaded one.
 */
export function resolveSelectedModel(
  models: Pick<WhisperModelInfo, 'id' | 'cached'>[],
  preferred: WhisperModel
): WhisperModel | null {
  if (models.some((model) => model.id === preferred && model.cached)) return preferred
  for (const id of WHISPER_MODEL_IDS) {
    if (models.some((model) => model.id === id && model.cached)) return id
  }
  return null
}

export type ModelCardState = 'cached' | 'selected' | 'not-cached' | 'downloading'

export function modelCardState(options: {
  cached: boolean
  downloading: boolean
  selected: boolean
}): ModelCardState {
  if (options.downloading) return 'downloading'
  if (options.selected) return 'selected'
  if (options.cached) return 'cached'
  return 'not-cached'
}
