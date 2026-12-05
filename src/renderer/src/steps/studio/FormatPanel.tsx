import { Layers } from 'lucide-react'
import type { FormatConfig } from '@shared/ipc-contract'
import { ASPECTS, FRAMINGS } from '@shared/schemas/studio'
import { outputSizeFor } from '@shared/export'
import { cn } from '@renderer/lib/utils'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'

const ASPECT_LABELS: Record<(typeof ASPECTS)[number], string> = {
  source: 'Source',
  '16:9': '16:9',
  '9:16': '9:16',
  '1:1': '1:1',
  '4:5': '4:5'
}

const FRAMING_LABELS: Record<(typeof FRAMINGS)[number], string> = {
  'crop-center': 'Crop center',
  'fit-blur': 'Fit + blur',
  'fit-black': 'Fit black'
}

export function FormatPanel({
  format,
  sourceWidth,
  sourceHeight,
  onChange,
  onApplyAll
}: {
  format: FormatConfig
  sourceWidth: number
  sourceHeight: number
  onChange: (format: FormatConfig) => void
  onApplyAll: () => Promise<void>
}) {
  const output = outputSizeFor(format.aspect, sourceWidth, sourceHeight, format.matchSource)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
        <div>
          <div className="text-[11px] font-semibold">Format</div>
          <div className="text-[9px] text-muted-foreground">
            {ASPECT_LABELS[format.aspect]} · {FRAMING_LABELS[format.framing]}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-[9px]"
          onClick={() => void onApplyAll()}
        >
          <Layers className="size-3" />
          Apply to all
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-3">
        <div>
          <div className="mb-1 text-[9px] text-muted-foreground">Aspect</div>
          <div className="grid grid-cols-5 gap-1">
            {ASPECTS.map((aspect) => (
              <button
                key={aspect}
                type="button"
                onClick={() => onChange({ ...format, aspect })}
                className={cn(
                  'rounded-md border px-1 py-2 text-[9px]',
                  format.aspect === aspect
                    ? 'border-primary/60 bg-[var(--accent-soft)] text-accent'
                    : 'border-border/50 text-muted-foreground'
                )}
              >
                {ASPECT_LABELS[aspect]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[9px] text-muted-foreground">Framing</div>
          <div className="grid grid-cols-3 gap-1">
            {FRAMINGS.map((framing) => (
              <button
                key={framing}
                type="button"
                onClick={() => onChange({ ...format, framing })}
                className={cn(
                  'rounded-md border px-1 py-2 text-[8.5px]',
                  format.framing === framing
                    ? 'border-primary/60 bg-[var(--accent-soft)] text-accent'
                    : 'border-border/50 text-muted-foreground'
                )}
              >
                {FRAMING_LABELS[framing]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-border/50 bg-background/25 px-2.5 py-2">
          <div>
            <div className="text-[9.5px]">Output size</div>
            <div className="text-[8.5px] text-muted-foreground">
              {sourceWidth}×{sourceHeight} source
            </div>
          </div>
          <Badge variant="outline" className="font-mono">
            {output.width}×{output.height}
          </Badge>
        </div>

        <label className="flex items-center gap-1.5 text-[9.5px] text-muted-foreground">
          <input
            type="checkbox"
            checked={format.matchSource}
            onChange={(event) => onChange({ ...format, matchSource: event.target.checked })}
          />
          Match source long side (up to 1920)
        </label>

        {format.framing === 'crop-center' && (
          <div className="space-y-3 rounded-lg border border-border/50 bg-background/25 p-2.5">
            <div className="text-[9.5px] font-medium">Pan</div>
            <label className="space-y-1">
              <div className="flex justify-between text-[9px] text-muted-foreground">
                <span>Horizontal</span>
                <span className="font-mono">{format.panX}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={format.panX}
                onChange={(event) => onChange({ ...format, panX: Number(event.target.value) })}
                className="h-1 w-full accent-[var(--accent)]"
              />
            </label>
            <label className="space-y-1">
              <div className="flex justify-between text-[9px] text-muted-foreground">
                <span>Vertical</span>
                <span className="font-mono">{format.panY}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={format.panY}
                onChange={(event) => onChange({ ...format, panY: Number(event.target.value) })}
                className="h-1 w-full accent-[var(--accent)]"
              />
            </label>
          </div>
        )}

        {format.framing === 'fit-blur' && (
          <div className="rounded-lg border border-[rgba(255,196,0,0.2)] bg-[rgba(255,196,0,0.05)] px-2.5 py-2 text-[8.5px] leading-relaxed text-[var(--warning)]">
            Fit + blur renders a second blurred video layer; expect a higher render cost.
          </div>
        )}
      </div>
    </div>
  )
}
