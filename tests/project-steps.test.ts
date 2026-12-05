import { describe, expect, it } from 'vitest'
import {
  applyStepStatus,
  createInitialSteps,
  furthestUnlockedStep,
  nextStepId,
  StepLockedError,
  type StepState
} from '@shared/project-steps'

describe('stepper rules', () => {
  it('starts with source ready and everything else locked', () => {
    expect(createInitialSteps()).toEqual({
      source: 'ready',
      transcription: 'locked',
      clips: 'locked',
      studio: 'locked',
      captions: 'locked',
      export: 'locked'
    })
  })

  it('unlocks the next step when a step is done', () => {
    const steps = applyStepStatus(createInitialSteps(), 'source', 'done')
    expect(steps.source).toBe('done')
    expect(steps.transcription).toBe('ready')
    expect(steps.clips).toBe('locked')
  })

  it('re-locks all later steps when a step is set back', () => {
    const complete: StepState = {
      source: 'done',
      transcription: 'done',
      clips: 'done',
      studio: 'done',
      captions: 'done',
      export: 'done'
    }
    const reset = applyStepStatus(complete, 'transcription', 'ready')
    expect(reset).toEqual({
      source: 'done',
      transcription: 'ready',
      clips: 'locked',
      studio: 'locked',
      captions: 'locked',
      export: 'locked'
    })
  })

  it('re-locks later steps when a step moves to running or error', () => {
    const steps = applyStepStatus(
      applyStepStatus(createInitialSteps(), 'source', 'done'),
      'transcription',
      'running'
    )
    expect(steps.clips).toBe('locked')
    expect(steps.captions).toBe('locked')
  })

  it('refuses to activate a locked step', () => {
    expect(() => applyStepStatus(createInitialSteps(), 'clips', 'done')).toThrow(StepLockedError)
  })

  it('keeps done steps clickable via the furthest unlocked step', () => {
    let steps = createInitialSteps()
    steps = applyStepStatus(steps, 'source', 'done')
    expect(furthestUnlockedStep(steps)).toBe('transcription')
    steps = applyStepStatus(steps, 'transcription', 'done')
    expect(furthestUnlockedStep(steps)).toBe('clips')
    steps = applyStepStatus(steps, 'clips', 'done')
    steps = applyStepStatus(steps, 'studio', 'done')
    steps = applyStepStatus(steps, 'captions', 'done')
    expect(furthestUnlockedStep(steps)).toBe('export')
  })

  it('returns the last step as its own next step', () => {
    expect(nextStepId('export')).toBeNull()
    expect(nextStepId('captions')).toBe('export')
    expect(nextStepId('source')).toBe('transcription')
  })
})
