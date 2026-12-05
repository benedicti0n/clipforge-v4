import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@renderer/lib/utils'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/components/ui/collapsible'

export function StudioSection({
  id,
  title,
  children,
  defaultOpen = true
}: {
  id: string
  title: string
  children: ReactNode
  defaultOpen?: boolean
}) {
  const storageKey = `clipforge.studio.section.${id}`
  const [open, setOpen] = useState(() => {
    const stored = localStorage.getItem(storageKey)
    return stored === null ? defaultOpen : stored === 'open'
  })

  useEffect(() => {
    localStorage.setItem(storageKey, open ? 'open' : 'closed')
  }, [open, storageKey])

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex min-h-0 flex-1 flex-col">
      <CollapsibleTrigger className="flex h-10 shrink-0 items-center justify-between border-b border-border/50 px-4 text-[15px] font-semibold outline-none transition hover:bg-background/25">
        {title}
        <ChevronDown
          className={cn('size-4 text-muted-foreground transition-transform', !open && '-rotate-90')}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="min-h-0 flex-1 overflow-hidden">
        <div className="flex h-full min-h-0 flex-col">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}
