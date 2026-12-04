import { Composition } from 'remotion'
import type { ClipCompositionProps } from '@shared/schemas/studio'
import { CLIP_COMPOSITION_ID } from '@shared/schemas/studio'
import { ClipComposition } from './ClipComposition'
import { BUILTIN_CAPTION_PRESETS } from './presets'

const defaultProps: ClipCompositionProps = {
  videoSrc: '',
  fps: 30,
  width: 1920,
  height: 1080,
  cutStartMs: 0,
  clipStartMs: 0,
  clipEndMs: 5_000,
  words: [],
  caption: BUILTIN_CAPTION_PRESETS[0]!.style,
  captionOverrides: { style: {}, text: {} },
  watermark: null,
  aspect: 'source',
  framing: 'crop-center'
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
      calculateMetadata={({ props }) => ({
        durationInFrames: Math.max(
          1,
          Math.round(((props.clipEndMs - props.clipStartMs) / 1000) * props.fps)
        ),
        fps: props.fps,
        width: props.width,
        height: props.height
      })}
    />
  )
}
