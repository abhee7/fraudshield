import type { ComponentProps, ReactNode } from 'react'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import { cn } from './cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    'bg-primary-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-primary-500 hover:shadow-glow active:bg-primary-700',
  secondary: 'bg-surface-2 text-fg ring-1 ring-inset ring-line-strong hover:bg-surface-3 hover:ring-primary-400/40',
  outline: 'bg-transparent text-fg ring-1 ring-inset ring-line-strong hover:bg-surface-2 hover:ring-primary-400/50',
  ghost: 'bg-transparent text-fg-muted hover:bg-surface-2 hover:text-fg',
  danger:
    'bg-danger-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.15)] hover:bg-danger-500 hover:shadow-glow-danger active:bg-danger-600',
}

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-md px-3 text-xs',
  md: 'h-10 gap-2 rounded-lg px-4 text-sm',
  lg: 'h-12 gap-2.5 rounded-lg px-6 text-base',
  icon: 'size-10 rounded-lg',
  'icon-sm': 'size-8 rounded-md',
}
const ICON_PX: Record<ButtonSize, number> = { sm: 14, md: 16, lg: 18, icon: 18, 'icon-sm': 16 }

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shows a spinner, sets aria-busy and disables the button. */
  loading?: boolean
  /** Text announced/shown while loading (defaults to children). */
  loadingText?: ReactNode
  leftIcon?: LucideIcon
  rightIcon?: LucideIcon
  fullWidth?: boolean
}

/**
 * Icon-only buttons (`size="icon"`) MUST receive an `aria-label`.
 * Defaults to `type="button"` so it never submits a form by accident; pass `type="submit"` explicitly.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingText,
  leftIcon: LeftIcon,
  rightIcon: RightIcon,
  fullWidth = false,
  type = 'button',
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const px = ICON_PX[size]
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center font-medium whitespace-nowrap transition-[background-color,box-shadow,color] duration-150',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANT[variant],
        SIZE[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {loading ? (
        <LoaderCircle size={px} className="shrink-0 animate-spin" aria-hidden="true" />
      ) : LeftIcon ? (
        <LeftIcon size={px} className="shrink-0" aria-hidden="true" />
      ) : null}
      {loading && loadingText ? loadingText : children}
      {!loading && RightIcon ? <RightIcon size={px} className="shrink-0" aria-hidden="true" /> : null}
    </button>
  )
}
