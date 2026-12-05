import type { StepId, StepStatus } from './project-steps'

export interface RecoveryOutputs {
  source: boolean
  transcription: boolean
  clips: boolean
  studio: boolean
  captions: boolean
  export: boolean
}

export function recoverStepStatus(
  step: StepId,
  status: StepStatus,
  outputs: RecoveryOutputs
): StepStatus {
  if (status !== 'running') return status
  return outputs[step] ? 'done' : 'ready'
}

export function isTemporaryArtifact(name: string): boolean {
  return (
    name.endsWith('.part') ||
    name.includes('.copy-') ||
    name.includes('.encode-') ||
    name.includes('.render-') ||
    name.endsWith('.tmp')
  )
}
