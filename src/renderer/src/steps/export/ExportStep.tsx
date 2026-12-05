import { useEffect } from 'react'
import { Check, Download, ExternalLink, FolderOpen, Loader2, RefreshCw } from 'lucide-react'
import { formatShort, parseTimestamp } from '@shared/time'
import { useAppStore } from '@renderer/stores/app-store'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'
import { Progress } from '@renderer/components/ui/progress'
import { Badge } from '@renderer/components/ui/badge'

export function ExportStep({ projectId }: { projectId: string }) {
  const studioState = useAppStore((state) => state.studioState)
  const project = useAppStore((state) => state.project)
  const setStepStatus = useAppStore((state) => state.setStepStatus)
  const exportQueue = useAppStore((state) => state.exportQueue)
  const refreshStudioState = useAppStore((state) => state.refreshStudioState)
  const exportAll = useAppStore((state) => state.exportAll)
  const cancelExport = useAppStore((state) => state.cancelExport)
  const openExport = useAppStore((state) => state.openExport)
  const openOutputFolder = useAppStore((state) => state.openOutputFolder)

  useEffect(() => {
    void refreshStudioState(projectId)
  }, [projectId, refreshStudioState])

  const clips = studioState?.clips ?? []
  const running = exportQueue.filter(
    (item) => item.status === 'running' || item.status === 'queued'
  )
  const exported = clips.filter((clip) => clip.exportRecord).length
  const allDone = clips.length > 0 && exported === clips.length

  useEffect(() => {
    if (!project) return
    if (allDone && project.steps.export !== 'done') {
      void setStepStatus('export', 'done')
    } else if (!allDone && running.length === 0 && project.steps.export === 'running') {
      void setStepStatus('export', 'ready')
    }
  }, [allDone, project, running.length, setStepStatus])

  return (
    <div className="fade-up space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border/70 bg-background/30 px-2.5 py-1 text-2xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Step 06 of 06
            </span>
            <span className="rounded-full border border-border/60 px-2.5 py-1 text-2xs text-muted-foreground">
              Phase 7
            </span>
            <span className="text-2xs text-muted-foreground">
              {exported}/{clips.length} clips exported
            </span>
          </div>
          <h1 className="mt-2.5 text-xl font-semibold tracking-[-0.02em]">
            Export everything, ready to post
          </h1>
          <p className="mt-1 max-w-[760px] text-xs leading-relaxed text-muted-foreground">
            One click renders every clip with its watermark folder, then writes the video and its
            caption text into the same folder.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="h-9 gap-2" onClick={() => void openOutputFolder()}>
            <FolderOpen className="size-4" /> Open output folder
          </Button>
          <Button
            className="h-9 gap-2"
            disabled={clips.length === 0 || running.length > 0}
            onClick={() => {
              void setStepStatus('export', 'running')
              void exportAll(true)
            }}
          >
            {running.length > 0 ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            {running.length > 0
              ? 'Exporting…'
              : allDone
                ? 'Re-export all clips'
                : 'Export all clips'}
          </Button>
          {running.length > 0 && (
            <Button
              variant="outline"
              className="h-9 gap-2 border-[rgba(239,107,107,0.3)] text-[var(--danger)]"
              onClick={() => {
                for (const item of running) void cancelExport(item.jobId)
              }}
            >
              Cancel all
            </Button>
          )}
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
          <div>
            <div className="text-sm font-semibold">Project export</div>
            <div className="text-2xs text-muted-foreground">
              {allDone
                ? 'All clips have a video and caption file.'
                : 'Each clip gets a watermark folder and its own subfolder.'}
            </div>
          </div>
          <Badge variant={allDone ? 'success' : 'outline'}>
            {allDone ? (
              <>
                <Check className="size-3" /> Complete
              </>
            ) : (
              `${exported}/${clips.length}`
            )}
          </Badge>
        </div>

        <div className="divide-y divide-border/30">
          {clips.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-muted-foreground">
              No clips yet. Generate clips in the Clips JSON step first.
            </div>
          ) : (
            clips.map((clip) => {
              const queueItem = exportQueue.find((item) => item.clipId === clip.id)
              const active =
                queueItem && (queueItem.status === 'running' || queueItem.status === 'queued')
              const duration =
                parseTimestamp(clip.clip.endTime) - parseTimestamp(clip.clip.startTime)
              return (
                <div key={clip.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border/60 bg-background/30 font-mono text-xs text-muted-foreground">
                      {String(clip.index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-medium">{clip.clip.topic}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                        <span>{formatShort(duration)}</span>
                        <span>{clip.exportRecord ? 'Exported' : 'Not exported'}</span>
                        {clip.exportStale && <span className="text-[var(--warning)]">Stale</span>}
                      </div>
                    </div>
                    {active ? (
                      <span className="flex items-center gap-1 text-2xs text-accent">
                        <Loader2 className="size-3 animate-spin" />
                        {queueItem.stage}
                      </span>
                    ) : clip.exportRecord ? (
                      <Badge variant="success">Done</Badge>
                    ) : (
                      <Badge variant="outline">Waiting</Badge>
                    )}
                  </div>
                  {active && queueItem && (
                    <div className="flex items-center gap-2">
                      <Progress value={queueItem.progress * 100} className="h-1.5 flex-1" />
                      <span className="w-10 text-right font-mono text-2xs text-muted-foreground">
                        {Math.round(queueItem.progress * 100)}%
                      </span>
                    </div>
                  )}
                  {clip.exportRecord && (
                    <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                      <span
                        className="min-w-0 flex-1 truncate font-mono"
                        title={clip.exportRecord.file}
                      >
                        {clip.exportRecord.file}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 text-2xs"
                        onClick={() => void openExport(clip.id)}
                      >
                        <ExternalLink className="size-3" /> Open
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 text-2xs"
                        onClick={() => void openExport(clip.id, true)}
                      >
                        <FolderOpen className="size-3" /> Reveal
                      </Button>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
        <RefreshCw className="size-3" />
        Folder shape:{' '}
        <span className="font-mono">
          PROJECT / WATERMARK_PROFILE / CLIP / CLIP.mp4 + CLIP_caption.txt
        </span>
      </div>
    </div>
  )
}
