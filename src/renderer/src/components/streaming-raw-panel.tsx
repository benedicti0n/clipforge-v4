import { useEffect, useRef, useState } from 'react'
import { isNearBottom } from '@shared/ui/scroll'
import { Button } from '@renderer/components/ui/button'

export function StreamingRawPanel({ text, streaming }: { text: string; streaming: boolean }) {
  const rawRef = useRef<HTMLDivElement>(null)
  const [autoScroll, setAutoScroll] = useState(true)

  useEffect(() => {
    if (!streaming || !autoScroll) return
    const element = rawRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [text, streaming, autoScroll])

  return (
    <div
      data-testid="streaming-panel"
      className="relative h-[40vh] min-h-[240px] max-h-[520px] shrink-0 overflow-hidden border-b border-border/40"
    >
      <div
        ref={rawRef}
        data-testid="streaming-scroll"
        onScroll={(event) => {
          const element = event.currentTarget
          setAutoScroll(isNearBottom(element.scrollHeight, element.scrollTop, element.clientHeight))
        }}
        className="h-full overflow-y-auto overflow-x-hidden p-4"
      >
        <pre className="whitespace-pre-wrap font-mono text-2xs leading-relaxed text-foreground/85 [overflow-wrap:anywhere]">
          {text || (streaming ? 'Waiting for the first token…' : 'No response yet.')}
        </pre>
      </div>
      {streaming && !autoScroll && (
        <Button
          size="sm"
          variant="outline"
          className="absolute bottom-3 right-3 h-8 gap-1 text-2xs shadow-lg"
          onClick={() => {
            setAutoScroll(true)
            const element = rawRef.current
            if (element) element.scrollTop = element.scrollHeight
          }}
        >
          Jump to latest
        </Button>
      )}
    </div>
  )
}
