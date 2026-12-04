import { AbsoluteFill, OffthreadVideo, Sequence, useVideoConfig } from 'remotion'
import type { ClipCompositionProps } from '@shared/schemas/studio'
import { mergeCaptionStyle } from '@shared/schemas/studio'
import {
  applyCaptionTextOverrides,
  buildCaptionPages,
  normalizeCaptionTexts
} from '@shared/studio/captions'
import { CaptionPageView } from './captions/CaptionPageView'

export function ClipComposition(props: ClipCompositionProps) {
  const { fps } = useVideoConfig()
  const caption = mergeCaptionStyle(props.caption, props.captionOverrides.style)
  const words = applyCaptionTextOverrides(
    normalizeCaptionTexts(props.words),
    props.captionOverrides.text
  )
  const pages = buildCaptionPages(words, caption.maxWordsPerPage, caption.combineMs)
  const trimBeforeFrames = Math.max(
    0,
    Math.round(((props.clipStartMs - props.cutStartMs) / 1000) * fps)
  )

  return (
    <AbsoluteFill style={{ backgroundColor: '#08080A' }}>
      <OffthreadVideo
        src={props.videoSrc}
        trimBefore={trimBeforeFrames}
        pauseWhenBuffering
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
      {pages.map((page, index) => {
        const from = Math.max(0, Math.round((page.startMs / 1000) * fps))
        const durationInFrames = Math.max(1, Math.round(((page.endMs - page.startMs) / 1000) * fps))
        return (
          <Sequence
            key={`${page.startMs}-${index}`}
            from={from}
            durationInFrames={durationInFrames}
            name={`Caption page ${index + 1}`}
          >
            <CaptionPageView page={page} caption={caption} />
          </Sequence>
        )
      })}
    </AbsoluteFill>
  )
}
