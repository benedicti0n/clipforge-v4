import { Player } from '@remotion/player'
import type { CaptionStyle } from '@shared/schemas/studio'
import { CaptionPreview } from '@video/CaptionPreview'

export function CaptionMiniPreview({ caption }: { caption: CaptionStyle }) {
  return (
    <Player
      component={CaptionPreview}
      inputProps={{ caption }}
      durationInFrames={54}
      fps={30}
      compositionWidth={320}
      compositionHeight={180}
      controls={false}
      loop
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
      acknowledgeRemotionLicense
      style={{ width: '100%', height: '100%' }}
    />
  )
}
