import { useState } from 'react'
import { Check, Copy, Layers, Save, Star, Trash2 } from 'lucide-react'
import type { CaptionPreset, CaptionStyle, ClipEdits, StudioClip } from '@shared/ipc-contract'
import { CURATED_FONT_FAMILIES } from '@video/presets'
import { cn } from '@renderer/lib/utils'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { CaptionMiniPreview } from './CaptionMiniPreview'

interface CaptionPanelProps {
  clip: StudioClip
  edits: ClipEdits
  style: CaptionStyle
  preset: CaptionPreset
  presets: CaptionPreset[]
  defaultPresetId: string
  onSelectPreset: (preset: CaptionPreset) => void
  onStyleChange: (style: CaptionStyle) => void
  onResetStyle: () => void
  onApplyAll: () => void
  onSavePreset: (name: string, existingId?: string) => Promise<void>
  onDeletePreset: (id: string) => Promise<void>
  onSetDefaultPreset: (id: string) => Promise<void>
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-[9.5px] text-muted-foreground">{children}</span>
}

function ColorField({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-background/25 px-2 py-1">
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-[9px] text-muted-foreground">{value}</span>
        <input
          type="color"
          value={value.startsWith('#') ? value : '#ffffff'}
          onChange={(event) => onChange(event.target.value)}
          className="size-5 cursor-pointer rounded border border-border/60 bg-transparent p-0"
        />
      </div>
    </label>
  )
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  onChange,
  suffix
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  suffix?: string
}) {
  return (
    <label className="space-y-1">
      <div className="flex items-center justify-between">
        <FieldLabel>{label}</FieldLabel>
        <span className="font-mono text-[9px] text-foreground/70">
          {value}
          {suffix ?? ''}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-1 w-full accent-[var(--accent)]"
      />
    </label>
  )
}

function PresetNameDialog({
  title,
  initial,
  onClose,
  onSubmit
}: {
  title: string
  initial: string
  onClose: () => void
  onSubmit: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const submit = async (): Promise<void> => {
    if (!name.trim()) return
    setBusy(true)
    await onSubmit(name.trim())
    setBusy(false)
    onClose()
  }
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Custom presets live in the app data folder.</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit()
          }}
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !name.trim()} onClick={() => void submit()}>
            {busy ? 'Saving…' : 'Save preset'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CaptionPanel({
  clip,
  edits,
  style,
  preset,
  presets,
  defaultPresetId,
  onSelectPreset,
  onStyleChange,
  onResetStyle,
  onApplyAll,
  onSavePreset,
  onDeletePreset,
  onSetDefaultPreset
}: CaptionPanelProps) {
  const [dialog, setDialog] = useState<'save' | 'rename' | null>(null)
  const hasOverrides = Object.keys(edits.styleOverrides).length > 0
  const customSelected = !preset.builtin

  const patch = (partial: Partial<CaptionStyle>): void => onStyleChange({ ...style, ...partial })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
        <div>
          <div className="text-[11px] font-semibold">Caption presets</div>
          <div className="text-[9px] text-muted-foreground">
            {clip.clip.topic} · {preset.name}
            {hasOverrides ? ' · edited' : ''}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-[9.5px]"
          onClick={() => void onApplyAll()}
        >
          <Layers className="size-3" />
          Apply to all
        </Button>
      </div>

      <div className="max-h-[250px] min-h-0 overflow-auto p-2">
        <div className="grid grid-cols-2 gap-1.5">
          {presets.map((entry) => {
            const selected = entry.id === preset.id
            return (
              <button
                key={entry.id}
                type="button"
                data-preset-id={entry.id}
                onClick={() => onSelectPreset(entry)}
                className={cn(
                  'group overflow-hidden rounded-lg border bg-background/25 text-left transition',
                  selected
                    ? 'border-primary/60 ring-1 ring-primary/30'
                    : 'border-border/50 hover:border-border'
                )}
              >
                <div className="relative aspect-video overflow-hidden">
                  <CaptionMiniPreview caption={entry.style} />
                  <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/70 to-transparent px-1.5 py-1">
                    <span className="truncate text-[8.5px] font-medium text-white">
                      {entry.name}
                    </span>
                    {entry.id === defaultPresetId && (
                      <Star className="size-2.5 fill-current text-[var(--warning)]" />
                    )}
                  </div>
                  {selected && (
                    <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground">
                      <Check className="size-2.5" />
                    </span>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 border-y border-border/50 px-2 py-1.5">
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-[9px]"
          onClick={() => setDialog('save')}
        >
          <Save className="size-2.5" />
          Save custom
        </Button>
        {customSelected && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-1.5 text-[9px]"
            onClick={() => setDialog('rename')}
          >
            <Copy className="size-2.5" />
            Rename
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-[9px]"
          onClick={() => void onSetDefaultPreset(preset.id)}
        >
          <Star className="size-2.5" />
          Set default
        </Button>
        {customSelected && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-1.5 text-[9px] text-[var(--danger)]"
            onClick={() => void onDeletePreset(preset.id)}
          >
            <Trash2 className="size-2.5" />
            Delete
          </Button>
        )}
        {hasOverrides && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-1.5 text-[9px] text-muted-foreground"
            onClick={onResetStyle}
          >
            Reset style
          </Button>
        )}
        {customSelected && <Badge variant="outline">custom</Badge>}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1">
            <FieldLabel>Font</FieldLabel>
            <Select
              value={style.fontFamily}
              onValueChange={(value) => patch({ fontFamily: value })}
            >
              <SelectTrigger className="h-7 text-[9.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CURATED_FONT_FAMILIES.map((font) => (
                  <SelectItem key={font} value={font}>
                    {font}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1">
            <FieldLabel>Weight</FieldLabel>
            <Select
              value={String(style.fontWeight)}
              onValueChange={(value) => patch({ fontWeight: Number(value) })}
            >
              <SelectTrigger className="h-7 text-[9.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((weight) => (
                  <SelectItem key={weight} value={String(weight)}>
                    {weight}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>

        <RangeField
          label="Font size"
          value={style.fontSize}
          min={3}
          max={20}
          step={0.5}
          suffix="% height"
          onChange={(value) => patch({ fontSize: value })}
        />

        <div className="grid grid-cols-2 gap-1.5">
          <ColorField
            label="Text"
            value={style.textColor}
            onChange={(value) => patch({ textColor: value })}
          />
          <ColorField
            label="Active"
            value={style.activeColor}
            onChange={(value) => patch({ activeColor: value })}
          />
          <ColorField
            label="Stroke"
            value={style.strokeColor}
            onChange={(value) => patch({ strokeColor: value })}
          />
          <RangeField
            label="Stroke width"
            value={style.strokeWidth}
            min={0}
            max={12}
            step={0.5}
            onChange={(value) => patch({ strokeWidth: value })}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1">
            <FieldLabel>Transform</FieldLabel>
            <Select
              value={style.textTransform}
              onValueChange={(value) =>
                patch({ textTransform: value as CaptionStyle['textTransform'] })
              }
            >
              <SelectTrigger className="h-7 text-[9.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Normal</SelectItem>
                <SelectItem value="uppercase">UPPERCASE</SelectItem>
                <SelectItem value="lowercase">lowercase</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1">
            <FieldLabel>Position</FieldLabel>
            <Select
              value={style.position}
              onValueChange={(value) => patch({ position: value as CaptionStyle['position'] })}
            >
              <SelectTrigger className="h-7 text-[9.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="top">Top</SelectItem>
                <SelectItem value="middle">Middle</SelectItem>
                <SelectItem value="bottom">Bottom</SelectItem>
              </SelectContent>
            </Select>
          </label>
        </div>

        <RangeField
          label="Offset"
          value={style.offsetPercent}
          min={0}
          max={80}
          step={1}
          suffix="%"
          onChange={(value) => patch({ offsetPercent: value })}
        />

        <div className="grid grid-cols-2 gap-1.5">
          <label className="space-y-1">
            <FieldLabel>Animation</FieldLabel>
            <Select
              value={style.animation}
              onValueChange={(value) => patch({ animation: value as CaptionStyle['animation'] })}
            >
              <SelectTrigger className="h-7 text-[9.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="pop">Pop</SelectItem>
                <SelectItem value="karaoke">Karaoke</SelectItem>
                <SelectItem value="bounce">Bounce</SelectItem>
                <SelectItem value="fade">Fade</SelectItem>
                <SelectItem value="box">Box</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <RangeField
            label="Max words"
            value={style.maxWordsPerPage}
            min={1}
            max={12}
            step={1}
            onChange={(value) => patch({ maxWordsPerPage: value })}
          />
        </div>

        <RangeField
          label="Page length"
          value={style.combineMs}
          min={300}
          max={4000}
          step={100}
          suffix="ms"
          onChange={(value) => patch({ combineMs: value })}
        />

        <details className="rounded-lg border border-border/50 bg-background/20 px-2.5 py-2">
          <summary className="cursor-pointer text-[9.5px] text-muted-foreground">
            Shadow & background
          </summary>
          <div className="mt-2 space-y-2">
            <label className="flex items-center gap-1.5 text-[9.5px] text-muted-foreground">
              <input
                type="checkbox"
                checked={Boolean(style.shadow)}
                onChange={(event) =>
                  patch({
                    shadow: event.target.checked
                      ? { color: 'rgba(0,0,0,0.6)', blur: 8, offsetX: 0, offsetY: 4 }
                      : null
                  })
                }
              />
              Shadow
            </label>
            {style.shadow && (
              <div className="grid grid-cols-2 gap-1.5">
                <label className="space-y-1">
                  <FieldLabel>Color</FieldLabel>
                  <input
                    value={style.shadow.color}
                    onChange={(event) =>
                      patch({ shadow: { ...style.shadow!, color: event.target.value } })
                    }
                    className="h-7 w-full rounded-md border border-border/60 bg-background/40 px-1.5 font-mono text-[9px]"
                  />
                </label>
                <RangeField
                  label="Blur"
                  value={style.shadow.blur}
                  min={0}
                  max={30}
                  step={1}
                  onChange={(value) => patch({ shadow: { ...style.shadow!, blur: value } })}
                />
              </div>
            )}
            <label className="flex items-center gap-1.5 text-[9.5px] text-muted-foreground">
              <input
                type="checkbox"
                checked={Boolean(style.background)}
                onChange={(event) =>
                  patch({
                    background: event.target.checked
                      ? {
                          color: '#000000',
                          opacity: 0.7,
                          radius: 12,
                          paddingX: 24,
                          paddingY: 12
                        }
                      : null
                  })
                }
              />
              Background box
            </label>
            {style.background && (
              <div className="grid grid-cols-2 gap-1.5">
                <ColorField
                  label="Color"
                  value={style.background.color}
                  onChange={(value) =>
                    patch({ background: { ...style.background!, color: value } })
                  }
                />
                <RangeField
                  label="Opacity"
                  value={style.background.opacity}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(value) =>
                    patch({ background: { ...style.background!, opacity: value } })
                  }
                />
              </div>
            )}
          </div>
        </details>
      </div>

      {dialog === 'save' && (
        <PresetNameDialog
          title="Save custom preset"
          initial={`${preset.name} copy`}
          onClose={() => setDialog(null)}
          onSubmit={(name) => onSavePreset(name)}
        />
      )}
      {dialog === 'rename' && (
        <PresetNameDialog
          title="Rename custom preset"
          initial={preset.name}
          onClose={() => setDialog(null)}
          onSubmit={(name) => onSavePreset(name, preset.id)}
        />
      )}
    </div>
  )
}
