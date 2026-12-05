import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { fitTextOnNLines } from '@remotion/layout-utils'
import type { CSSProperties } from 'react'
import type { CaptionStyle } from '@shared/schemas/studio'
import { captionFontPx } from '@shared/studio/player'
import type { CaptionPage } from '@shared/studio/captions'
import { fontFamilyFor } from '../fonts'

function hexToRgba(color: string, opacity: number): string {
  const hex = color.replace('#', '')
  if (hex.length !== 6) return color
  const r = Number.parseInt(hex.slice(0, 2), 16)
  const g = Number.parseInt(hex.slice(2, 4), 16)
  const b = Number.parseInt(hex.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

function pageOpacity(style: CaptionStyle, frame: number): number {
  if (style.animation !== 'fade') return 1
  return interpolate(frame, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
}

export function CaptionPageView({
  page,
  caption,
  fontScale = 1
}: {
  page: CaptionPage
  caption: CaptionStyle
  fontScale?: number
}) {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const unit = Math.min(width, height)
  const scale = unit / 1080
  const timeMs = page.startMs + (frame / fps) * 1000
  const found = page.words.findIndex((word) => timeMs >= word.startMs && timeMs < word.endMs)
  const activeIndex =
    found >= 0 ? found : timeMs < page.words[0]!.startMs ? -1 : page.words.length - 1

  const alignItems =
    caption.position === 'top'
      ? 'flex-start'
      : caption.position === 'middle'
        ? 'center'
        : 'flex-end'

  const middleShift = caption.position === 'middle' ? (caption.offsetPercent - 50) * 2 : 0
  const container: CSSProperties = {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    justifyContent: 'center',
    alignItems,
    paddingTop:
      caption.position === 'top'
        ? `${caption.offsetPercent}%`
        : middleShift > 0
          ? `${middleShift}%`
          : 0,
    paddingBottom:
      caption.position === 'bottom'
        ? `${caption.offsetPercent}%`
        : middleShift < 0
          ? `${-middleShift}%`
          : 0,
    paddingLeft: '4%',
    paddingRight: '4%',
    opacity: pageOpacity(caption, frame),
    pointerEvents: 'none'
  }

  const baseFontSize = captionFontPx(caption.fontSize, width, height) * fontScale
  const fitted = fitTextOnNLines({
    text: page.words.map((word) => word.text).join(''),
    maxLines: 2,
    maxBoxWidth: width * 0.9,
    fontFamily: fontFamilyFor(caption.fontFamily),
    fontWeight: caption.fontWeight,
    maxFontSize: baseFontSize,
    textTransform: caption.textTransform,
    validateFontIsLoaded: false
  })
  const fontSize = Math.min(baseFontSize, fitted.fontSize)

  const box: CSSProperties = {
    display: 'inline-block',
    maxWidth: '90%',
    textAlign: 'center',
    fontFamily: fontFamilyFor(caption.fontFamily),
    fontSize: `${fontSize}px`,
    fontWeight: caption.fontWeight,
    lineHeight: 1.16,
    textTransform: caption.textTransform,
    color: caption.textColor,
    whiteSpace: 'pre-wrap',
    ...(caption.background
      ? {
          backgroundColor: hexToRgba(caption.background.color, caption.background.opacity),
          borderRadius: `${caption.background.radius * scale}px`,
          padding: `${caption.background.paddingY * scale}px ${caption.background.paddingX * scale}px`
        }
      : {}),
    ...(caption.shadow
      ? {
          textShadow: `${caption.shadow.offsetX * scale}px ${caption.shadow.offsetY * scale}px ${caption.shadow.blur * scale}px ${caption.shadow.color}`
        }
      : {}),
    ...(caption.strokeWidth > 0
      ? {
          WebkitTextStroke: `${caption.strokeWidth * scale}px ${caption.strokeColor}`
        }
      : {})
  }

  return (
    <div style={container}>
      <div style={box}>
        {page.words.map((word, index) => {
          const active = index === activeIndex
          const spoken = index < activeIndex
          const wordStartFrame = Math.max(
            0,
            Math.round(((word.startMs - page.startMs) / 1000) * fps)
          )
          const elapsed = Math.max(0, frame - wordStartFrame)
          const progress = Math.min(1, elapsed / Math.max(1, fps * 0.22))
          const pulse = Math.sin(progress * Math.PI)

          let transform: string | undefined
          if (active && caption.animation === 'pop') transform = `scale(${1 + pulse * 0.16})`
          if (active && caption.animation === 'bounce') transform = `translateY(${-pulse * 12}px)`

          const color =
            caption.animation === 'karaoke'
              ? active || spoken
                ? caption.activeColor
                : caption.textColor
              : active
                ? caption.activeColor
                : caption.textColor

          const isBox = active && caption.animation === 'box'
          return (
            <span
              key={`${word.index}-${index}`}
              style={{
                display: 'inline-block',
                transform,
                color: isBox ? caption.textColor : color,
                backgroundColor: isBox ? caption.activeColor : undefined,
                borderRadius: isBox ? `${10 * scale}px` : undefined,
                padding: isBox ? `0 ${10 * scale}px` : undefined,
                WebkitTextStroke: isBox ? '0px transparent' : undefined
              }}
            >
              {word.text}
            </span>
          )
        })}
      </div>
    </div>
  )
}
