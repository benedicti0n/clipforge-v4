import { AudioLines, Braces, Captions, Clapperboard, Film, type LucideIcon } from 'lucide-react'
import type { StepId } from '@shared/ipc-contract'

export const STEP_ICONS: Record<StepId, LucideIcon> = {
  source: Film,
  transcription: AudioLines,
  clips: Braces,
  studio: Clapperboard,
  captions: Captions
}

export const STEP_HEADLINES: Record<StepId, string> = {
  source: 'Bring in a long-form video',
  transcription: 'Turn speech into timed text',
  clips: 'Find the moments worth clipping',
  studio: 'Cut it, caption it, style it',
  captions: 'Captions that sound human'
}

export const STEP_PLANS: Record<StepId, string[]> = {
  source: [
    'Drag & drop or browse MP4, MOV, MKV and WebM files',
    'Paste a YouTube link and download the best stream up to 1080p',
    'ffprobe info card with a local preview through the media server'
  ],
  transcription: [
    'Six Whisper model cards, downloaded once and cached locally',
    'Metal-accelerated whisper.cpp with live logs and cancel',
    'Word-level timestamps plus TXT and SRT export, or upload your own SRT'
  ],
  clips: [
    'OpenRouter Bible prompts tuned for short, medium and long clips',
    'Validated clips JSON with per-clip warnings and a fix-up retry',
    'Editable, sortable clips table with run history and JSON import'
  ],
  studio: [
    'VideoToolbox-accelerated cuts with configurable padding',
    'Remotion preview with word-synced caption presets',
    'Watermark, aspect ratios and a render queue to your output folder'
  ],
  captions: [
    'YouTube, Instagram, TikTok, LinkedIn and X in one pass',
    'Tone, hashtag count and CTA controls per clip',
    'Humanized copy that reads like a creator, saved next to each export'
  ]
}
