import { useRef, useState } from 'react'
import { Image, Layers, Save, Star, Trash2, Type, X } from 'lucide-react'
import type { WatermarkConfig, WatermarkProfile } from '@shared/ipc-contract'
import { WATERMARK_POSITIONS, type WatermarkPosition } from '@shared/schemas/studio'
import { watermarkLayout } from '@shared/export'
import { CURATED_FONT_FAMILIES } from '@video/presets'
import { fontFamilyFor } from '@video/fonts'
import { cn } from '@renderer/lib/utils'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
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
import { useMediaUrl } from './use-media-url'

interface WatermarkPanelProps {
  profiles: WatermarkProfile[]
  defaultProfileId: string | null
  config: WatermarkConfig | null
  enabled: boolean
  profileId: string | null
  onConfigChange: (config: WatermarkConfig | null) => void
  onEnabledChange: (enabled: boolean) => void
  onSelectProfile: (profile: WatermarkProfile) => void
  onSaveProfile: (name: string, existingId?: string) => Promise<void>
  onDeleteProfile: (id: string) => Promise<void>
  onSetDefaultProfile: (id: string | null) => Promise<void>
  onImportImage: (path: string) => Promise<string | null>
  onApplyAll: () => Promise<void>
}

const POSITION_LABELS: Record<WatermarkPosition, string> = {
  'top-left': '↖',
  'top-center': '↑',
  'top-right': '↗',
  'middle-left': '←',
  center: '•',
  'middle-right': '→',
  'bottom-left': '↙',
  'bottom-center': '↓',
  'bottom-right': '↘'
}

function previewStyle(config: WatermarkConfig, width = 320, height = 180): React.CSSProperties {
  const layout = watermarkLayout({
    position: config.position,
    marginPercent: config.marginPercent,
    outputWidth: width,
    outputHeight: height,
    sizePercent: config.sizePercent,
    kind: config.type === 'image' ? 'image' : 'text'
  })
  return {
    position: 'absolute',
    left: layout.left,
    right: layout.right,
    top: layout.top,
    bottom: layout.bottom,
    transform: layout.transform,
    opacity: config.opacity,
    maxWidth: layout.maxWidth,
    width: layout.width,
    fontSize: layout.fontSize,
    fontFamily: fontFamilyFor(config.fontFamily),
    fontWeight: config.fontWeight,
    color: config.color,
    whiteSpace: 'nowrap',
    lineHeight: 1.1,
    ...(config.strokeEnabled && config.strokeWidth > 0
      ? { WebkitTextStroke: `${config.strokeWidth}px ${config.strokeColor}` }
      : {}),
    ...(config.shadow
      ? {
          textShadow: `${config.shadow.offsetX}px ${config.shadow.offsetY}px ${config.shadow.blur}px ${config.shadow.color}`
        }
      : {})
  }
}

function WatermarkPreview({ config }: { config: WatermarkConfig }) {
  const imageUrl = useMediaUrl(config.type === 'image' ? config.imagePath : null)
  return (
    <div className="relative aspect-video overflow-hidden rounded-md border border-border/40 bg-[linear-gradient(135deg,#3a3d46,#24262c)]">
      {config.type === 'image' && imageUrl ? (
        <img src={imageUrl} alt="" style={previewStyle(config)} />
      ) : config.type === 'text' ? (
        <span style={previewStyle(config)}>{config.text || 'Watermark'}</span>
      ) : null}
    </div>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-xs text-muted-foreground">{children}</span>
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  suffix,
  defaultValue,
  onChange
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  suffix: string
  defaultValue?: number
  onChange: (value: number) => void
}) {
  return (
    <label className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <FieldLabel>{label}</FieldLabel>
        <span className="flex items-center gap-1 font-mono text-2xs text-foreground/70">
          {value}
          {suffix}
          {defaultValue !== undefined && value !== defaultValue && (
            <button
              type="button"
              title={`Reset to ${defaultValue}${suffix}`}
              onClick={() => onChange(defaultValue)}
              className="rounded px-1 text-2xs text-accent hover:bg-[var(--accent-soft)]"
            >
              Reset
            </button>
          )}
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
    <label className="space-y-1">
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-1.5 rounded-md border border-border/50 bg-background/25 px-1.5 py-1">
        <input
          type="color"
          value={value.startsWith('#') ? value : '#ffffff'}
          onChange={(event) => onChange(event.target.value)}
          className="size-5 cursor-pointer rounded border border-border/60 bg-transparent p-0"
        />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          className="h-8 min-w-0 flex-1 bg-transparent font-mono text-xs outline-none"
        />
      </div>
    </label>
  )
}

function NameDialog({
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
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !name.trim()}
            onClick={async () => {
              setBusy(true)
              await onSubmit(name.trim())
              setBusy(false)
              onClose()
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function emptyTextConfig(): WatermarkConfig {
  return {
    type: 'text',
    imagePath: null,
    text: 'ClipForge',
    fontFamily: 'Montserrat',
    fontWeight: 800,
    color: '#FFFFFF',
    strokeColor: '#000000',
    strokeEnabled: false,
    strokeWidth: 2,
    shadow: { color: 'rgba(0,0,0,0.5)', blur: 6, offsetX: 0, offsetY: 2 },
    position: 'bottom-right',
    marginPercent: 5,
    sizePercent: 4,
    opacity: 0.75
  }
}

export function WatermarkPanel({
  profiles,
  defaultProfileId,
  config,
  enabled,
  profileId,
  onConfigChange,
  onEnabledChange,
  onSelectProfile,
  onSaveProfile,
  onDeleteProfile,
  onSetDefaultProfile,
  onImportImage,
  onApplyAll
}: WatermarkPanelProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [dialog, setDialog] = useState<'save' | 'rename' | null>(null)
  const active = config ?? emptyTextConfig()
  const selectedProfile = profiles.find((profile) => profile.id === profileId) ?? null
  const patch = (partial: Partial<WatermarkConfig>): void =>
    onConfigChange({ ...active, ...partial })

  const chooseImage = async (file: File): Promise<void> => {
    const path = window.api.files.getPathForFile(file)
    if (!path) return
    const stored = await onImportImage(path)
    if (stored) {
      onConfigChange({
        ...active,
        type: 'image',
        imagePath: stored,
        sizePercent: Math.min(active.sizePercent, 30)
      })
      onEnabledChange(true)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
        <div>
          <div className="text-2xs font-semibold">Watermark</div>
          <div className="text-2xs text-muted-foreground">
            {enabled ? (active.type === 'text' ? 'Text' : 'Image') : 'Off'} ·{' '}
            {active.position.replace('-', ' ')}
          </div>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1 px-2 text-2xs"
          onClick={() => void onApplyAll()}
        >
          <Layers className="size-3" />
          Apply to all
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/50 px-2 py-1.5">
        <label className="flex items-center gap-1 text-2xs text-muted-foreground">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => onEnabledChange(event.target.checked)}
          />
          On
        </label>
        <Button
          size="sm"
          variant={active.type === 'text' ? 'default' : 'ghost'}
          className="h-6 gap-1 px-1.5 text-2xs"
          onClick={() => {
            onConfigChange({ ...active, type: 'text' })
            onEnabledChange(true)
          }}
        >
          <Type className="size-2.5" /> Text
        </Button>
        <Button
          size="sm"
          variant={active.type === 'image' ? 'default' : 'ghost'}
          className="h-6 gap-1 px-1.5 text-2xs"
          onClick={() => fileRef.current?.click()}
        >
          <Image className="size-2.5" /> Image
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.svg,image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void chooseImage(file)
            event.target.value = ''
          }}
        />
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-2xs"
          onClick={() => setDialog('save')}
        >
          <Save className="size-2.5" /> Save profile
        </Button>
        {selectedProfile && (
          <>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-1.5 text-2xs"
              onClick={() => setDialog('rename')}
            >
              Rename
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 gap-1 px-1.5 text-2xs text-[var(--danger)]"
              onClick={() => void onDeleteProfile(selectedProfile.id)}
            >
              <Trash2 className="size-2.5" /> Delete
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1 px-1.5 text-2xs"
          onClick={() => void onSetDefaultProfile(enabled ? (selectedProfile?.id ?? null) : null)}
        >
          <Star className="size-2.5" /> Default
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-auto p-3">
        <div>
          <div className="mb-1 flex items-center justify-between">
            <FieldLabel>Profiles</FieldLabel>
            <span className="text-2xs text-muted-foreground">{profiles.length} saved</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onConfigChange(null)
                onEnabledChange(false)
              }}
              className={cn(
                'flex aspect-video flex-col items-center justify-center rounded-md border border-dashed bg-background/20 text-2xs text-muted-foreground',
                !enabled && 'border-primary/50 text-foreground'
              )}
            >
              <X className="size-3" />
              No watermark
            </button>
            {profiles.map((profile) => (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  onSelectProfile(profile)
                  onEnabledChange(true)
                }}
                className={cn(
                  'relative overflow-hidden rounded-md border bg-background/20 text-left',
                  profile.id === profileId
                    ? 'border-primary/60 ring-1 ring-primary/30'
                    : 'border-border/40'
                )}
              >
                <WatermarkPreview
                  config={
                    profile.config.type === 'none'
                      ? { ...emptyTextConfig(), text: 'None', opacity: 0.5 }
                      : profile.config
                  }
                />
                <div className="flex items-center gap-1 px-1.5 py-1">
                  <span className="truncate text-2xs">{profile.name}</span>
                  {profile.id === defaultProfileId && (
                    <Star className="size-2.5 fill-current text-[var(--warning)]" />
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {active.type === 'image' ? (
          <div className="space-y-2">
            <div className="rounded-md border border-border/40 bg-background/20 p-2 text-2xs text-muted-foreground">
              {active.imagePath ? active.imagePath.split('/').slice(-1)[0] : 'No image selected'}
            </div>
            <RangeField
              label="Width"
              value={active.sizePercent}
              min={2}
              max={60}
              step={1}
              suffix="%"
              defaultValue={12}
              onChange={(value) => patch({ sizePercent: value })}
            />
          </div>
        ) : (
          <div className="space-y-2">
            <Input
              value={active.text}
              onChange={(event) => patch({ text: event.target.value })}
              placeholder="Watermark text"
              className="h-8 text-2xs"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-1">
                <FieldLabel>Font</FieldLabel>
                <Select
                  value={active.fontFamily}
                  onValueChange={(value) => patch({ fontFamily: value })}
                >
                  <SelectTrigger className="h-8 text-2xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURATED_FONT_FAMILIES.map((font) => (
                      <SelectItem
                        key={font}
                        value={font}
                        style={{ fontFamily: fontFamilyFor(font) }}
                      >
                        {font}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="space-y-1">
                <FieldLabel>Weight</FieldLabel>
                <Select
                  value={String(active.fontWeight)}
                  onValueChange={(value) => patch({ fontWeight: Number(value) })}
                >
                  <SelectTrigger className="h-8 text-2xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[400, 500, 600, 700, 800, 900].map((weight) => (
                      <SelectItem key={weight} value={String(weight)}>
                        {weight}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>
            <RangeField
              label="Text size"
              value={active.sizePercent}
              min={1}
              max={15}
              step={0.5}
              suffix="% height"
              defaultValue={4}
              onChange={(value) => patch({ sizePercent: value })}
            />
            <div className="grid grid-cols-2 gap-1.5">
              <ColorField
                label="Color"
                value={active.color}
                onChange={(value) => patch({ color: value })}
              />
              {active.strokeEnabled && (
                <ColorField
                  label="Stroke"
                  value={active.strokeColor}
                  onChange={(value) => patch({ strokeColor: value })}
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={active.strokeEnabled}
                onChange={(event) => patch({ strokeEnabled: event.target.checked })}
              />
              Enable text stroke
            </label>
            {active.strokeEnabled && (
              <RangeField
                label="Stroke width"
                value={active.strokeWidth}
                min={0}
                max={10}
                step={0.5}
                suffix="px"
                defaultValue={2}
                onChange={(value) => patch({ strokeWidth: value })}
              />
            )}
          </div>
        )}

        <div>
          <FieldLabel>Position</FieldLabel>
          <div className="mt-1 grid w-24 grid-cols-3 gap-0.5">
            {WATERMARK_POSITIONS.map((position) => (
              <button
                key={position}
                type="button"
                title={position}
                onClick={() => patch({ position })}
                className={cn(
                  'flex h-8 items-center justify-center rounded border text-2xs',
                  active.position === position
                    ? 'border-primary/60 bg-[var(--accent-soft)] text-accent'
                    : 'border-border/50 text-muted-foreground'
                )}
              >
                {POSITION_LABELS[position]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <RangeField
            label="Margin"
            value={active.marginPercent}
            min={0}
            max={15}
            step={0.5}
            suffix="%"
            defaultValue={5}
            onChange={(value) => patch({ marginPercent: value })}
          />
          <RangeField
            label="Opacity"
            value={Math.round(active.opacity * 100)}
            min={0}
            max={100}
            step={1}
            suffix="%"
            defaultValue={75}
            onChange={(value) => patch({ opacity: value / 100 })}
          />
        </div>
        <div className="text-2xs leading-relaxed text-muted-foreground">
          Watermark sits above the video and below captions. Images are copied into app data.
        </div>
      </div>

      {dialog === 'save' && (
        <NameDialog
          title="Save watermark profile"
          initial={`${active.type === 'text' ? active.text : 'Image'} watermark`}
          onClose={() => setDialog(null)}
          onSubmit={(name) => onSaveProfile(name)}
        />
      )}
      {dialog === 'rename' && selectedProfile && (
        <NameDialog
          title="Rename watermark profile"
          initial={selectedProfile.name}
          onClose={() => setDialog(null)}
          onSubmit={(name) => onSaveProfile(name, selectedProfile.id)}
        />
      )}
    </div>
  )
}
