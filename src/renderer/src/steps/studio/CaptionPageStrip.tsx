import { useState } from 'react'
import { Pencil } from 'lucide-react'
import type { CaptionPage } from '@shared/studio/captions'
import { formatShort } from '@shared/time'
import { cn } from '@renderer/lib/utils'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'

export function CaptionPageStrip({
  pages,
  activeIndex,
  textOverrides,
  onSeek,
  onTextOverrides
}: {
  pages: CaptionPage[]
  activeIndex: number
  textOverrides: Record<string, string>
  onSeek: (page: CaptionPage) => void
  onTextOverrides: (overrides: Record<string, string>) => void
}) {
  const [editing, setEditing] = useState<CaptionPage | null>(null)

  if (pages.length === 0) {
    return (
      <div className="rounded-lg border border-border/50 bg-background/25 px-3 py-2 text-[9.5px] text-muted-foreground">
        No word timings inside this trim. Move the trim to include spoken words.
      </div>
    )
  }

  return (
    <>
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {pages.map((page, index) => (
          <button
            key={`${page.startMs}-${index}`}
            type="button"
            data-caption-page={index}
            onClick={() => onSeek(page)}
            onDoubleClick={() => setEditing(page)}
            className={cn(
              'shrink-0 rounded-lg border px-2 py-1 text-left text-[9px] transition',
              index === activeIndex
                ? 'border-primary/60 bg-[var(--accent-soft)] text-foreground'
                : 'border-border/50 bg-background/25 text-muted-foreground hover:border-border'
            )}
            title="Click to seek · double-click to edit text"
          >
            <div className="font-mono text-[8px] text-accent/70">
              {formatShort(page.startMs)}–{formatShort(page.endMs)}
            </div>
            <div className="max-w-[190px] truncate">{page.text.trim()}</div>
          </button>
        ))}
      </div>
      {editing && (
        <PageTextEditor
          page={editing}
          overrides={textOverrides}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            onTextOverrides(next)
            setEditing(null)
          }}
        />
      )}
    </>
  )
}

function PageTextEditor({
  page,
  overrides,
  onClose,
  onSave
}: {
  page: CaptionPage
  overrides: Record<string, string>
  onClose: () => void
  onSave: (overrides: Record<string, string>) => void
}) {
  const initial = page.words.map((word) => overrides[String(word.index)] ?? word.text.trim())
  const [values, setValues] = useState(initial)

  const save = (): void => {
    const next = { ...overrides }
    page.words.forEach((word, index) => {
      const value = values[index]?.trim() ?? ''
      if (value && value !== word.text.trim()) next[String(word.index)] = value
      else delete next[String(word.index)]
    })
    onSave(next)
  }

  const reset = (): void => {
    const next = { ...overrides }
    for (const word of page.words) delete next[String(word.index)]
    onSave(next)
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="size-4" /> Edit caption text
          </DialogTitle>
          <DialogDescription>
            Timing stays fixed. The word count is enforced; empty words are ignored.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {page.words.map((word, index) => (
            <div key={`${word.index}-${index}`} className="flex items-center gap-2">
              <span className="w-20 shrink-0 font-mono text-[8.5px] text-muted-foreground">
                {formatShort(word.startMs)}–{formatShort(word.endMs)}
              </span>
              <input
                value={values[index] ?? ''}
                onChange={(event) => {
                  const next = [...values]
                  next[index] = event.target.value
                  setValues(next)
                }}
                className="h-7 flex-1 rounded-md border border-border/60 bg-background/40 px-2 text-[10px]"
              />
            </div>
          ))}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={reset}>
            Reset text
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>Save text</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
