import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent
} from 'react'
import { Player, type PlayerRef } from '@remotion/player'
import {
  AlertTriangle,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Scissors,
  Timer,
  X,
  Volume2,
  VolumeX
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  CaptionPreset,
  CaptionStyle,
  ClipEditsPatch,
  FormatConfig,
  Project,
  StudioClip,
  WatermarkConfig
} from '@shared/ipc-contract'
import { DEFAULT_FORMAT, mergeCaptionStyle } from '@shared/schemas/studio'
import { outputSizeFor } from '@shared/export'
import { clampPlayerFrame, formatPlayerClock } from '@shared/studio/player'
import { buildCaptionPages, wordsForTrim, applyCaptionTextOverrides } from '@shared/studio/captions'
import { chooseVideoSource } from '@shared/studio/sync'
import { formatShort, parseTimestamp } from '@shared/time'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'
import { Progress } from '@renderer/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { ClipComposition } from '@video/ClipComposition'
import { BUILTIN_CAPTION_PRESETS } from '@video/presets'
import { CaptionPanel } from './CaptionPanel'
import { CaptionPageStrip } from './CaptionPageStrip'
import { ClipPanel } from './ClipPanel'
import { FormatPanel } from './FormatPanel'
import { WatermarkPanel } from './WatermarkPanel'
import { useMediaUrl } from './use-media-url'
import { StudioSection } from './StudioSection'

interface StudioStepProps {
  project: Project
}

const CUT_STATUS_LABEL = {
  ready: 'Ready',
  missing: 'Waiting',
  stale: 'Stale',
  error: 'Failed'
} as const

function styleDiff(preset: CaptionStyle, style: CaptionStyle): Partial<CaptionStyle> {
  const diff: Record<string, unknown> = {}
  for (const key of Object.keys(preset) as Array<keyof CaptionStyle>) {
    if (JSON.stringify(preset[key]) !== JSON.stringify(style[key])) {
      diff[key] = style[key]
    }
  }
  return diff as Partial<CaptionStyle>
}

function ClipThumb({ clip }: { clip: StudioClip }) {
  const url = useMediaUrl(clip.thumbnailPath, clip.cut?.createdAt)
  return (
    <div className="relative h-10 w-[68px] shrink-0 overflow-hidden rounded-md border border-border/50 bg-secondary/40">
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground/40">
          <Film className="size-4" />
        </div>
      )}
      <span className="absolute bottom-0 right-0 rounded-tl bg-black/70 px-1 font-mono text-2xs text-white/80">
        {formatShort(parseTimestamp(clip.clip.endTime) - parseTimestamp(clip.clip.startTime))}
      </span>
    </div>
  )
}

function CutStatusPill({ clip, cutting }: { clip: StudioClip; cutting: boolean }) {
  if (cutting && clip.cutState !== 'ready') {
    return (
      <span className="inline-flex items-center gap-1 text-2xs text-accent">
        <Loader2 className="size-2.5 animate-spin" />
        Cutting
      </span>
    )
  }
  const label = CUT_STATUS_LABEL[clip.cutState]
  return (
    <span
      className={cn(
        'text-2xs',
        clip.cutState === 'ready' && 'text-[var(--success)]',
        clip.cutState === 'error' && 'text-[var(--danger)]',
        clip.cutState === 'stale' && 'text-[var(--warning)]',
        clip.cutState === 'missing' && 'text-muted-foreground'
      )}
      title={clip.cutError ?? undefined}
    >
      {label}
    </span>
  )
}

export function StudioStep({ project }: StudioStepProps) {
  const studioState = useAppStore((state) => state.studioState)
  const studioLoading = useAppStore((state) => state.studioLoading)
  const currentJob = useAppStore((state) => state.currentJob)
  const refreshStudioState = useAppStore((state) => state.refreshStudioState)
  const ensureStudioCuts = useAppStore((state) => state.ensureStudioCuts)
  const recutClip = useAppStore((state) => state.recutClip)
  const saveClipEdits = useAppStore((state) => state.saveClipEdits)
  const saveCaptionPreset = useAppStore((state) => state.saveCaptionPreset)
  const deleteCaptionPreset = useAppStore((state) => state.deleteCaptionPreset)
  const setDefaultCaptionPreset = useAppStore((state) => state.setDefaultCaptionPreset)
  const saveWatermark = useAppStore((state) => state.saveWatermark)
  const deleteWatermark = useAppStore((state) => state.deleteWatermark)
  const setDefaultWatermark = useAppStore((state) => state.setDefaultWatermark)
  const importWatermark = useAppStore((state) => state.importWatermark)
  const exportQueue = useAppStore((state) => state.exportQueue)
  const exportClip = useAppStore((state) => state.exportClip)
  const exportAll = useAppStore((state) => state.exportAll)
  const cancelExport = useAppStore((state) => state.cancelExport)
  const openExport = useAppStore((state) => state.openExport)
  const openOutputFolder = useAppStore((state) => state.openOutputFolder)
  const setActiveStep = useAppStore((state) => state.setActiveStep)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draftStyle, setDraftStyle] = useState<CaptionStyle | null>(null)
  const [draftTrim, setDraftTrim] = useState<{ startMs: number; endMs: number } | null>(null)
  const [draftText, setDraftText] = useState<Record<string, string>>({})
  const [draftFormat, setDraftFormat] = useState<FormatConfig | undefined>(undefined)
  const [draftWatermark, setDraftWatermark] = useState<WatermarkConfig | null | undefined>(
    undefined
  )
  const [draftWatermarkEnabled, setDraftWatermarkEnabled] = useState<boolean | undefined>(undefined)
  const [draftWatermarkProfileId, setDraftWatermarkProfileId] = useState<string | null | undefined>(
    undefined
  )
  const [loop, setLoop] = useState(true)
  const [queueMinimized, setQueueMinimized] = useState(false)
  const [clock, setClock] = useState(() => Date.now())
  const [railCollapsed, setRailCollapsed] = useState(false)
  const [panelWidth, setPanelWidth] = useState(() => {
    const stored = Number(localStorage.getItem('clipforge.studioPanelWidth'))
    return Number.isFinite(stored) && stored >= 340 && stored <= 460 ? stored : 380
  })
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [frame, setFrame] = useState(0)
  const playerRef = useRef<PlayerRef>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingPatch = useRef<ClipEditsPatch | null>(null)
  const autoCutRef = useRef<string | null>(null)

  const selectedClips = useMemo(
    () => (studioState?.clips ?? []).filter((clip) => clip.selected),
    [studioState]
  )
  const selected = selectedClips.find((clip) => clip.id === selectedId) ?? selectedClips[0] ?? null
  const edits = selected ? (studioState?.edits[selected.id] ?? null) : null
  const presets = useMemo(() => studioState?.presets ?? [], [studioState])
  const preset =
    presets.find((entry) => entry.id === edits?.presetId) ??
    presets.find((entry) => entry.id === studioState?.defaultPresetId) ??
    presets[0] ??
    null
  const style = draftStyle ?? (preset ? preset.style : null)
  const clipStartMs = selected ? parseTimestamp(selected.clip.startTime) : 0
  const clipEndMs = selected ? parseTimestamp(selected.clip.endTime) : 0
  const trim = draftTrim ?? { startMs: clipStartMs, endMs: clipEndMs }
  const fps = project.source?.fps ?? 30
  const sourceWidth = project.source?.width ?? 1920
  const sourceHeight = project.source?.height ?? 1080
  const format = draftFormat ?? edits?.format ?? DEFAULT_FORMAT
  const output = outputSizeFor(format.aspect, sourceWidth, sourceHeight, format.matchSource)
  const width = output.width
  const height = output.height
  const cut = selected?.cut ?? null
  const videoUrl = useMediaUrl(cut?.path, cut?.createdAt)
  const sourceUrl = useMediaUrl(project.source?.path, project.updatedAt)
  const videoChoice = useMemo(() => {
    try {
      return chooseVideoSource({
        sourceUrl,
        sourceCodec: project.source?.videoCodec ?? null,
        cutUrl: videoUrl,
        cutStartMs: cut?.cutStartMs ?? clipStartMs,
        cutMode: cut?.mode ?? null,
        clipStartMs: trim.startMs
      })
    } catch {
      return null
    }
  }, [
    sourceUrl,
    project.source?.videoCodec,
    videoUrl,
    cut?.cutStartMs,
    cut?.mode,
    clipStartMs,
    trim.startMs
  ])
  const videoSrc = videoChoice?.videoSrc ?? null
  const videoCutStartMs = videoChoice?.cutStartMs ?? 0
  const watermarkConfig = draftWatermark === undefined ? (edits?.watermark ?? null) : draftWatermark
  const watermarkEnabled =
    draftWatermarkEnabled === undefined ? (edits?.watermarkEnabled ?? true) : draftWatermarkEnabled
  const watermarkProfileId =
    draftWatermarkProfileId === undefined
      ? (edits?.watermarkProfileId ?? null)
      : draftWatermarkProfileId
  const watermarkUrl = useMediaUrl(watermarkConfig?.imagePath ?? null)
  const cutting =
    currentJob?.type === 'studio.cut' &&
    (currentJob.status === 'running' || currentJob.status === 'queued')
  const cutFailed = currentJob?.type === 'studio.cut' && currentJob.status === 'failed'

  const compositionWords = useMemo(() => {
    if (!selected) return []
    return wordsForTrim(selected.words, clipStartMs, trim.startMs, trim.endMs)
  }, [selected, trim.startMs, trim.endMs, clipStartMs])
  const captionWords = useMemo(
    () => applyCaptionTextOverrides(compositionWords, draftText),
    [compositionWords, draftText]
  )
  const pages = useMemo(
    () => (style ? buildCaptionPages(captionWords, style.maxWordsPerPage, style.combineMs) : []),
    [captionWords, style]
  )
  const durationMs = Math.max(1, trim.endMs - trim.startMs)
  const durationInFrames = Math.max(1, Math.round((durationMs / 1000) * fps))
  const currentMs = (frame / fps) * 1000
  const activePageIndex = pages.findIndex(
    (page) => currentMs >= page.startMs && currentMs < page.endMs
  )

  useEffect(() => {
    void refreshStudioState(project.id)
  }, [project.id, refreshStudioState])

  useEffect(() => {
    if (!exportQueue.some((item) => item.status === 'running' || item.status === 'queued')) return
    const timer = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [exportQueue])

  useEffect(() => {
    localStorage.setItem('clipforge.studioPanelWidth', String(panelWidth))
  }, [panelWidth])

  const startPanelResize = (event: ReactMouseEvent): void => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = panelWidth
    const move = (moveEvent: MouseEvent): void => {
      setPanelWidth(Math.max(340, Math.min(460, startWidth - (moveEvent.clientX - startX))))
    }
    const up = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  useEffect(() => {
    if (!studioState || autoCutRef.current === project.id) return
    const needs = selectedClips.some((clip) => clip.cutState !== 'ready')
    if (needs) {
      autoCutRef.current = project.id
      void ensureStudioCuts()
    }
  }, [studioState, selectedClips, project.id, ensureStudioCuts])

  const resetDraft = useCallback(() => {
    setDraftStyle(null)
    setDraftTrim(null)
    setDraftText({})
    setDraftFormat(undefined)
    setDraftWatermark(undefined)
    setDraftWatermarkEnabled(undefined)
    setDraftWatermarkProfileId(undefined)
  }, [])

  const syncDraft = useCallback(
    (clip: StudioClip, nextEdits: typeof edits, nextPreset: CaptionPreset) => {
      if (!nextEdits) return
      setDraftStyle(mergeCaptionStyle(nextPreset.style, nextEdits.styleOverrides))
      setDraftTrim(
        nextEdits.trim ?? {
          startMs: parseTimestamp(clip.clip.startTime),
          endMs: parseTimestamp(clip.clip.endTime)
        }
      )
      setDraftText(nextEdits.textOverrides)
      setDraftFormat(nextEdits.format)
      setDraftWatermark(nextEdits.watermark)
      setDraftWatermarkEnabled(nextEdits.watermarkEnabled)
      setDraftWatermarkProfileId(nextEdits.watermarkProfileId)
    },
    []
  )

  useEffect(() => {
    if (!selected || !edits || !preset) {
      // Syncing the editor draft from the selected clip is intentional.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      resetDraft()
      return
    }
    syncDraft(selected, edits, preset)
  }, [selected, edits, preset, resetDraft, syncDraft])

  const clearSaveTimer = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
  }, [])

  const flushPending = useCallback(() => {
    clearSaveTimer()
    const patch = pendingPatch.current
    pendingPatch.current = null
    if (patch && selected?.id) void saveClipEdits(selected.id, patch)
  }, [clearSaveTimer, saveClipEdits, selected])

  useEffect(() => {
    return () => {
      const patch = pendingPatch.current
      if (saveTimer.current) clearTimeout(saveTimer.current)
      if (patch && selected?.id) void saveClipEdits(selected.id, patch)
    }
  }, [selected?.id, saveClipEdits])

  const scheduleSave = (patch: ClipEditsPatch): void => {
    pendingPatch.current = { ...pendingPatch.current, ...patch }
    clearSaveTimer()
    saveTimer.current = setTimeout(() => {
      const merged = pendingPatch.current
      pendingPatch.current = null
      saveTimer.current = null
      if (merged && selected?.id) void saveClipEdits(selected.id, merged)
    }, 400)
  }

  const saveNow = (patch: ClipEditsPatch): void => {
    clearSaveTimer()
    pendingPatch.current = null
    if (selected?.id) void saveClipEdits(selected.id, patch)
  }

  useEffect(() => {
    const player = playerRef.current
    if (!player) return
    const onFrame = (event: { detail: { frame: number } }): void => setFrame(event.detail.frame)
    const onPlay = (): void => setPlaying(true)
    const onPause = (): void => setPlaying(false)
    const onMute = (event: { detail: { isMuted: boolean } }): void => setMuted(event.detail.isMuted)
    const onFullscreen = (event: { detail: { isFullscreen: boolean } }): void =>
      setFullscreen(event.detail.isFullscreen)
    player.addEventListener('frameupdate', onFrame)
    player.addEventListener('play', onPlay)
    player.addEventListener('pause', onPause)
    player.addEventListener('mutechange', onMute)
    player.addEventListener('fullscreenchange', onFullscreen)
    setMuted(player.isMuted())
    return () => {
      player.removeEventListener('frameupdate', onFrame)
      player.removeEventListener('play', onPlay)
      player.removeEventListener('pause', onPause)
      player.removeEventListener('mutechange', onMute)
      player.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [selected?.id, videoUrl, durationInFrames])

  const seek = (nextFrame: number): void => {
    playerRef.current?.seekTo(clampPlayerFrame(nextFrame, durationInFrames))
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const target = event.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
    const player = playerRef.current
    if (!player) return
    if (event.code === 'Space') {
      event.preventDefault()
      player.toggle()
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      seek(player.getCurrentFrame() - fps)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      seek(player.getCurrentFrame() + fps)
    } else if (event.key.toLowerCase() === 'j') {
      seek(player.getCurrentFrame() - fps)
    } else if (event.key.toLowerCase() === 'l') {
      seek(player.getCurrentFrame() + fps)
    } else if (event.key.toLowerCase() === 'k') {
      player.pause()
    }
  }

  const changeStyle = (next: CaptionStyle): void => {
    setDraftStyle(next)
    if (!preset) return
    scheduleSave({ presetId: preset.id, styleOverrides: styleDiff(preset.style, next) })
  }

  const selectPreset = (entry: CaptionPreset): void => {
    setDraftStyle(entry.style)
    saveNow({ presetId: entry.id, styleOverrides: {} })
  }

  const applyStyleToAll = async (): Promise<void> => {
    if (!preset) return
    flushPending()
    const targets = selectedClips.map((clip) => clip.id)
    for (const id of targets) await saveClipEdits(id, { presetId: preset.id, styleOverrides: {} })
    toast.success(`Applied ${preset.name} to ${targets.length} clips`)
  }

  const saveCustom = async (name: string, existingId?: string): Promise<void> => {
    if (!style) return
    flushPending()
    const saved = await saveCaptionPreset({
      id: existingId ?? null,
      name,
      style
    })
    if (saved) {
      if (!existingId) saveNow({ presetId: saved.id, styleOverrides: {} })
      setDraftStyle(saved.style)
      await refreshStudioState(project.id)
    }
  }

  const removePreset = async (id: string): Promise<void> => {
    const deleted = await deleteCaptionPreset(id)
    if (!deleted) return
    const next = useAppStore.getState().studioState
    const fallback =
      next?.presets.find((entry) => entry.id === next.defaultPresetId) ?? next?.presets[0]
    if (fallback && preset?.id === id) {
      setDraftStyle(fallback.style)
      saveNow({ presetId: fallback.id, styleOverrides: {} })
    }
    await refreshStudioState(project.id)
  }

  const changeTrim = (next: { startMs: number; endMs: number }): void => {
    setDraftTrim(next)
    scheduleSave({ trim: next })
  }

  const resetTrim = (): void => {
    setDraftTrim({ startMs: clipStartMs, endMs: clipEndMs })
    saveNow({ trim: null })
  }

  const recut = (extraPadding: boolean): void => {
    if (!selected) return
    void recutClip(selected.id, extraPadding ? (studioState?.paddingSec ?? 0) + 5 : undefined)
    toast.message(extraPadding ? 'Re-cutting with extra padding…' : 'Re-cutting clip…')
  }

  const changeFormat = (next: FormatConfig): void => {
    setDraftFormat(next)
    scheduleSave({ format: next })
  }

  const changeWatermark = (next: WatermarkConfig | null): void => {
    setDraftWatermark(next)
    scheduleSave({ watermark: next })
  }

  const toggleWatermark = (enabled: boolean): void => {
    setDraftWatermarkEnabled(enabled)
    scheduleSave({ watermarkEnabled: enabled })
  }

  const selectWatermarkProfile = (profile: { id: string; config: WatermarkConfig }): void => {
    setDraftWatermark(profile.config)
    setDraftWatermarkProfileId(profile.id)
    setDraftWatermarkEnabled(true)
    saveNow({
      watermark: profile.config,
      watermarkProfileId: profile.id,
      watermarkEnabled: true
    })
  }

  const saveWatermarkProfile = async (name: string, existingId?: string): Promise<void> => {
    if (!watermarkConfig) return
    const saved = await saveWatermark({ id: existingId ?? null, name, config: watermarkConfig })
    if (!saved) return
    setDraftWatermark(saved.config)
    setDraftWatermarkProfileId(saved.id)
    setDraftWatermarkEnabled(true)
    saveNow({
      watermark: saved.config,
      watermarkProfileId: saved.id,
      watermarkEnabled: true
    })
    await refreshStudioState(project.id)
  }

  const removeWatermarkProfile = async (id: string): Promise<void> => {
    const deleted = await deleteWatermark(id)
    if (!deleted) return
    const next = useAppStore.getState().studioState
    const fallback =
      next?.watermarkProfiles.find((profile) => profile.id === next.defaultWatermarkProfileId) ??
      next?.watermarkProfiles[0] ??
      null
    if (watermarkProfileId === id) {
      setDraftWatermark(fallback?.config ?? null)
      setDraftWatermarkProfileId(fallback?.id ?? null)
      setDraftWatermarkEnabled(Boolean(fallback))
      saveNow({
        watermark: fallback?.config ?? null,
        watermarkProfileId: fallback?.id ?? null,
        watermarkEnabled: Boolean(fallback)
      })
    }
    await refreshStudioState(project.id)
  }

  const applyWatermarkToAll = async (): Promise<void> => {
    flushPending()
    for (const clip of selectedClips) {
      await saveClipEdits(clip.id, {
        watermark: watermarkConfig,
        watermarkEnabled,
        watermarkProfileId
      })
    }
    toast.success(`Applied watermark to ${selectedClips.length} clips`)
  }

  const applyFormatToAll = async (): Promise<void> => {
    flushPending()
    for (const clip of selectedClips) {
      await saveClipEdits(clip.id, { format })
    }
    toast.success(`Applied ${format.aspect} format to ${selectedClips.length} clips`)
  }

  const startExport = (): void => {
    flushPending()
    if (selected) void exportClip(selected.id)
  }

  const startExportAll = (): void => {
    flushPending()
    void exportAll()
  }

  const applyAllToSelected = async (): Promise<void> => {
    flushPending()
    await applyStyleToAll()
    await applyWatermarkToAll()
    await applyFormatToAll()
  }

  const inputProps = useMemo(() => {
    const rawWatermark = watermarkEnabled ? watermarkConfig : null
    const watermark =
      rawWatermark && (rawWatermark.type !== 'image' || watermarkUrl)
        ? { ...rawWatermark, imagePath: watermarkUrl }
        : null
    return {
      videoSrc: videoSrc ?? '',
      fps,
      width,
      height,
      sourceWidth,
      sourceHeight,
      cutStartMs: videoCutStartMs,
      clipStartMs: trim.startMs,
      clipEndMs: trim.endMs,
      words: compositionWords,
      caption: style ?? BUILTIN_CAPTION_PRESETS[0]!.style,
      captionOverrides: { style: {}, text: draftText },
      watermark,
      format
    }
  }, [
    videoSrc,
    videoCutStartMs,
    fps,
    width,
    height,
    sourceWidth,
    sourceHeight,
    trim.startMs,
    trim.endMs,
    compositionWords,
    style,
    draftText,
    watermarkConfig,
    watermarkEnabled,
    watermarkUrl,
    format
  ])

  if (!studioState && studioLoading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" /> Loading Clip Studio…
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex h-12 shrink-0 items-center gap-2 overflow-hidden">
        <span className="shrink-0 rounded-full border border-border/70 bg-background/30 px-2 py-0.5 text-2xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Step 04 of 05
        </span>
        <h1 className="shrink-0 whitespace-nowrap text-xl font-semibold tracking-[-0.02em]">
          Shape every clip
        </h1>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-medium',
            project.steps.studio === 'done'
              ? 'border-[rgba(117,199,154,0.25)] bg-[rgba(117,199,154,0.12)] text-[var(--success)]'
              : cutting
                ? 'border-primary/30 bg-[var(--accent-soft)] text-accent'
                : 'border-border text-muted-foreground'
          )}
        >
          {cutting && <Loader2 className="size-2.5 animate-spin" />}
          {project.steps.studio === 'done' && !cutting && <Check className="size-2.5" />}
          {cutting ? 'Cutting' : project.steps.studio === 'done' ? 'Done' : 'Ready'}
        </span>
        <span className="hidden min-w-0 truncate text-2xs text-muted-foreground xl:inline">
          {selectedClips.length} clip{selectedClips.length === 1 ? '' : 's'} ·{' '}
          {project.source
            ? `${sourceWidth}×${sourceHeight} → ${width}×${height} · ${fps.toFixed(2)} fps`
            : 'no source'}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-2xs"
            onClick={() => void openOutputFolder()}
          >
            <FolderOpen className="size-3.5" />
            Output folder
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-2xs"
            disabled={selectedClips.length === 0}
            onClick={startExportAll}
          >
            <Download className="size-3.5" />
            Export all
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-2xs"
            disabled={!selected}
            onClick={startExport}
          >
            <Download className="size-3.5" />
            Export clip
          </Button>
          {project.steps.studio === 'done' && (
            <Button
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-2xs"
              onClick={() => setActiveStep('captions')}
            >
              Captions
              <ArrowRight className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {cutFailed && currentJob?.error && (
        <div className="flex items-start gap-2 rounded-xl border border-[rgba(239,107,107,0.25)] bg-[rgba(239,107,107,0.06)] px-3 py-2 text-2xs text-[var(--danger)]">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <div className="flex-1">
            <div className="font-medium">Cut job failed</div>
            <div className="mt-0.5 leading-relaxed">{currentJob.error}</div>
          </div>
          <Button size="sm" variant="outline" className="h-6 text-2xs" onClick={() => recut(false)}>
            <RefreshCw className="size-2.5" /> Retry cuts
          </Button>
        </div>
      )}

      <div
        className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[var(--clip-col)_minmax(0,1fr)_6px_var(--studio-panel-width)]"
        style={
          {
            '--studio-panel-width': `${panelWidth}px`,
            '--clip-col': railCollapsed ? '64px' : '220px'
          } as CSSProperties
        }
      >
        <Card className="flex h-full min-h-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-border/50 px-2 py-2">
            {!railCollapsed && (
              <div>
                <div className="text-2xs font-semibold">Clips</div>
                <div className="text-2xs text-muted-foreground">
                  {selectedClips.length} selected · auto-cut on open
                </div>
              </div>
            )}
            <div className="ml-auto flex items-center gap-1">
              {cutting && !railCollapsed && (
                <span className="font-mono text-2xs text-accent">
                  {Math.round((currentJob?.progress ?? 0) * 100)}%
                </span>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={railCollapsed ? 'Expand clip list' : 'Collapse clip list'}
                onClick={() => setRailCollapsed((value) => !value)}
              >
                {railCollapsed ? (
                  <PanelLeftOpen className="size-3.5" />
                ) : (
                  <PanelLeftClose className="size-3.5" />
                )}
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-auto p-1.5">
            {selectedClips.length === 0 ? (
              <div className="px-3 py-6 text-center text-2xs text-muted-foreground">
                Select clips in the Clips JSON step first.
              </div>
            ) : (
              selectedClips.map((clip) =>
                railCollapsed ? (
                  <button
                    key={clip.id}
                    type="button"
                    title={clip.clip.topic}
                    onClick={() => setSelectedId(clip.id)}
                    className={cn(
                      'flex w-full justify-center rounded-lg border p-1 transition',
                      clip.id === selected?.id
                        ? 'border-primary/50 bg-[var(--accent-soft)]'
                        : 'border-transparent hover:border-border/60'
                    )}
                  >
                    <ClipThumb clip={clip} />
                  </button>
                ) : (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => setSelectedId(clip.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg border p-1.5 text-left transition',
                      clip.id === selected?.id
                        ? 'border-primary/50 bg-[var(--accent-soft)]'
                        : 'border-transparent hover:border-border/60 hover:bg-[var(--accent-softer)]'
                    )}
                  >
                    <ClipThumb clip={clip} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1">
                        <span className="mt-0.5 font-mono text-2xs text-muted-foreground">
                          {String(clip.index + 1).padStart(2, '0')}
                        </span>
                        <span className="line-clamp-2 text-xs font-medium">{clip.clip.topic}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-2xs text-muted-foreground">
                        <span className="font-mono">
                          {formatShort(parseTimestamp(clip.clip.startTime))}–
                          {formatShort(parseTimestamp(clip.clip.endTime))}
                        </span>
                        <CutStatusPill clip={clip} cutting={cutting} />
                        <span>
                          V{clip.clip.viralityScore} · Val{clip.clip.valueScore}
                        </span>
                        {clip.exportRecord && (
                          <span
                            className={cn(
                              clip.exportStale ? 'text-[var(--warning)]' : 'text-[var(--success)]'
                            )}
                          >
                            {clip.exportStale ? 'Re-export' : 'Exported'}
                          </span>
                        )}
                      </div>
                    </div>
                    <span
                      role="button"
                      tabIndex={0}
                      title="Re-cut clip"
                      onClick={(event) => {
                        event.stopPropagation()
                        recut(false)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.stopPropagation()
                          recut(false)
                        }
                      }}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Scissors className="size-3" />
                    </span>
                  </button>
                )
              )
            )}
          </div>
          {!railCollapsed && (
            <div className="border-t border-border/50 px-3 py-2 text-2xs leading-relaxed text-muted-foreground">
              {studioState?.paddingSec
                ? `Cut padding ${studioState.paddingSec}s · stale after clips.json changes`
                : 'No cut padding · stale after clips.json changes'}
            </div>
          )}
        </Card>

        <div className="flex min-h-0 flex-col gap-2">
          {!selected ? (
            <Card className="flex h-full min-h-[420px] items-center justify-center text-2xs text-muted-foreground">
              No selected clips.
            </Card>
          ) : !videoSrc ? (
            <Card className="flex h-full min-h-[420px] flex-col items-center justify-center gap-2 p-6 text-center">
              {cutting ? (
                <Loader2 className="size-6 animate-spin text-accent" />
              ) : (
                <Scissors className="size-6 text-muted-foreground/50" />
              )}
              <div className="text-xs font-medium">
                {cutting ? 'Cutting this clip…' : 'This clip has no cut yet'}
              </div>
              <p className="max-w-[340px] text-2xs leading-relaxed text-muted-foreground">
                {cutting
                  ? 'The smart cut is preparing a fallback preview. The original source is used when Chromium can play it.'
                  : (clipErrorMessage(selected) ??
                    'Add a playable source or run a cut to build the preview.')}
              </p>
              {cutting && (
                <div className="w-56">
                  <Progress value={(currentJob?.progress ?? 0) * 100} />
                </div>
              )}
              {!cutting && (
                <Button size="sm" variant="outline" onClick={() => recut(false)}>
                  <Scissors className="size-3" /> Cut this clip
                </Button>
              )}
            </Card>
          ) : (
            <>
              <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div
                  tabIndex={0}
                  data-studio-player="true"
                  onKeyDown={onKeyDown}
                  className="relative mx-auto overflow-hidden bg-black outline-none"
                  style={{
                    width: `min(100%, calc((100vh - 360px) * ${width / height}))`,
                    aspectRatio: `${width} / ${height}`
                  }}
                >
                  <Player
                    ref={playerRef}
                    component={ClipComposition}
                    inputProps={inputProps}
                    durationInFrames={durationInFrames}
                    fps={fps}
                    compositionWidth={width}
                    compositionHeight={height}
                    controls={false}
                    loop={loop}
                    spaceKeyToPlayOrPause={false}
                    acknowledgeRemotionLicense
                    style={{ width: '100%', height: '100%' }}
                  />
                </div>
                <div className="space-y-1.5 border-t border-border/50 px-3 py-2">
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, durationInFrames - 1)}
                    value={clampPlayerFrame(frame, durationInFrames)}
                    onChange={(event) => seek(Number(event.target.value))}
                    aria-label="Scrub video"
                    className="h-1 w-full cursor-pointer accent-[var(--accent)]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={playing ? 'Pause' : 'Play'}
                      onClick={() => playerRef.current?.toggle()}
                    >
                      {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                    </Button>
                    <span className="font-mono text-2xs text-muted-foreground">
                      {formatPlayerClock(currentMs)} / {formatPlayerClock(durationMs)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={muted ? 'Unmute' : 'Mute'}
                      onClick={() => {
                        if (muted) playerRef.current?.unmute()
                        else playerRef.current?.mute()
                      }}
                    >
                      {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                    </Button>
                    <Button
                      variant={loop ? 'outline' : 'ghost'}
                      size="sm"
                      className="h-6 gap-1 px-1.5 text-2xs"
                      onClick={() => setLoop((value) => !value)}
                    >
                      <Repeat className="size-3" />
                      Loop
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                      onClick={() => {
                        if (fullscreen) playerRef.current?.exitFullscreen()
                        else playerRef.current?.requestFullscreen()
                      }}
                    >
                      {fullscreen ? (
                        <Minimize className="size-3.5" />
                      ) : (
                        <Maximize className="size-3.5" />
                      )}
                    </Button>
                    <span className="ml-auto text-2xs text-muted-foreground">
                      Space · ←/→ 1s · J/K/L
                    </span>
                  </div>
                </div>
              </Card>
              <Card className="shrink-0 p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="text-2xs text-muted-foreground">
                    Caption pages ({pages.length}) · double-click to edit text
                  </div>
                  <Badge variant="outline">word-synced</Badge>
                </div>
                <CaptionPageStrip
                  pages={pages}
                  activeIndex={activePageIndex}
                  textOverrides={draftText}
                  onSeek={(page) => {
                    playerRef.current?.pause()
                    seek(Math.round((page.startMs / 1000) * fps))
                  }}
                  onTextOverrides={(next) => {
                    setDraftText(next)
                    scheduleSave({ textOverrides: next })
                  }}
                />
              </Card>
            </>
          )}
        </div>

        <div
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize the panel"
          onMouseDown={startPanelResize}
          className="hidden cursor-col-resize rounded-full bg-border/60 transition hover:bg-primary/50 lg:block"
        />

        <Card className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          <Tabs defaultValue="captions" className="flex min-h-0 flex-1 flex-col">
            <div className="border-b border-border/50 px-2 pt-2">
              <TabsList className="grid w-full grid-cols-4 gap-1 bg-transparent p-0">
                <TabsTrigger value="captions" className="h-9 px-2 text-sm">
                  Captions
                </TabsTrigger>
                <TabsTrigger value="style" className="h-9 px-2 text-sm">
                  Style
                </TabsTrigger>
                <TabsTrigger value="watermark" className="h-9 px-2 text-sm">
                  Watermark
                </TabsTrigger>
                <TabsTrigger value="format" className="h-9 px-2 text-sm">
                  Format
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="captions" className="flex min-h-0 flex-1 flex-col">
              <StudioSection id="captions" title="Caption style">
                {selected && edits && style && preset ? (
                  <CaptionPanel
                    clip={selected}
                    edits={edits}
                    style={style}
                    preset={preset}
                    presets={presets}
                    defaultPresetId={studioState?.defaultPresetId ?? preset.id}
                    onSelectPreset={selectPreset}
                    onStyleChange={changeStyle}
                    onResetStyle={() => {
                      setDraftStyle(preset.style)
                      saveNow({ styleOverrides: {} })
                    }}
                    onApplyAll={() => void applyStyleToAll()}
                    onSavePreset={saveCustom}
                    onDeletePreset={removePreset}
                    onSetDefaultPreset={async (id) => {
                      await setDefaultCaptionPreset(id)
                    }}
                  />
                ) : (
                  <div className="p-4 text-2xs text-muted-foreground">
                    The caption editor appears when a clip and its cut are ready.
                  </div>
                )}
              </StudioSection>
            </TabsContent>
            <TabsContent value="style" className="min-h-0 flex-1 overflow-auto">
              <StudioSection id="style" title="Trim and timing">
                {selected && edits ? (
                  <ClipPanel
                    clip={selected}
                    edits={edits}
                    trim={trim}
                    paddingSec={studioState?.paddingSec ?? 0}
                    onTrimChange={changeTrim}
                    onResetTrim={resetTrim}
                    onRecut={recut}
                  />
                ) : null}
              </StudioSection>
            </TabsContent>
            <TabsContent value="watermark" className="flex min-h-0 flex-1 flex-col">
              <StudioSection id="watermark" title="Watermark">
                {studioState ? (
                  <WatermarkPanel
                    profiles={studioState.watermarkProfiles}
                    defaultProfileId={studioState.defaultWatermarkProfileId}
                    config={watermarkConfig}
                    enabled={watermarkEnabled}
                    profileId={watermarkProfileId}
                    onConfigChange={changeWatermark}
                    onEnabledChange={toggleWatermark}
                    onSelectProfile={selectWatermarkProfile}
                    onSaveProfile={saveWatermarkProfile}
                    onDeleteProfile={removeWatermarkProfile}
                    onSetDefaultProfile={async (id) => {
                      await setDefaultWatermark(id)
                    }}
                    onImportImage={importWatermark}
                    onApplyAll={applyWatermarkToAll}
                  />
                ) : null}
              </StudioSection>
            </TabsContent>
            <TabsContent value="format" className="flex min-h-0 flex-1 flex-col">
              <StudioSection id="format" title="Format">
                <FormatPanel
                  format={format}
                  sourceWidth={sourceWidth}
                  sourceHeight={sourceHeight}
                  onChange={changeFormat}
                  onApplyAll={applyFormatToAll}
                />
              </StudioSection>
            </TabsContent>
            <div className="mt-auto grid grid-cols-2 gap-2 border-t border-border/50 p-3">
              <Button
                variant="outline"
                className="w-full"
                disabled={selectedClips.length === 0}
                onClick={() => void applyAllToSelected()}
              >
                Apply to selected clips
              </Button>
              <Button className="w-full gap-2" disabled={!selected} onClick={startExport}>
                <Download className="size-4" /> Export
              </Button>
            </div>
          </Tabs>
        </Card>
      </div>

      {exportQueue.length > 0 &&
        (queueMinimized ? (
          <button
            type="button"
            onClick={() => setQueueMinimized(false)}
            className="fixed bottom-28 right-4 z-40 flex items-center gap-2 rounded-full border border-border/80 bg-card/95 px-3 py-2 text-xs shadow-2xl backdrop-blur-xl"
          >
            <Loader2 className="size-3.5 animate-spin text-accent" />
            Export{' '}
            {Math.round(
              (exportQueue.reduce((sum, item) => sum + item.progress, 0) / exportQueue.length) * 100
            )}
            %
          </button>
        ) : (
          <Card className="fixed bottom-28 right-4 z-40 w-[min(430px,calc(100vw-2rem))] overflow-hidden border-border/80 bg-card/95 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border/50 px-3 py-2">
              <div>
                <div className="text-xs font-semibold">Export queue</div>
                <div className="text-2xs text-muted-foreground">
                  {
                    exportQueue.filter(
                      (item) => item.status === 'running' || item.status === 'queued'
                    ).length
                  }{' '}
                  running · {exportQueue.filter((item) => item.status === 'done').length} done
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={queueMinimized ? 'Expand export queue' : 'Minimize export queue'}
                onClick={() => setQueueMinimized((value) => !value)}
              >
                {queueMinimized ? (
                  <Maximize className="size-3.5" />
                ) : (
                  <Minimize className="size-3.5" />
                )}
              </Button>
            </div>
            {!queueMinimized && (
              <div className="max-h-[55vh] divide-y divide-border/30 overflow-auto">
                {exportQueue.map((item) => {
                  const clip = studioState?.clips.find((entry) => entry.id === item.clipId)
                  const done = item.status === 'done'
                  const failed = item.status === 'failed' || item.status === 'cancelled'
                  const elapsed = Math.max(0, clock - Date.parse(item.startedAt))
                  return (
                    <div key={item.jobId} className="space-y-1.5 px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="flex size-5 items-center justify-center rounded-full bg-background/40">
                          {done ? (
                            <Check className="size-3 text-[var(--success)]" />
                          ) : failed ? (
                            <AlertTriangle className="size-3 text-[var(--danger)]" />
                          ) : (
                            <Loader2 className="size-3 animate-spin text-accent" />
                          )}
                        </div>
                        <span className="min-w-0 flex-1 truncate text-xs font-medium">
                          {clip
                            ? `${String(clip.index + 1).padStart(2, '0')} · ${clip.clip.topic}`
                            : item.clipId}
                        </span>
                        <span className="text-2xs text-muted-foreground">{item.stage}</span>
                      </div>
                      <Progress value={item.progress * 100} className="h-1.5" />
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
                        <span>{Math.round(item.progress * 100)}%</span>
                        <span>{item.renderedFrames} rendered</span>
                        <span>{item.encodedFrames} encoded</span>
                        <span>{formatShort(elapsed)} elapsed</span>
                        <span>
                          {item.progress === 0 && !done && !failed
                            ? 'Starting renderer…'
                            : `ETA ${item.etaMs === null ? '—' : formatShort(item.etaMs)}`}
                        </span>
                      </div>
                      {failed && item.error && (
                        <div className="truncate text-2xs text-[var(--danger)]">{item.error}</div>
                      )}
                      <div className="flex items-center gap-1">
                        {(item.status === 'queued' || item.status === 'running') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-2xs text-[var(--danger)]"
                            onClick={() => void cancelExport(item.jobId)}
                          >
                            <X className="size-3" /> Cancel
                          </Button>
                        )}
                        {done && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 gap-1 text-2xs"
                              onClick={() => void openExport(item.clipId)}
                            >
                              <ExternalLink className="size-3" /> Open
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 gap-1 text-2xs"
                              onClick={() => void openExport(item.clipId, true)}
                            >
                              <FolderOpen className="size-3" /> Reveal in Finder
                            </Button>
                          </>
                        )}
                        {failed && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-2xs"
                            onClick={() => void exportClip(item.clipId)}
                          >
                            <RefreshCw className="size-3" /> Retry
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        ))}

      <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
        <Timer className="size-3" />
        Per-clip edits save automatically. clips.json is never modified in this step.
        {studioState?.clips.some((clip) => clip.cutState === 'ready') && (
          <span className="text-[var(--success)]">
            · previews and exports use the original source
          </span>
        )}
      </div>
    </div>
  )
}

function clipErrorMessage(clip: StudioClip): string | null {
  if (clip.cutError) return clip.cutError
  if (clip.cutState === 'stale') return 'clips.json changed after this cut; re-cut to refresh.'
  return null
}
