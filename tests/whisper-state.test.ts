import { describe, expect, it } from 'vitest'
import { modelCardState, resolveSelectedModel } from '@shared/whisper-state'
import type { WhisperModelInfo } from '@shared/schemas/transcription'

const model = (id: WhisperModelInfo['id'], cached: boolean): WhisperModelInfo => ({
  id,
  label: id,
  description: '',
  sizeBytes: 1,
  sizeLabel: '1 MB',
  cached,
  path: cached ? `/models/ggml-${id}.bin` : null,
  recommended: id === 'small'
})

describe('resolveSelectedModel', () => {
  it('keeps a preferred model when it is cached', () => {
    expect(resolveSelectedModel([model('tiny', true), model('base', true)], 'base')).toBe('base')
  })

  it('falls back to the smallest cached model', () => {
    expect(
      resolveSelectedModel(
        [model('tiny', false), model('base', true), model('small', true)],
        'tiny'
      )
    ).toBe('base')
  })

  it('returns null when nothing is cached', () => {
    expect(resolveSelectedModel([model('tiny', false), model('base', false)], 'base')).toBeNull()
  })
})

describe('modelCardState', () => {
  it('prioritizes downloading, then selected, cached and not cached', () => {
    expect(modelCardState({ cached: true, downloading: true, selected: true })).toBe('downloading')
    expect(modelCardState({ cached: true, downloading: false, selected: true })).toBe('selected')
    expect(modelCardState({ cached: true, downloading: false, selected: false })).toBe('cached')
    expect(modelCardState({ cached: false, downloading: false, selected: false })).toBe(
      'not-cached'
    )
  })
})
