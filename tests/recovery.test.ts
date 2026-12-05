import { describe, expect, it } from 'vitest'
import { isTemporaryArtifact, recoverStepStatus } from '@shared/recovery'

const none = {
  source: false,
  transcription: false,
  clips: false,
  studio: false,
  captions: false,
  export: false
}

describe('startup recovery', () => {
  it('moves running steps back to ready when outputs are missing', () => {
    expect(recoverStepStatus('source', 'running', none)).toBe('ready')
    expect(recoverStepStatus('clips', 'running', none)).toBe('ready')
  })

  it('keeps running steps done when their outputs are valid', () => {
    expect(recoverStepStatus('source', 'running', { ...none, source: true })).toBe('done')
    expect(recoverStepStatus('transcription', 'running', { ...none, transcription: true })).toBe(
      'done'
    )
    expect(recoverStepStatus('clips', 'running', { ...none, clips: true })).toBe('done')
  })

  it('leaves non-running steps untouched', () => {
    expect(recoverStepStatus('studio', 'done', none)).toBe('done')
    expect(recoverStepStatus('captions', 'ready', none)).toBe('ready')
  })

  it('recognizes only app temp artifacts', () => {
    expect(isTemporaryArtifact('clip.mp4.part')).toBe(true)
    expect(isTemporaryArtifact('.01-topic.copy-123.mp4')).toBe(true)
    expect(isTemporaryArtifact('.01-topic.encode-123.mp4')).toBe(true)
    expect(isTemporaryArtifact('.render-clip-1.mp4')).toBe(true)
    expect(isTemporaryArtifact('project.json')).toBe(false)
    expect(isTemporaryArtifact('source.mp4')).toBe(false)
  })
})
