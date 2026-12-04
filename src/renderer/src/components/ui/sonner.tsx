import type { ComponentProps } from 'react'
import { Toaster as Sonner } from 'sonner'

type ToasterProps = ComponentProps<typeof Sonner>

function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      className="toaster group"
      position="bottom-right"
      gap={10}
      offset={{ right: 20, bottom: 132 }}
      mobileOffset={{ right: 16, bottom: 132 }}
      toastOptions={{
        classNames: {
          toast:
            'group toast !rounded-xl !border !border-border/80 !bg-popover !text-popover-foreground !shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)]',
          description: '!text-muted-foreground',
          actionButton: '!bg-primary !text-primary-foreground !rounded-lg',
          cancelButton: '!bg-muted !text-foreground !rounded-lg',
          error: '!text-[var(--danger)]'
        }
      }}
      {...props}
    />
  )
}

export { Toaster }
