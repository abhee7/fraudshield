import type { ComponentProps, ReactNode } from 'react'
import { cn } from './cn'

type CardPadding = 'none' | 'sm' | 'md' | 'lg'

const PADDING: Record<CardPadding, string> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6 sm:p-7',
}

export interface CardProps extends ComponentProps<'div'> {
  /** Inner padding. Default `md` (20px). Use `none` for edge-to-edge tables. */
  padding?: CardPadding
  /** Raised variant uses surface-2 (for nesting a card inside a card). */
  variant?: 'default' | 'raised' | 'outline'
  /** Hover lift + border highlight (for clickable cards). */
  interactive?: boolean
  /** Blue hairline along the top edge — reserve for the one key card per view. */
  accent?: boolean
  /** Render as a different element, e.g. `section` / `article`. */
  as?: 'div' | 'section' | 'article' | 'aside'
}

export function Card({
  padding = 'md',
  variant = 'default',
  interactive = false,
  accent = false,
  as: Tag = 'div',
  className,
  ...props
}: CardProps) {
  return (
    <Tag
      className={cn(
        'rounded-xl border',
        variant === 'default' && 'border-line bg-surface/90 shadow-card backdrop-blur-[2px]',
        variant === 'raised' && 'border-line bg-surface-2',
        variant === 'outline' && 'border-line border-dashed bg-transparent',
        interactive &&
          'transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop',
        accent && 'edge-highlight',
        PADDING[padding],
        className,
      )}
      {...props}
    />
  )
}

export interface CardHeaderProps extends Omit<ComponentProps<'div'>, 'title'> {
  /** Right-aligned slot for buttons, tabs, source tags. */
  actions?: ReactNode
}

export function CardHeader({ actions, className, children, ...props }: CardHeaderProps) {
  return (
    <div className={cn('mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2', className)} {...props}>
      <div className="min-w-0 flex-1 space-y-1">{children}</div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export interface CardTitleProps extends ComponentProps<'h3'> {
  as?: 'h2' | 'h3' | 'h4'
}

export function CardTitle({ as: Tag = 'h3', className, ...props }: CardTitleProps) {
  return <Tag className={cn('text-base font-semibold tracking-tight text-fg', className)} {...props} />
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm text-fg-subtle', className)} {...props} />
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('min-w-0', className)} {...props} />
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('mt-4 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm', className)}
      {...props}
    />
  )
}
