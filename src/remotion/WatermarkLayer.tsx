import { Img } from 'remotion'
import type { CSSProperties } from 'react'
import type { WatermarkConfig } from '@shared/schemas/studio'
import { watermarkLayout } from '@shared/export'
import { fontFamilyFor } from './fonts'

export function WatermarkLayer({
  config,
  outputWidth,
  outputHeight
}: {
  config: WatermarkConfig
  outputWidth: number
  outputHeight: number
}) {
  if (config.type === 'none') return null
  const layout = watermarkLayout({
    position: config.position,
    marginPercent: config.marginPercent,
    outputWidth,
    outputHeight,
    sizePercent: config.sizePercent,
    kind: config.type === 'image' ? 'image' : 'text'
  })
  const shared: CSSProperties = {
    position: 'absolute',
    opacity: config.opacity,
    maxWidth: layout.maxWidth
  }

  if (config.type === 'image') {
    if (!config.imagePath) return null
    return (
      <Img
        src={config.imagePath}
        style={{
          ...shared,
          left: layout.left,
          right: layout.right,
          top: layout.top,
          bottom: layout.bottom,
          transform: layout.transform,
          width: layout.width,
          height: 'auto'
        }}
      />
    )
  }

  return (
    <div
      style={{
        ...shared,
        left: layout.left,
        right: layout.right,
        top: layout.top,
        bottom: layout.bottom,
        transform: layout.transform,
        fontFamily: fontFamilyFor(config.fontFamily),
        fontWeight: config.fontWeight,
        fontSize: layout.fontSize,
        color: config.color,
        whiteSpace: 'nowrap',
        lineHeight: 1.1,
        ...(config.strokeEnabled && config.strokeWidth > 0
          ? { WebkitTextStroke: `${config.strokeWidth}px ${config.strokeColor}` }
          : {}),
        ...(config.shadow
          ? {
              textShadow: `${config.shadow.offsetX}px ${config.shadow.offsetY}px ${config.shadow.blur}px ${config.shadow.color}`
            }
          : {})
      }}
    >
      {config.text}
    </div>
  )
}
