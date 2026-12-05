import { AbsoluteFill, Sequence } from 'remotion'
import type { CaptionStyle } from '@shared/schemas/studio'
import type { CaptionPage } from '@shared/studio/captions'
import { CaptionPageView } from './captions/CaptionPageView'

const previewPage: CaptionPage = {
  startMs: 0,
  endMs: 1_800,
  text: 'Make every word count',
  words: [
    { text: 'Make', startMs: 0, endMs: 400, confidence: 1, index: 0 },
    { text: ' every', startMs: 400, endMs: 800, confidence: 1, index: 1 },
    { text: ' word', startMs: 800, endMs: 1_200, confidence: 1, index: 2 },
    { text: ' count', startMs: 1_200, endMs: 1_800, confidence: 1, index: 3 }
  ]
}

export function CaptionPreview({
  caption,
  fontScale = 2.2
}: {
  caption: CaptionStyle
  fontScale?: number
}) {
  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(135deg, #3a3d46 0%, #24262c 100%)'
      }}
    >
      <Sequence durationInFrames={54} name="Caption preview">
        <CaptionPageView page={previewPage} caption={caption} fontScale={fontScale} />
      </Sequence>
    </AbsoluteFill>
  )
}
