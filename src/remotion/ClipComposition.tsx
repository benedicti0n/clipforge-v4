import { useEffect, useState } from 'react'
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  OffthreadVideo,
  Sequence,
  useVideoConfig
} from 'remotion'
import type { ClipCompositionProps } from '@shared/schemas/studio'
import { mergeCaptionStyle } from '@shared/schemas/studio'
import { framingLayout } from '@shared/export'
import { trimBeforeFrames } from '@shared/studio/sync'
import {
  applyCaptionTextOverrides,
  buildCaptionPages,
  normalizeCaptionTexts
} from '@shared/studio/captions'
import { CaptionPageView } from './captions/CaptionPageView'
import { WatermarkLayer } from './WatermarkLayer'
import { waitForCaptionFonts } from './fonts'

export function ClipComposition(props: ClipCompositionProps) {
  const { fps, width, height, durationInFrames } = useVideoConfig()
  const [fontHandle] = useState(() => delayRender('Loading caption and watermark fonts'))

  useEffect(() => {
    waitForCaptionFonts()
      .catch(() => undefined)
      .finally(() => continueRender(fontHandle))
  }, [fontHandle])
  const caption = mergeCaptionStyle(props.caption, props.captionOverrides.style)
  const words = applyCaptionTextOverrides(
    normalizeCaptionTexts(props.words),
    props.captionOverrides.text
  )
  const pages = buildCaptionPages(words, caption.maxWordsPerPage, caption.combineMs)
  const trimBefore = trimBeforeFrames(props.clipStartMs, props.cutStartMs, fps)
  const layout = framingLayout(
    props.sourceWidth,
    props.sourceHeight,
    width,
    height,
    props.format.panX,
    props.format.panY
  )

  const video = (kind: 'cover' | 'fit', options: { muted?: boolean; filter?: string } = {}) => {
    const rect = kind === 'cover' ? layout.cover : layout.fit
    const scale = rect.width / props.sourceWidth
    return (
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: props.sourceWidth,
          height: props.sourceHeight,
          transformOrigin: 'top left',
          transform: `translate(${rect.left}px, ${rect.top}px) scale(${scale})`,
          overflow: 'hidden',
          filter: options.filter
        }}
      >
        <OffthreadVideo
          src={props.videoSrc}
          trimBefore={trimBefore}
          pauseWhenBuffering
          muted
          style={{ width: '100%', height: '100%', objectFit: 'fill' }}
        />
      </div>
    )
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#08080A', overflow: 'hidden' }}>
      <Audio src={props.videoSrc} trimBefore={trimBefore} durationInFrames={durationInFrames} />
      {props.format.framing === 'fit-blur' && (
        <>
          {video('cover', { muted: true, filter: 'blur(24px) brightness(0.55)' })}
          {video('fit')}
        </>
      )}
      {props.format.framing === 'fit-black' && video('fit')}
      {props.format.framing === 'crop-center' && video('cover')}

      {props.watermark && (
        <WatermarkLayer config={props.watermark} outputWidth={width} outputHeight={height} />
      )}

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
