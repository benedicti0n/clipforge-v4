import { useState } from 'react'
import { Check, FolderOpen, Moon, Settings2, Sun } from 'lucide-react'
import type { Settings } from '@shared/ipc-contract'
import { call } from '@renderer/lib/api'
import { cn } from '@renderer/lib/utils'
import { useAppStore } from '@renderer/stores/app-store'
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

interface SettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function FolderField({
  label,
  hint,
  value,
  onChoose,
  onChange
}: {
  label: string
  hint: string
  value: string
  onChoose: () => void
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label className="text-[11px] font-medium text-foreground/90">{label}</label>
        <span className="text-[10px] text-muted-foreground">{hint}</span>
      </div>
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) =>
            event.currentTarget.setSelectionRange(
              event.currentTarget.value.length,
              event.currentTarget.value.length
            )
          }
          spellCheck={false}
          className="h-9 flex-1 font-mono text-[10.5px] text-muted-foreground"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onChoose}
          className="h-9 shrink-0"
        >
          <FolderOpen className="size-3.5" />
          Choose
        </Button>
      </div>
    </div>
  )
}

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  if (!open) return null
  return <SettingsDialogBody onOpenChange={onOpenChange} />
}

function SettingsDialogBody({ onOpenChange }: Pick<SettingsDialogProps, 'onOpenChange'>) {
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const [form, setForm] = useState<Settings | null>(settings ? { ...settings } : null)
  const [saving, setSaving] = useState(false)

  if (!form) return null

  const chooseFolder = async (field: 'workspaceDir' | 'outputDir'): Promise<void> => {
    const title =
      field === 'workspaceDir' ? 'Choose the projects workspace' : 'Choose the output folder'
    const result = await call(window.api.settings.pickFolder({ title, defaultPath: form[field] }))
    if (result.path) {
      setForm((current) => (current ? { ...current, [field]: result.path as string } : current))
    }
  }

  const save = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    const padding = Number(form.cutPaddingSec)
    const ok = await updateSettings({
      workspaceDir: form.workspaceDir,
      outputDir: form.outputDir,
      uploadMode: form.uploadMode,
      cutPaddingSec: Number.isFinite(padding) ? Math.max(0, Math.min(30, padding)) : 0,
      keepAudio: form.keepAudio,
      renderConcurrency: Math.max(1, Math.min(8, Number(form.renderConcurrency) || 6)),
      exportQuality: form.exportQuality,
      maxCostPerRequestUsd: Math.max(0, Number(form.maxCostPerRequestUsd) || 0.05),
      maxPromptPricePerM: Math.max(0, Number(form.maxPromptPricePerM) || 0.6),
      clipsMaxTokens: Math.max(256, Math.min(200_000, Number(form.clipsMaxTokens) || 16_000)),
      captionsMaxTokens: Math.max(256, Math.min(100_000, Number(form.captionsMaxTokens) || 4_000)),
      theme: form.theme
    })
    setSaving(false)
    if (ok) onOpenChange(false)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-xl border border-border/60 bg-muted/40 text-accent">
              <Settings2 className="size-4" />
            </span>
            <DialogTitle>Settings</DialogTitle>
          </div>
          <DialogDescription>
            Folders, upload behaviour and appearance. Everything is stored locally in your ClipForge
            data folder.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <section className="space-y-3">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Folders
            </div>
            <FolderField
              label="Projects workspace"
              hint="project.json + media"
              value={form.workspaceDir}
              onChoose={() => void chooseFolder('workspaceDir')}
              onChange={(value) =>
                setForm((current) => (current ? { ...current, workspaceDir: value } : current))
              }
            />
            <FolderField
              label="Output folder"
              hint="finished clips + captions"
              value={form.outputDir}
              onChoose={() => void chooseFolder('outputDir')}
              onChange={(value) =>
                setForm((current) => (current ? { ...current, outputDir: value } : current))
              }
            />
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium">Upload mode</label>
              <Select
                value={form.uploadMode}
                onValueChange={(value) =>
                  setForm((current) =>
                    current ? { ...current, uploadMode: value as Settings['uploadMode'] } : current
                  )
                }
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="copy">Copy into project (safe)</SelectItem>
                  <SelectItem value="reference">Reference in place (saves disk)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Copy protects your source from being moved. Reference is for huge files.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium">Cut padding</label>
              <div className="relative">
                <Input
                  type="number"
                  min={0}
                  max={30}
                  step={0.5}
                  value={form.cutPaddingSec}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, cutPaddingSec: Number(event.target.value) } : current
                    )
                  }
                  className="h-9 pr-16"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
                  seconds
                </span>
              </div>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Extra handle around auto-cuts and re-cuts.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium">Export quality</label>
              <Select
                value={form.exportQuality}
                onValueChange={(value) =>
                  setForm((current) =>
                    current
                      ? { ...current, exportQuality: value as Settings['exportQuality'] }
                      : current
                  )
                }
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Standard (8M / 6M / 5M)</SelectItem>
                  <SelectItem value="high">High (1.5× bitrate)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Applies to VideoToolbox exports; software fallback stays CRF 18.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium">Render concurrency</label>
              <Input
                type="number"
                min={1}
                max={8}
                value={form.renderConcurrency}
                onChange={(event) =>
                  setForm((current) =>
                    current
                      ? { ...current, renderConcurrency: Number(event.target.value) }
                      : current
                  )
                }
                className="h-9"
              />
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Remotion tabs rendered in parallel. 6 was fastest on this M1.
              </p>
            </div>
          </section>

          <section className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              AI budget
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium">Max cost per request</label>
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    step={0.01}
                    value={form.maxCostPerRequestUsd}
                    onChange={(event) =>
                      setForm((current) =>
                        current
                          ? { ...current, maxCostPerRequestUsd: Number(event.target.value) }
                          : current
                      )
                    }
                    className="h-9 pr-8"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
                    $
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Requests estimated above this are blocked unless you press Allow once.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium">Max prompt price</label>
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    step={0.01}
                    value={form.maxPromptPricePerM}
                    onChange={(event) =>
                      setForm((current) =>
                        current
                          ? { ...current, maxPromptPricePerM: Number(event.target.value) }
                          : current
                      )
                    }
                    className="h-9 pr-14"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
                    $/M
                  </span>
                </div>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  The model picker hides pricier models by default.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium">Clips max tokens</label>
                <Input
                  type="number"
                  min={256}
                  max={200_000}
                  value={form.clipsMaxTokens}
                  onChange={(event) =>
                    setForm((current) =>
                      current ? { ...current, clipsMaxTokens: Number(event.target.value) } : current
                    )
                  }
                  className="h-9"
                />
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Output cap for Clips JSON (default 16,000).
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium">Captions max tokens</label>
                <Input
                  type="number"
                  min={256}
                  max={100_000}
                  value={form.captionsMaxTokens}
                  onChange={(event) =>
                    setForm((current) =>
                      current
                        ? { ...current, captionsMaxTokens: Number(event.target.value) }
                        : current
                    )
                  }
                  className="h-9"
                />
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Output cap per captions request (default 4,000).
                </p>
              </div>
            </div>
          </section>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-border/60 bg-background/25 px-3.5 py-3">
            <span>
              <span className="block text-[11px] font-medium">Keep extracted audio</span>
              <span className="mt-0.5 block text-[10px] text-muted-foreground">
                Keep the 16 kHz WAV from transcription instead of deleting it after success.
              </span>
            </span>
            <input
              type="checkbox"
              checked={form.keepAudio}
              onChange={(event) =>
                setForm((current) =>
                  current ? { ...current, keepAudio: event.target.checked } : current
                )
              }
              className="size-4 accent-[var(--primary)]"
            />
          </label>

          <section className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Appearance
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 'dark', label: 'Dark', hint: 'Warm charcoal', icon: Moon },
                  { value: 'light', label: 'Light', hint: 'Warm paper', icon: Sun }
                ] as const
              ).map((option) => {
                const Icon = option.icon
                const active = form.theme === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() =>
                      setForm((current) =>
                        current ? { ...current, theme: option.value } : current
                      )
                    }
                    className={cn(
                      'flex items-center gap-3 rounded-xl border p-3 text-left transition',
                      active
                        ? 'border-primary/50 bg-[var(--accent-soft)]'
                        : 'border-border/60 bg-background/25 hover:border-border hover:bg-background/40'
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-8 place-items-center rounded-lg border',
                        active
                          ? 'border-primary/30 bg-primary/15 text-accent'
                          : 'border-border/60 bg-muted/40 text-muted-foreground'
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-medium">{option.label}</span>
                      <span className="block text-[10px] text-muted-foreground">{option.hint}</span>
                    </span>
                    {active && <Check className="size-3.5 text-accent" />}
                  </button>
                )
              })}
            </div>
          </section>
        </div>

        <DialogFooter className="items-center border-t border-border/50 pt-4 sm:justify-between">
          <span className="text-[10px] text-muted-foreground">
            settings.json · schema v{form.schemaVersion}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
