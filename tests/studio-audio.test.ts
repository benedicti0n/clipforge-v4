import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('Clip Studio audio', () => {
  it('plays a dedicated audio track from the source at the same trim', () => {
    const source = readFileSync(join(process.cwd(), 'src/remotion/ClipComposition.tsx'), 'utf8')
    expect(source).toContain('<Audio')
    expect(source).toContain('src={props.videoSrc}')
    expect(source).toContain('trimBefore={trimBefore}')
    expect(source).toContain('durationInFrames={durationInFrames}')
    expect(source).toContain('muted')
  })
})
