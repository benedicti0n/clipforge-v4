import { Composition } from 'remotion'
import type { ClipCompositionProps } from '@shared/schemas/studio'
import { DEFAULT_FORMAT } from '@shared/schemas/studio'
import { CLIP_COMPOSITION_ID } from '@shared/schemas/studio'
import { outputSizeFor } from '@shared/export'
import { ClipComposition } from './ClipComposition'
import { BUILTIN_CAPTION_PRESETS } from './presets'

const defaultProps: ClipCompositionProps = {
  videoSrc: '',
  fps: 30,
  width: 1920,
  height: 1080,
  sourceWidth: 1920,
  sourceHeight: 1080,
  cutStartMs: 0,
  clipStartMs: 0,
  clipEndMs: 5_000,
  words: [],
  caption: BUILTIN_CAPTION_PRESETS[0]!.style,
  captionOverrides: { style: {}, text: {} },
  watermark: null,
  format: DEFAULT_FORMAT
}

export function RemotionRoot() {
  return (
    <Composition
      id={CLIP_COMPOSITION_ID}
      component={ClipComposition}
      durationInFrames={150}
      fps={30}
      width={1920}
      height={1080}
      defaultProps={defaultProps}
      calculateMetadata={({ props }) => {
        const output = outputSizeFor(
          props.format.aspect,
          props.sourceWidth,
          props.sourceHeight,
          props.format.matchSource
        )
        return {
          durationInFrames: Math.max(
            1,
            Math.round(((props.clipEndMs - props.clipStartMs) / 1000) * props.fps)
          ),
          fps: props.fps,
          width: output.width,
          height: output.height
        }
      }}
    />
  )
}
