import { RotateCcw, Scissors, TimerReset } from 'lucide-react'
import type { ClipEdits, StudioClip } from '@shared/ipc-contract'
import { clampTrim } from '@shared/studio/cut'
import { formatShort } from '@shared/time'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'

interface ClipPanelProps {
  clip: StudioClip
  edits: ClipEdits
  trim: { startMs: number; endMs: number }
  paddingSec: number
  onTrimChange: (trim: { startMs: number; endMs: number }) => void
  onResetTrim: () => void
  onRecut: (extraPadding: boolean) => void
}

export function ClipPanel({
  clip,
  edits,
  trim,
  paddingSec,
  onTrimChange,
  onResetTrim,
  onRecut
}: ClipPanelProps) {
  const cut = clip.cut
  const cutStart = cut?.cutStartMs ?? 0
  const cutEnd = cut?.cutEndMs ?? 0
  const boundsStart = cut ? cutStart : Math.round(trim.startMs)
  const boundsEnd = cut ? cutEnd : Math.round(trim.endMs)

  const setStart = (startMs: number): void => {
    const next = clampTrim(startMs, trim.endMs, boundsStart, boundsEnd)
    onTrimChange(next)
  }
  const setEnd = (endMs: number): void => {
    const next = clampTrim(trim.startMs, endMs, boundsStart, boundsEnd)
    onTrimChange(next)
  }

  return (
    <div className="space-y-4 p-3">
      <div className="rounded-xl border border-border/50 bg-background/25 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-semibold">{clip.clip.topic}</div>
            <div className="mt-0.5 text-[9px] text-muted-foreground">
              {clip.clip.contentType} · {formatShort(cutEnd - cutStart)} cut
            </div>
          </div>
          <div className="flex gap-1">
            <Badge variant={clip.clip.viralityScore >= 8 ? 'success' : 'secondary'}>
              V {clip.clip.viralityScore}
            </Badge>
            <Badge variant={clip.clip.valueScore >= 8 ? 'success' : 'secondary'}>
              Val {clip.clip.valueScore}
            </Badge>
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
          {clip.clip.viewerValue}
        </p>
      </div>

      <div className="space-y-2 rounded-xl border border-border/50 bg-background/25 p-3">
        <div className="flex items-center justify-between">
          <div className="text-[10px] font-semibold">Fine trim</div>
          <span className="text-[9px] text-muted-foreground">
            cut {formatShort(cutStart)}–{formatShort(cutEnd)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <div className="text-[9px] text-muted-foreground">Start</div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Start minus 0.5 seconds"
                onClick={() => setStart(trim.startMs - 500)}
              >
                −
              </Button>
              <input
                type="number"
                step={0.1}
                value={(trim.startMs / 1000).toFixed(2)}
                onChange={(event) => setStart(Number(event.target.value) * 1000)}
                className="h-7 w-full rounded-md border border-border/60 bg-background/40 px-1.5 font-mono text-[10px]"
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[9px] text-muted-foreground">End</div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="End plus 0.5 seconds"
                onClick={() => setEnd(trim.endMs + 500)}
              >
                +
              </Button>
              <input
                type="number"
                step={0.1}
                value={(trim.endMs / 1000).toFixed(2)}
                onChange={(event) => setEnd(Number(event.target.value) * 1000)}
                className="h-7 w-full rounded-md border border-border/60 bg-background/40 px-1.5 font-mono text-[10px]"
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-6 gap-1 px-1.5 text-[9px]"
            onClick={() => setStart(trim.startMs - 500)}
          >
            <TimerReset className="size-2.5" />
            Start −0.5 s
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 gap-1 px-1.5 text-[9px]"
            onClick={() => setEnd(trim.endMs + 500)}
          >
            <TimerReset className="size-2.5" />
            End +0.5 s
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 gap-1 px-1.5 text-[9px]"
            onClick={onResetTrim}
          >
            <RotateCcw className="size-2.5" />
            Reset trim
          </Button>
        </div>
        <div className="text-[8.5px] leading-relaxed text-muted-foreground">
          Trim is saved per clip in <code>clips/edits/{clip.id}.json</code>; clips.json stays
          unchanged.
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-border/50 bg-background/25 p-3">
        <div className="text-[10px] font-semibold">Need more room?</div>
        <p className="text-[9px] leading-relaxed text-muted-foreground">
          A smart cut keeps the last keyframe before the clip. Re-cut this clip with{' '}
          {paddingSec + 5}s of padding to extend both sides.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-full gap-1 text-[9.5px]"
          onClick={() => onRecut(true)}
        >
          <Scissors className="size-3" />
          Re-cut with more padding
        </Button>
      </div>

      <div className="rounded-xl border border-border/50 bg-background/25 p-3 text-[9px] leading-relaxed text-muted-foreground">
        <div className="mb-1 font-medium text-foreground/70">Cut file</div>
        {cut ? (
          <>
            <div className="font-mono text-[8.5px]">{cut.path.split('/').slice(-1)[0]}</div>
            <div className="mt-1">
              {cut.mode} · {(cut.sizeBytes / 1024 / 1024).toFixed(2)} MB · {cut.codec}
            </div>
            <div className="mt-1 text-[8.5px]">
              keyframe offset {formatShort(cut.cutStartMs)} · padding saved as {cut.paddingSec}s
            </div>
          </>
        ) : (
          <span>Cutting has not finished for this clip.</span>
        )}
        {edits.trim && (
          <div className="mt-1 text-[8.5px] text-accent/80">
            saved trim {formatShort(edits.trim.startMs)}–{formatShort(edits.trim.endMs)}
          </div>
        )}
      </div>
    </div>
  )
}
