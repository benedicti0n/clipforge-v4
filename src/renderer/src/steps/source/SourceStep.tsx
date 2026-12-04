import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  Copy,
  Download,
  FileVideo,
  HardDrive,
  Loader2,
  MonitorPlay,
  RefreshCw,
  Trash2,
  Video
} from 'lucide-react'
import { toast } from 'sonner'
import { STEP_NUMBERS, type StepStatus } from '@shared/project-steps'
import { formatShort } from '@shared/time'
import type { Project, SourceInspect } from '@shared/ipc-contract'
import type { YtdlpStatus } from '@shared/schemas/source'
import { parseYouTubeUrl, YouTubeUrlError } from '@shared/youtube'
import { call } from '@renderer/lib/api'
import { errorMessage } from '@renderer/lib/format'
import { cn } from '@renderer/lib/utils'
import { useAppStore, type CurrentJob } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Progress } from '@renderer/components/ui/progress'

interface SourceStepProps {
  project: Project
}

const LARGE_FILE = 4 * 1024 ** 3

const STATUS_CLASS: Record<StepStatus, string> = {
  locked: 'border-border text-muted-foreground',
  ready: 'border-border text-muted-foreground',
  running: 'border-primary/30 bg-[var(--accent-soft)] text-accent',
  done: 'border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.12)] text-[var(--success)]',
  error: 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.1)] text-[var(--danger)]'
}

const STATUS_LABEL: Record<StepStatus, string> = {
  locked: 'Locked',
  ready: 'Ready',
  running: 'Running',
  done: 'Done',
  error: 'Error'
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return '—'
  let value = bytes
  let unit = 0
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit >= 2 ? 1 : 0)} ${units[unit]}`
}

function jobForSource(job: CurrentJob | null, projectId: string): CurrentJob | null {
  if (!job) return null
  if (job.projectId && job.projectId !== projectId) return null
  return job.type.startsWith('source.') || job.type.startsWith('ytdlp.') ? job : null
}

function SourceJobBanner({ job }: { job: CurrentJob }) {
  const cancelJob = useAppStore((state) => state.cancelJob)
  const setLogsOpen = useAppStore((state) => state.setLogsOpen)
  const running = job.status === 'running' || job.status === 'queued'
  const failed = job.status === 'failed'
  const latest = job.logs.at(-1)?.line ?? 'Starting job…'

  return (
    <Card
      className={cn(
        'flex flex-col gap-3 border-border/70 p-4',
        failed && 'border-[rgba(239,107,107,0.3)] bg-[rgba(239,107,107,0.04)]'
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            'grid size-8 place-items-center rounded-full border',
            failed
              ? 'border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.1)] text-[var(--danger)]'
              : 'border-primary/30 bg-[var(--accent-soft)] text-accent'
          )}
        >
          {running ? (
            <Loader2 className="size-4 animate-spin" />
          ) : failed ? (
            <AlertTriangle className="size-4" />
          ) : (
            <CheckCircle2 className="size-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12px] font-medium">
            {job.type === 'source.youtube'
              ? 'YouTube download'
              : job.type === 'source.upload'
                ? 'Preparing source'
                : job.type === 'ytdlp.install'
                  ? 'Installing yt-dlp'
                  : 'Updating yt-dlp'}
            <Badge variant={failed ? 'danger' : running ? 'default' : 'secondary'}>
              {job.status}
            </Badge>
            <span className="font-mono text-[10px] text-muted-foreground">
              {Math.round(job.progress * 100)}%
            </span>
          </div>
          <div
            className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground"
            title={latest}
          >
            {job.error ?? latest}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[10.5px]"
            onClick={() => setLogsOpen(true)}
          >
            Logs
          </Button>
          {running && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 border-[rgba(239,107,107,0.3)] px-2.5 text-[10.5px] text-[var(--danger)]"
              onClick={() => void cancelJob()}
            >
              Cancel
            </Button>
          )}
        </div>
      </div>
      {running && <Progress value={job.progress * 100} className="h-1" />}
    </Card>
  )
}

function YtdlpFooter({ status, busy }: { status: YtdlpStatus | null; busy: boolean }) {
  const installYtdlp = useAppStore((state) => state.installYtdlp)
  const updateYtdlp = useAppStore((state) => state.updateYtdlp)

  const copyCommand = async (command: string): Promise<void> => {
    await call(window.api.system.copyText(command))
    toast.success('Update command copied')
  }

  const install = async (): Promise<void> => {
    const ok = await installYtdlp()
    if (ok) toast.message('Downloading the official yt-dlp_macos binary…')
  }

  const update = async (): Promise<void> => {
    const command = await updateYtdlp()
    if (command) {
      await copyCommand(command)
      toast.info('Homebrew owns this yt-dlp', { description: command })
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/55 bg-card/35 px-4 py-2.5 text-[10.5px] text-muted-foreground">
      <span
        className={cn(
          'size-1.5 rounded-full',
          status?.available ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'
        )}
      />
      <span className="font-medium text-foreground/85">
        {status
          ? status.available
            ? `yt-dlp ${status.version}`
            : 'yt-dlp not installed'
          : 'Checking yt-dlp…'}
      </span>
      {status?.available && (
        <span className="rounded-full border border-border/60 px-2 py-0.5 text-[9px] uppercase tracking-wider">
          {status.source === 'homebrew' ? 'Homebrew' : status.managed ? 'managed' : 'PATH'}
        </span>
      )}
      <span className="ml-auto flex items-center gap-2">
        {!status ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : !status.available ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-[10.5px]"
            disabled={busy}
            onClick={() => void install()}
          >
            <Download className="size-3" />
            Install yt-dlp
          </Button>
        ) : status.managed ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 text-[10.5px]"
            disabled={busy}
            onClick={() => void update()}
          >
            <RefreshCw className="size-3" />
            Update
          </Button>
        ) : status.updateCommand ? (
          <button
            type="button"
            onClick={() => void copyCommand(status.updateCommand as string)}
            className="flex items-center gap-1.5 rounded-md border border-border/60 bg-background/40 px-2 py-1 font-mono text-[10px] transition hover:border-primary/30 hover:text-foreground"
          >
            {status.updateCommand}
            <Copy className="size-3" />
          </button>
        ) : null}
      </span>
    </div>
  )
}

export function SourceStep({ project }: SourceStepProps) {
  const settings = useAppStore((state) => state.settings)
  const job = useAppStore((state) => state.currentJob)
  const ytdlpStatus = useAppStore((state) => state.ytdlpStatus)
  const refreshYtdlpStatus = useAppStore((state) => state.refreshYtdlpStatus)
  const startSourceUpload = useAppStore((state) => state.startSourceUpload)
  const startSourceYoutube = useAppStore((state) => state.startSourceYoutube)
  const removeSource = useAppStore((state) => state.removeSource)
  const setActiveStep = useAppStore((state) => state.setActiveStep)

  const inputRef = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const source = project.source
  const sourceJob = jobForSource(job, project.id)
  const runningSourceJob = Boolean(
    sourceJob && (sourceJob.status === 'running' || sourceJob.status === 'queued')
  )
  const stepStatus = project.steps.source
  const displayStatus: StepStatus = runningSourceJob ? 'running' : stepStatus

  useEffect(() => {
    void refreshYtdlpStatus()
  }, [refreshYtdlpStatus])

  useEffect(() => {
    let active = true
    async function resolveUrls(): Promise<void> {
      if (!source) {
        setPreviewUrl(null)
        setImageUrl(null)
        return
      }
      try {
        const [video, image] = await Promise.all([
          call(window.api.media.url(source.path)),
          source.thumbnailPath
            ? call(window.api.media.url(source.thumbnailPath))
            : source.posterPath
              ? call(window.api.media.url(source.posterPath))
              : Promise.resolve(null)
        ])
        if (active) {
          setPreviewUrl(video)
          setImageUrl(image)
        }
      } catch {
        if (active) {
          setPreviewUrl(null)
          setImageUrl(null)
        }
      }
    }
    void resolveUrls()
    return () => {
      active = false
    }
  }, [source])

  const acceptPath = async (filePath: string): Promise<void> => {
    if (runningSourceJob) return
    setBusy(true)
    try {
      const inspect: SourceInspect = await call(window.api.source.inspect(filePath))
      if (!inspect.accepted) {
        toast.error(inspect.reason ?? 'Unsupported video type')
        return
      }
      if (inspect.sizeBytes > LARGE_FILE) {
        toast.warning(`${formatBytes(inspect.sizeBytes)} is a large file`, {
          description: 'There is no hard limit, but copying and probing may take a while.'
        })
      }
      const started = await startSourceUpload(inspect.path)
      if (!started) return
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const acceptFiles = async (files: FileList | null): Promise<void> => {
    const file = files?.[0]
    if (!file) return
    const filePath = window.api.files.getPathForFile(file)
    if (!filePath) {
      toast.error('Could not read that file’s path. Use Browse instead.')
      return
    }
    await acceptPath(filePath)
  }

  const startYoutube = async (): Promise<void> => {
    if (!url.trim() || busy || runningSourceJob) return
    try {
      parseYouTubeUrl(url)
    } catch (error) {
      toast.error(error instanceof YouTubeUrlError ? error.message : 'Invalid YouTube URL')
      return
    }
    setBusy(true)
    const started = await startSourceYoutube(url.trim())
    setBusy(false)
    if (started) {
      toast.message('YouTube download queued', {
        description: 'Metadata, download and probe progress will appear here and in Job logs.'
      })
    }
  }

  const openFilePicker = (): void => {
    if (!runningSourceJob) inputRef.current?.click()
  }

  const confirmReplace = (): void => {
    setReplaceOpen(false)
    inputRef.current?.click()
  }

  const confirmRemove = async (): Promise<void> => {
    const ok = await removeSource()
    if (ok) setRemoveOpen(false)
  }

  return (
    <div className="fade-up space-y-5">
      <input
        ref={inputRef}
        type="file"
        accept=".mp4,.mov,.m4v,.mkv,.webm,video/*"
        className="hidden"
        onChange={(event) => {
          void acceptFiles(event.target.files)
          event.target.value = ''
        }}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-border/70 bg-background/30 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Step 0{STEP_NUMBERS.source} of 05
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium',
                STATUS_CLASS[displayStatus]
              )}
            >
              {runningSourceJob && <Loader2 className="size-3 animate-spin" />}
              {stepStatus === 'done' && !runningSourceJob && <CheckCircle2 className="size-3" />}
              {runningSourceJob ? STATUS_LABEL.running : STATUS_LABEL[stepStatus]}
            </span>
            <span className="rounded-full border border-border/60 px-2.5 py-1 text-[10px] text-muted-foreground">
              Phase 1
            </span>
          </div>
          <h1 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[32px]">
            {source ? 'Your source is ready' : 'Bring in a long-form video'}
          </h1>
          <p className="mt-1.5 max-w-[620px] text-[13px] leading-relaxed text-muted-foreground">
            {source
              ? 'Check the probe details and preview, then continue to transcription. You can replace or remove the source at any time.'
              : 'Drop a local video or paste a YouTube link. ClipForge clones it into the project when possible, probes it locally and never uploads your media.'}
          </p>
        </div>
        {source && (
          <Button size="lg" className="gap-2" onClick={() => setActiveStep('transcription')}>
            Continue to Transcription
            <ArrowRight className="size-4" />
          </Button>
        )}
      </div>

      {sourceJob && (runningSourceJob || sourceJob.status === 'failed') && (
        <SourceJobBanner job={sourceJob} />
      )}

      {source ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(330px,0.85fr)]">
          <Card className="overflow-hidden p-3">
            <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
              {previewUrl ? (
                <video
                  key={previewUrl}
                  src={previewUrl}
                  poster={imageUrl ?? undefined}
                  controls
                  preload="metadata"
                  className="size-full object-contain"
                />
              ) : (
                <div className="flex size-full items-center justify-center text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              )}
            </div>
            <div className="flex items-start justify-between gap-3 p-2 pt-3">
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium">
                  {source.title ?? 'Untitled video'}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                  <MonitorPlay className="size-3" />
                  {source.kind === 'youtube' ? 'YouTube download' : 'Local upload'} ·{' '}
                  {formatBytes(source.sizeBytes)}
                </div>
              </div>
              <Badge variant={source.kind === 'youtube' ? 'danger' : 'secondary'}>
                {source.kind === 'youtube'
                  ? 'YouTube'
                  : project.uploadModeUsed === 'reference'
                    ? 'Reference'
                    : 'Copy'}
              </Badge>
            </div>
          </Card>

          <div className="flex flex-col gap-4">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-[13px] font-semibold">
                  <FileVideo className="size-4 text-accent" />
                  Source details
                </h2>
                <Badge variant="success">Probed</Badge>
              </div>
              <dl className="mt-4 space-y-2.5 text-[11px]">
                {[
                  ['Duration', formatShort(source.durationMs)],
                  ['Resolution', `${source.width}×${source.height}`],
                  ['Frame rate', `${Math.round(source.fps * 100) / 100} fps`],
                  ['Video codec', source.videoCodec ?? '—'],
                  ['Audio codec', source.audioCodec ?? 'no audio'],
                  ['Bitrate', source.bitrate ? `${Math.round(source.bitrate / 1000)} kbps` : '—'],
                  ['Size', formatBytes(source.sizeBytes)],
                  ['Rotation', `${source.rotation ?? 0}°`]
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-mono text-[10.5px] text-foreground/90">{value}</dd>
                  </div>
                ))}
              </dl>
              {source.url && (
                <div className="mt-4 truncate rounded-lg border border-border/50 bg-background/30 px-2.5 py-2 font-mono text-[9.5px] text-muted-foreground">
                  {source.url}
                </div>
              )}
              {source.videoCodec && /^(av1|vp9)/i.test(source.videoCodec) && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-[rgba(229,181,103,0.25)] bg-[rgba(229,181,103,0.07)] px-2.5 py-2 text-[10px] leading-relaxed text-[var(--warning)]">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  This codec has no hardware decode on M1; cutting will be slower.
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-border/50 pt-4">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 gap-1.5"
                  disabled={runningSourceJob}
                  onClick={() => setReplaceOpen(true)}
                >
                  <RefreshCw className="size-3.5" />
                  Replace source
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5 text-[var(--danger)] hover:text-[var(--danger)]"
                  disabled={runningSourceJob}
                  onClick={() => setRemoveOpen(true)}
                >
                  <Trash2 className="size-3.5" />
                  Remove
                </Button>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <HardDrive className="size-3.5" />
                On this Mac
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {project.uploadModeUsed === 'reference'
                  ? 'This file is referenced in place. Remove never deletes your original.'
                  : source.kind === 'youtube'
                    ? 'The downloaded video and its thumbnail are stored in the project folder. Probe and poster are local.'
                    : 'The video is cloned into the project folder. The original is untouched.'}{' '}
                Probe and poster are local.
              </p>
              <div
                className="mt-3 truncate font-mono text-[9.5px] text-muted-foreground/80"
                title={source.path}
              >
                {source.path}
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(330px,0.85fr)]">
          <Card
            onDragOver={(event) => {
              event.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node)) return
              setDragActive(false)
            }}
            onDrop={(event) => {
              event.preventDefault()
              setDragActive(false)
              void acceptFiles(event.dataTransfer.files)
            }}
            className={cn(
              'relative flex min-h-[330px] flex-col items-center justify-center overflow-hidden border-2 border-dashed p-8 text-center transition-colors',
              dragActive
                ? 'border-primary/70 bg-[var(--accent-soft)]'
                : 'border-border/70 bg-card/40 hover:border-border'
            )}
          >
            <div className="pointer-events-none absolute inset-x-10 top-0 h-40 rounded-full bg-primary/10 blur-3xl" />
            <div className="relative grid size-16 place-items-center rounded-2xl border border-primary/20 bg-gradient-to-br from-[rgba(124,127,242,0.2)] to-transparent text-accent">
              <CloudUpload className="size-7" strokeWidth={1.7} />
            </div>
            <h2 className="relative mt-5 text-lg font-semibold tracking-tight">
              Drag & drop your video here
            </h2>
            <p className="relative mt-1.5 max-w-[340px] text-[12px] leading-relaxed text-muted-foreground">
              or click to browse. MP4, MOV, M4V, MKV and WebM. No hard size limit.
            </p>
            <Button
              className="relative mt-5 gap-2"
              onClick={openFilePicker}
              disabled={busy || runningSourceJob}
            >
              <FileVideo className="size-4" />
              Browse files
            </Button>
            <div className="relative mt-5 flex flex-wrap items-center justify-center gap-2 text-[9.5px] text-muted-foreground">
              <span className="rounded-full border border-border/60 px-2 py-0.5">
                APFS clone first
              </span>
              <span className="rounded-full border border-border/60 px-2 py-0.5">
                {settings?.uploadMode === 'reference' ? 'Reference mode' : 'Copy mode'}
              </span>
              <span className="rounded-full border border-border/60 px-2 py-0.5">Metal probe</span>
            </div>
          </Card>

          <div className="flex flex-col gap-4">
            <Card className="p-5">
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl bg-[rgba(239,107,107,0.1)] text-[#ef6b6b]">
                  <Video className="size-4" />
                </span>
                <div>
                  <h2 className="text-[13px] font-semibold">Paste a YouTube link</h2>
                  <p className="text-[10px] text-muted-foreground">
                    Prefer H.264 + AAC ≤1080p for M1 hardware decode
                  </p>
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void startYoutube()
                  }}
                  placeholder="https://youtube.com/watch?v=…"
                  spellCheck={false}
                  disabled={runningSourceJob || busy}
                  className="h-10 w-full rounded-xl border border-input bg-background/40 px-3 font-mono text-[11px] outline-none transition placeholder:text-muted-foreground/60 focus:border-primary/60 focus:ring-2 focus:ring-ring/25 disabled:opacity-50"
                />
                <Button
                  className="w-full gap-2"
                  onClick={() => void startYoutube()}
                  disabled={!url.trim() || runningSourceJob || busy}
                >
                  <Download className="size-4" />
                  Download video
                </Button>
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
                yt-dlp runs locally. Playlists are rejected; paste a single watch or Shorts link.
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <HardDrive className="size-3.5" />
                Local-first
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {settings?.uploadMode === 'reference'
                  ? 'Reference mode is on: ClipForge points at the original file and never moves it.'
                  : 'Copy mode clones the video into your project. APFS clones share blocks, so a same-volume clone uses no extra space.'}
              </p>
              <div className="mt-3 flex items-center gap-2 text-[10px] text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-[var(--success)]" />
                Nothing leaves this Mac
              </div>
            </Card>
          </div>
        </div>
      )}

      <YtdlpFooter status={ytdlpStatus} busy={runningSourceJob || busy} />

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Remove source?</DialogTitle>
            <DialogDescription>
              ClipForge will remove its source files and reset the later steps. In reference mode
              your original video is never touched.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoveOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void confirmRemove()}>
              Remove source
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={replaceOpen} onOpenChange={setReplaceOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Replace source?</DialogTitle>
            <DialogDescription>
              The new file will be cloned/probed, then the old source and all later step progress
              will be reset. If the new ingest fails, the existing source is kept.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReplaceOpen(false)}>
              Cancel
            </Button>
            <Button onClick={confirmReplace}>Choose replacement</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
