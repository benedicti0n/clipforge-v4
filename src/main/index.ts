import { app, BrowserWindow, Notification, shell } from 'electron'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Doctor } from './doctor'
import { registerIpcHandlers } from './ipc'
import { JobManager } from './jobs/job-manager'
import { MediaServer } from './media-server'
import { buildAppPaths, ensureAppPaths } from './paths'
import { ClipsService } from './services/clips'
import { CutterService } from './services/cutter'
import { StudioService } from './services/studio'
import { ExportService } from './services/export'
import { CaptionsService } from './services/captions'
import { recoverProjects } from './recovery'
import { runtimeResources } from './resources'
import { AppLogger } from './logger'
import { applyImmediateModelDefaults, reconcileModelDefaults } from './model-defaults'
import { WatermarkStore } from './services/watermark'
import { findPromptsDir, PromptStore } from './services/prompt-store'
import { OpenRouterClient } from './services/openrouter'
import { SourceService } from './services/source'
import { WhisperService } from './services/whisper'
import { ProjectStore } from './stores/project-store'
import { safeStorageEncryptor } from './stores/safe-storage-encryptor'
import { SecretStore } from './stores/secret-store'
import { SettingsStore } from './stores/settings-store'
import { IPC, JOB_EVENT_CHANNEL } from '@shared/ipc-channels'

app.setName('ClipForge')
app.setPath('userData', join(app.getPath('appData'), 'ClipForge'))

const isDev = !app.isPackaged
if (isDev) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.CLIPFORGE_DEBUG_PORT ?? '9223')
}

let mainWindow: BrowserWindow | null = null
let mediaServer: MediaServer | null = null
let jobManager: JobManager | null = null
let shuttingDown = false

async function bootstrap(): Promise<void> {
  const paths = buildAppPaths({ homeDir: homedir(), appDataDir: app.getPath('appData') })
  await ensureAppPaths(paths)

  const settings = new SettingsStore(paths.settingsFile, {
    workspaceDir: paths.workspaceDir,
    outputDir: paths.outputDir
  })
  await settings.init()
  await applyImmediateModelDefaults(settings)

  const secrets = new SecretStore(paths.secretsFile, safeStorageEncryptor)
  await secrets.init()

  const projects = new ProjectStore({
    getWorkspaceDir: () => settings.get().workspaceDir,
    trashItem: (path) => shell.trashItem(path),
    getLastProjectId: () => settings.get().lastProjectId,
    setLastProjectId: async (id) => {
      await settings.setLastProjectId(id)
    }
  })

  const media = new MediaServer({
    getRoots: () => [
      settings.get().workspaceDir,
      settings.get().outputDir,
      paths.watermarksDir,
      paths.thumbnailsDir
    ],
    getExtraAllowedFiles: () => projects.getReferencedSourcePaths()
  })
  const address = await media.start()
  mediaServer = media

  const doctor = new Doctor({
    userDataDir: paths.userDataDir,
    getWorkspaceDir: () => settings.get().workspaceDir
  })

  const jobs = new JobManager()
  jobManager = jobs
  jobs.on('event', (event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(JOB_EVENT_CHANNEL, event)
    }
  })

  const source = new SourceService({
    userDataDir: paths.userDataDir,
    settings,
    projects,
    jobs
  })
  const resources = runtimeResources(app, paths, findPromptsDir)
  const whisper = new WhisperService({
    userDataDir: paths.userDataDir,
    appPath: app.getAppPath(),
    scriptsDir: resources.scriptsDir,
    settings,
    projects,
    jobs
  })
  const prompts = new PromptStore({
    builtinDir: resources.promptsDir,
    customDir: join(paths.promptsDir, 'custom')
  })
  const openrouter = new OpenRouterClient({
    cacheFile: join(paths.cacheDir, 'openrouter-models.json')
  })
  const logger = new AppLogger(paths.logsDir)
  await logger.init()
  void reconcileModelDefaults(settings, openrouter).catch((error) => {
    logger.log(`model defaults: ${error instanceof Error ? error.message : String(error)}`)
  })
  process.on('uncaughtException', (error) =>
    logger.log(`uncaughtException: ${error.stack ?? error.message}`)
  )
  process.on('unhandledRejection', (reason) => logger.log(`unhandledRejection: ${String(reason)}`))
  jobs.on('event', (event) => {
    if (event.kind === 'status') {
      logger.log(
        `job ${event.jobId} ${event.type} ${event.status}${event.error ? `: ${event.error.message}` : ''}`
      )
    }
    if (event.type === 'studio.export' && event.kind === 'progress') {
      mainWindow?.setProgressBar(event.progress)
    }
    if (
      event.type === 'studio.export' &&
      event.kind === 'status' &&
      (event.status === 'done' || event.status === 'failed' || event.status === 'cancelled')
    ) {
      mainWindow?.setProgressBar(-1)
      if (event.status === 'done' && !jobs.hasPendingJob('studio.export')) {
        new Notification({
          title: 'ClipForge',
          body: 'All exports finished.'
        }).show()
      }
    }
  })
  await recoverProjects(projects, settings)
  const clips = new ClipsService({
    userDataDir: paths.userDataDir,
    settings,
    projects,
    secrets,
    jobs,
    whisper,
    prompts,
    openrouter
  })
  clips.on('event', (event) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC.clipsEvent, event)
    }
  })
  const watermarks = new WatermarkStore({
    userDataDir: paths.userDataDir,
    watermarksDir: paths.watermarksDir,
    profilesFile: paths.watermarkProfilesFile,
    settings
  })
  const cutter = new CutterService({ userDataDir: paths.userDataDir, settings })
  const studio = new StudioService({
    userDataDir: paths.userDataDir,
    settings,
    projects,
    clips,
    cutter,
    jobs,
    presetsDir: paths.captionPresetsDir,
    watermarks,
    mediaUrl: (absolutePath) => media.urlFor(absolutePath)
  })

  const exporter = new ExportService({
    userDataDir: paths.userDataDir,
    appPath: app.getAppPath(),
    workerPath: resources.renderWorkerPath,
    bundleDirOverride: resources.remotionBundleDir,
    browserRoot: resources.browserRoot,
    compositorDir: resources.compositorDir,
    settings,
    projects,
    studio,
    jobs
  })

  const captions = new CaptionsService({
    settings,
    projects,
    studio,
    prompts,
    openrouter,
    secrets,
    jobs
  })

  registerIpcHandlers({
    paths,
    settings,
    secrets,
    projects,
    jobs,
    media,
    doctor,
    source,
    whisper,
    clips,
    openrouter,
    prompts,
    studio,
    watermarks,
    exporter,
    captions,
    isDev
  })

  createWindow()

  console.log(
    `[clipforge] ready · node ${process.versions.node} ${process.arch} · electron ${
      process.versions.electron
    } ${process.arch}`
  )
  if (isDev) {
    console.log(`[clipforge] media server ${address.baseUrl} (token hidden from logs)`)
  }
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1100,
    minHeight: 760,
    title: 'ClipForge v4',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#211f1e',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  })

  mainWindow = window

  window.once('ready-to-show', () => {
    window.show()
  })

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl && url.startsWith(devUrl)) return
    if (url.startsWith('file://')) return
    event.preventDefault()
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (isDev && devUrl) {
    void window.loadURL(devUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) {
      createWindow()
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app
    .whenReady()
    .then(() => {
      if (isDev && process.platform === 'darwin') {
        const icon = join(app.getAppPath(), 'build', 'icon.png')
        if (existsSync(icon)) app.dock?.setIcon(icon)
      }
      return bootstrap()
    })
    .catch((error) => {
      console.error('[clipforge] failed to start', error)
      app.quit()
    })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    if (shuttingDown) return
    shuttingDown = true
    jobManager?.cancelAll()
    void mediaServer?.stop()
  })
}
