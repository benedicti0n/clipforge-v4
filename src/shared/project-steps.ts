export const STEP_IDS = [
  'source',
  'transcription',
  'clips',
  'studio',
  'captions',
  'export'
] as const
export type StepId = (typeof STEP_IDS)[number]

export const STEP_STATUSES = ['locked', 'ready', 'running', 'done', 'error'] as const
export type StepStatus = (typeof STEP_STATUSES)[number]

export type StepState = Record<StepId, StepStatus>

export const STEP_LABELS: Record<StepId, string> = {
  source: 'Source',
  transcription: 'Transcription',
  clips: 'Clips JSON',
  studio: 'Clip Studio',
  captions: 'Captions',
  export: 'Export'
}

export const STEP_NUMBERS: Record<StepId, number> = {
  source: 1,
  transcription: 2,
  clips: 3,
  studio: 4,
  captions: 5,
  export: 6
}

export const STEP_PHASES: Record<StepId, number> = {
  source: 1,
  transcription: 2,
  clips: 3,
  studio: 4,
  captions: 6,
  export: 7
}

export const STEP_DESCRIPTIONS: Record<StepId, string> = {
  source:
    'Drop a video file or paste a YouTube link. ClipForge probes it and prepares a local source.',
  transcription:
    'Transcribe with local Whisper on Metal, or bring your own SRT. Word-level timing feeds the captions.',
  clips:
    'Send the transcript to an OpenRouter model with your Bible prompt and get back validated, scored clips.',
  studio:
    'Cut the selected clips, style word-synced captions, add a watermark and export with Remotion.',
  captions:
    'Generate human-sounding titles, descriptions and hashtags for each platform, then save them with the clip.',
  export:
    'Export every clip into its watermark folder with the video and caption file, ready to post.'
}

export class StepLockedError extends Error {
  readonly code = 'STEP_LOCKED'

  constructor(readonly step: StepId) {
    super(`Step "${step}" is locked until the previous step is done`)
    this.name = 'StepLockedError'
  }
}

export function createInitialSteps(): StepState {
  return {
    source: 'ready',
    transcription: 'locked',
    clips: 'locked',
    studio: 'locked',
    captions: 'locked',
    export: 'locked'
  }
}

export function nextStepId(step: StepId): StepId | null {
  const position = STEP_IDS.indexOf(step)
  return position >= 0 && position < STEP_IDS.length - 1 ? (STEP_IDS[position + 1] ?? null) : null
}

/**
 * Applies a status to a step while preserving the stepper contract:
 * - a locked step cannot move to any active status;
 * - any status other than `done` re-locks every later step;
 * - completing a step unlocks the next one.
 */
export function applyStepStatus(steps: StepState, step: StepId, status: StepStatus): StepState {
  if (steps[step] === 'locked' && status !== 'locked') {
    throw new StepLockedError(step)
  }

  const next: StepState = { ...steps, [step]: status }
  const later = STEP_IDS.slice(STEP_IDS.indexOf(step) + 1)

  if (status === 'done') {
    const following = later[0]
    if (following && next[following] === 'locked') {
      next[following] = 'ready'
    }
    return next
  }

  // Moving a step back (or into running/error) invalidates everything after it.
  for (const laterStep of later) {
    next[laterStep] = 'locked'
  }
  return next
}

/** The step the app should open: the furthest step that is no longer locked. */
export function furthestUnlockedStep(steps: StepState): StepId {
  for (let index = STEP_IDS.length - 1; index >= 0; index -= 1) {
    const step = STEP_IDS[index]
    if (step && steps[step] !== 'locked') {
      return step
    }
  }
  return 'source'
}
