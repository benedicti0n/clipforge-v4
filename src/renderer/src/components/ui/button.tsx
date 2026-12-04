import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@renderer/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[0_8px_24px_-10px_rgba(124,127,242,0.9)] hover:brightness-110 active:brightness-95',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/75 border border-white/5',
        outline:
          'border border-border bg-transparent text-foreground hover:bg-muted/70 hover:border-white/15',
        ghost: 'text-foreground hover:bg-muted/70',
        destructive: 'bg-destructive text-destructive-foreground hover:brightness-110',
        soft: 'bg-[var(--accent-soft)] text-accent hover:bg-[var(--accent-softer)] border border-primary/20',
        link: 'text-accent underline-offset-4 hover:underline'
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 rounded-lg px-3 text-xs',
        lg: 'h-11 rounded-xl px-6 text-[15px]',
        icon: 'size-9 rounded-full',
        'icon-sm': 'size-7 rounded-full',
        pill: 'h-8 rounded-full px-3 text-xs'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)

export interface ButtonProps
  extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

export { Button, buttonVariants }
