import { useId } from 'react'
import { cn } from './cn'

export const BRAND_NAME = 'FraudShield'
export const BRAND_TAGLINE = 'Detect Fraud. Protect Every Transaction.'

export interface LogoMarkProps {
  size?: number
  className?: string
  /** Accessible name; omit when the mark sits next to the visible wordmark. */
  title?: string
}

/** Shield with a "signal spike" — the FraudShield mark. Pure inline SVG, no external assets. */
export function LogoMark({ size = 32, className, title }: LogoMarkProps) {
  const gid = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={cn('shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id={`${gid}-stroke`} x1="6" y1="3" x2="26" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#bcd4ff" />
          <stop offset="0.55" stopColor="#4c8dff" />
          <stop offset="1" stopColor="#1d5ef0" />
        </linearGradient>
        <radialGradient id={`${gid}-fill`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(16 12) rotate(90) scale(16)">
          <stop stopColor="#3f6ad8" stopOpacity="var(--logo-fill-opacity)" />
          <stop offset="1" stopColor="#2f5bd0" stopOpacity="var(--logo-fill-opacity)" />
        </radialGradient>
      </defs>
      {/* Light theme: solid royal-blue shield with a white spike; dark theme: translucent shield, glowing outline. */}
      <path
        d="M16 3.5 5.5 7.4v7.9c0 6.1 4.3 11.4 10.5 13.2 6.2-1.8 10.5-7.1 10.5-13.2V7.4L16 3.5Z"
        fill={`url(#${gid}-fill)`}
        stroke={`url(#${gid}-stroke)`}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M9.8 16.6h3.1l1.7-3.9 2.6 7.4 1.7-3.5h3.3"
        stroke="var(--logo-spike)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export interface LogoProps {
  size?: 'sm' | 'md' | 'lg'
  /** Show the tagline under the wordmark. */
  withTagline?: boolean
  /** Hide the wordmark (mark only, gets an accessible name). */
  markOnly?: boolean
  className?: string
}

const MARK_PX = { sm: 26, md: 32, lg: 44 } as const
const WORD = { sm: 'text-base', md: 'text-lg', lg: 'text-2xl' } as const

export function Logo({ size = 'md', withTagline = false, markOnly = false, className }: LogoProps) {
  if (markOnly) return <LogoMark size={MARK_PX[size]} title={BRAND_NAME} className={className} />
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="relative">
        <span className="absolute inset-1 rounded-full bg-primary-500/40 blur-md" aria-hidden="true" />
        <LogoMark size={MARK_PX[size]} className="relative" />
      </span>
      <span className="flex min-w-0 flex-col leading-none">
        <span className={cn('font-semibold tracking-tight text-fg', WORD[size])}>
          Fraud<span className="text-gradient-brand">Shield</span>
        </span>
        {withTagline ? (
          <span className="mt-1 truncate text-[11px] font-medium text-fg-subtle">{BRAND_TAGLINE}</span>
        ) : null}
      </span>
    </span>
  )
}
