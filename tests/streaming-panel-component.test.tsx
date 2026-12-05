// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StreamingRawPanel } from '@renderer/components/streaming-raw-panel'

describe('StreamingRawPanel', () => {
  it('keeps a fixed-height scroll panel with 2,000 lines and no horizontal overflow', () => {
    const lines = Array.from({ length: 2_000 }, (_, index) => `line ${index + 1}`).join('\n')
    render(<StreamingRawPanel text={lines} streaming />)
    const panel = screen.getByTestId('streaming-panel')
    const scroll = screen.getByTestId('streaming-scroll')
    expect(panel.className).toContain('h-[40vh]')
    expect(panel.className).toContain('min-h-[240px]')
    expect(panel.className).toContain('max-h-[520px]')
    expect(panel.className).toContain('overflow-hidden')
    expect(scroll.className).toContain('overflow-y-auto')
    expect(scroll.className).toContain('overflow-x-hidden')
    expect(scroll.textContent).toContain('line 2000')
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
    expect(panel.className).toContain('h-[40vh]')
  })
})
