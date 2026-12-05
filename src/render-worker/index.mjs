/* global process */
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { bundle } from '@remotion/bundler'
import { ensureBrowser, makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer'

const port = process.parentPort
let cancelCurrent = null
let rendering = false

function send(message) {
  port.postMessage(message)
}

function log(line) {
  send({ type: 'log', line })
}

async function renderJob(job) {
  if (rendering) {
    send({ type: 'error', message: 'A render is already running in this worker' })
    return
  }
  rendering = true
  const started = Date.now()
  try {
    let bundleMs = 0
    let bundleCached = false
    if (existsSync(join(job.bundleDir, 'index.html'))) {
      bundleCached = true
      log('Remotion bundle cache hit.')
    } else {
      rmSync(job.bundleDir, { recursive: true, force: true })
      log('Bundling Remotion composition (cold)…')
      const bundleStart = Date.now()
      await bundle({
        entryPoint: job.entryPoint,
        outDir: job.bundleDir,
        webpackOverride: (config) => {
          const alias = {
            ...(config.resolve?.alias ?? {}),
            '@shared': resolve(job.appPath, 'src/shared'),
            '@video': resolve(job.appPath, 'src/remotion')
          }
          return {
            ...config,
            resolve: { ...config.resolve, alias }
          }
        }
      })
      bundleMs = Date.now() - bundleStart
      log(`Remotion bundle built in ${bundleMs} ms.`)
    }

    if (job.browserRoot) {
      mkdirSync(job.browserRoot, { recursive: true })
      const packageFile = join(job.browserRoot, 'package.json')
      if (!existsSync(packageFile)) {
        writeFileSync(
          packageFile,
          JSON.stringify({ name: 'clipforge-remotion-browser', private: true })
        )
      }
      process.chdir(job.browserRoot)
    }
    log('Ensuring Chrome Headless Shell is available…')
    const browserStart = Date.now()
    const browserStatus = await ensureBrowser()
    const browserExecutable = browserStatus.path
    const ensureBrowserMs = Date.now() - browserStart
    log(`Browser ready in ${ensureBrowserMs} ms.`)

    const { cancelSignal, cancel } = makeCancelSignal()
    cancelCurrent = cancel
    const composition = await selectComposition({
      serveUrl: job.bundleDir,
      id: job.compositionId,
      inputProps: job.inputProps,
      browserExecutable
    })

    const renderStart = Date.now()
    const common = {
      composition,
      serveUrl: job.bundleDir,
      inputProps: job.inputProps,
      outputLocation: job.outputLocation,
      codec: 'h264',
      audioCodec: 'aac',
      imageFormat: 'jpeg',
      jpegQuality: 90,
      chromiumOptions: { gl: 'angle' },
      browserExecutable,
      binariesDirectory: job.compositorDir ?? undefined,
      concurrency: job.concurrency,
      offthreadVideoCacheSizeInBytes: 512 * 1024 * 1024,
      cancelSignal,
      overwrite: true,
      onProgress: (progress) => {
        const elapsed = Date.now() - renderStart
        const etaMs =
          progress.progress > 0.01
            ? Math.max(0, Math.round((elapsed / progress.progress) * (1 - progress.progress)))
            : null
        send({
          type: 'progress',
          progress: progress.progress,
          renderedFrames: progress.renderedFrames,
          encodedFrames: progress.encodedFrames,
          etaMs
        })
      }
    }

    let encoder = 'videotoolbox'
    try {
      log('Rendering with VideoToolbox hardware acceleration…')
      await renderMedia({
        ...common,
        hardwareAcceleration: 'if-possible',
        videoBitrate: `${Math.round(job.videoBitrate / 1_000_000)}M`
      })
    } catch (error) {
      if (job.cancelled) throw error
      log(
        `Hardware encode failed (${error instanceof Error ? error.message : String(error)}); retrying with libx264.`
      )
      encoder = 'libx264'
      rmSync(job.outputLocation, { force: true })
      await renderMedia({
        ...common,
        hardwareAcceleration: 'disable',
        crf: 18,
        x264Preset: 'veryfast'
      })
    }

    const sizeBytes = statSync(job.outputLocation).size
    send({
      type: 'done',
      result: {
        sizeBytes,
        renderMs: Date.now() - renderStart,
        bundleMs,
        bundleCached,
        ensureBrowserMs,
        encoder,
        width: composition.width,
        height: composition.height,
        durationInFrames: composition.durationInFrames,
        fps: composition.fps
      }
    })
  } catch (error) {
    send({
      type: 'error',
      message: error instanceof Error ? error.message : String(error)
    })
  } finally {
    cancelCurrent = null
    rendering = false
    log(`Worker finished in ${Date.now() - started} ms.`)
  }
}

port.on('message', (event) => {
  const message = event.data
  if (!message || typeof message !== 'object') return
  if (message.type === 'render') {
    renderJob(message)
  } else if (message.type === 'cancel') {
    if (cancelCurrent) cancelCurrent()
    else send({ type: 'error', message: 'Render cancelled' })
  }
})
