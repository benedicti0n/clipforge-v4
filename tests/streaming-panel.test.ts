import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isNearBottom } from '@shared/ui/scroll'

describe('streaming response panel', () => {
  it('uses a fixed 40vh height with its own vertical scroll', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/renderer/src/components/streaming-raw-panel.tsx'),
      'utf8'
    )
    expect(source).toContain('h-[40vh]')
    expect(source).toContain('min-h-[240px]')
    expect(source).toContain('max-h-[520px]')
    expect(source).toContain('overflow-y-auto')
    expect(source).toContain('[overflow-wrap:anywhere]')
    expect(source).toContain('Jump to latest')
  })

  it('stops auto-scrolling only when the user scrolls away from the bottom', () => {
    expect(isNearBottom(2_000, 1_960, 40)).toBe(true)
    expect(isNearBottom(2_000, 1_000, 400)).toBe(false)
    expect(isNearBottom(2_000, 1_900, 80)).toBe(true)
  })
})
