import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, Copy, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@renderer/components/ui/button'
import { Card } from '@renderer/components/ui/card'

export class StepErrorBoundary extends Component<
  { step: string; children: ReactNode },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[step:${this.props.step}]`, error, info.componentStack)
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children
    const text = `${this.state.error.name}: ${this.state.error.message}\n${this.state.error.stack ?? ''}`
    return (
      <Card className="space-y-3 border-[rgba(239,107,107,0.25)] p-5">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--danger)]">
          <AlertTriangle className="size-4" /> This step hit an error
        </div>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border/50 bg-background/40 p-3 font-mono text-[10px] text-muted-foreground">
          {text}
        </pre>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              void window.api.system.copyText(text).then(() => toast.success('Error copied'))
            }
          >
            <Copy className="size-3.5" /> Copy error
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => this.setState({ error: null })}>
            <RotateCcw className="size-3.5" /> Reload step
          </Button>
        </div>
      </Card>
    )
  }
}
