import type { ComponentProps, ReactNode } from 'react'
import {
  CircleAlert,
  CircleCheck,
  Inbox,
  Info,
  RefreshCw,
  ServerCrash,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Button } from './Button'
import { cn } from './cn'

/* ─────────────────────────── Skeleton ─────────────────────────── */

export interface SkeletonProps extends ComponentProps<'div'> {
  /** Shape helper; size it with className (e.g. "h-8 w-32"). */
  shape?: 'rect' | 'circle' | 'text'
}

/** Shimmering placeholder. Pair the loading region with aria-busy="true". */
export function Skeleton({ shape = 'rect', className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-shimmer bg-[linear-gradient(90deg,var(--color-surface-2)_0%,var(--color-surface-3)_50%,var(--color-surface-2)_100%)] bg-[length:200%_100%]',
        shape === 'rect' && 'rounded-md',
        shape === 'circle' && 'rounded-full',
        shape === 'text' && 'h-3.5 rounded',
        className,
      )}
      {...props}
    />
  )
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} shape="text" className={i === lines - 1 && lines > 1 ? 'w-2/3' : 'w-full'} />
      ))}
    </div>
  )
}

/* ─────────────────────────── EmptyState ─────────────────────────── */

export interface EmptyStateProps {
  icon?: LucideIcon
  title: ReactNode
  description?: ReactNode
  /** Usually a <Button>. */
  action?: ReactNode
  size?: 'sm' | 'md'
  className?: string
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, size = 'md', className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center animate-fade-in',
        size === 'md' ? 'gap-3 px-6 py-12' : 'gap-2 px-4 py-8',
        className,
      )}
    >
      <div className="relative">
        <div className="absolute inset-0 rounded-2xl bg-primary-500/15 blur-xl" aria-hidden="true" />
        <div className="relative grid size-12 place-items-center rounded-2xl bg-surface-2 text-fg-subtle ring-1 ring-line-strong">
          <Icon size={22} aria-hidden="true" />
        </div>
      </div>
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-semibold text-fg">{title}</p>
        {description ? <p className="text-sm text-fg-subtle">{description}</p> : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  )
}

/* ─────────────────────────── ErrorState ─────────────────────────── */

export interface ErrorStateProps {
  title?: ReactNode
  /** Human-readable message — show the API's `detail` when available. */
  message?: ReactNode
  onRetry?: () => void
  retryLabel?: string
  retrying?: boolean
  icon?: LucideIcon
  size?: 'sm' | 'md'
  className?: string
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  retrying = false,
  icon: Icon = ServerCrash,
  size = 'md',
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center text-center animate-fade-in',
        size === 'md' ? 'gap-3 px-6 py-12' : 'gap-2 px-4 py-8',
        className,
      )}
    >
      <div className="grid size-12 place-items-center rounded-2xl bg-danger-500/12 text-danger-400 ring-1 ring-danger-400/30">
        <Icon size={22} aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-semibold text-fg">{title}</p>
        {message ? <p className="text-sm break-words text-fg-subtle">{message}</p> : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={onRetry} loading={retrying}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}

/* ─────────────────────────── Alert / Callout ─────────────────────────── */

export type AlertTone = 'info' | 'success' | 'warning' | 'danger'

const ALERT: Record<AlertTone, { box: string; icon: LucideIcon; iconClass: string }> = {
  info: { box: 'border-primary-400/30 bg-primary-500/8', icon: Info, iconClass: 'text-primary-400' },
  success: { box: 'border-success-400/30 bg-success-500/8', icon: CircleCheck, iconClass: 'text-success-400' },
  warning: { box: 'border-warning-400/35 bg-warning-500/8', icon: TriangleAlert, iconClass: 'text-warning-400' },
  danger: { box: 'border-danger-400/40 bg-danger-500/10', icon: CircleAlert, iconClass: 'text-danger-400' },
}

export interface AlertProps extends Omit<ComponentProps<'div'>, 'title'> {
  tone?: AlertTone
  title?: ReactNode
  icon?: LucideIcon
  /** Right-aligned actions (buttons/links). */
  actions?: ReactNode
  /** Renders a close button. */
  onDismiss?: () => void
}

/**
 * Inline message. `danger`/`warning` use role="alert" (announced immediately);
 * `info`/`success` use role="status".
 */
export function Alert({ tone = 'info', title, icon, actions, onDismiss, className, children, ...props }: AlertProps) {
  const a = ALERT[tone]
  const Icon = icon ?? a.icon
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-xl border p-4 text-sm animate-slide-up', a.box, className)}
      {...props}
    >
      <Icon size={18} aria-hidden="true" className={cn('mt-0.5 shrink-0', a.iconClass)} />
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold text-fg">{title}</p> : null}
        {children ? <div className="text-fg-muted [&_a]:text-primary-300 [&_a]:underline">{children}</div> : null}
        {actions ? <div className="flex flex-wrap gap-2 pt-2">{actions}</div> : null}
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-m-1 grid size-7 shrink-0 place-items-center rounded-md text-fg-subtle hover:bg-surface-3 hover:text-fg"
        >
          <X size={15} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}

/** Alias — use whichever name reads better in context. */
export const Callout = Alert
