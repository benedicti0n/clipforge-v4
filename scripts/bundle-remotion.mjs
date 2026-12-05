import { cp, mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { bundle } from '@remotion/bundler'

const root = process.cwd()
const out = resolve(root, 'out')
const bundleDir = resolve(out, 'remotion-bundle')
const started = Date.now()
await rm(bundleDir, { recursive: true, force: true })
await mkdir(bundleDir, { recursive: true })
await bundle({
  entryPoint: resolve(root, 'src/remotion/index.ts'),
  outDir: bundleDir,
  webpackOverride: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(config.resolve?.alias ?? {}),
        '@shared': resolve(root, 'src/shared'),
        '@video': resolve(root, 'src/remotion')
      }
    }
  })
})
await mkdir(resolve(out, 'render-worker'), { recursive: true })
await cp(resolve(root, 'src/render-worker/index.mjs'), resolve(out, 'render-worker/index.mjs'))
await mkdir(resolve(out, 'scripts'), { recursive: true })
for (const name of ['whisper-install.mjs', 'whisper-transcribe.mjs']) {
  await cp(resolve(root, 'scripts', name), resolve(out, 'scripts', name))
}
console.log(`[bundle-remotion] built in ${Date.now() - started} ms`)
