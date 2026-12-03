import type { ComponentProps } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from './cn'
import { PREDICTION_META, RISK_META, TONE_CLASSES, type Prediction, type RiskLevel, type Tone } from './semantic'

type BadgeSize = 'sm' | 'md' | 'lg'

const SIZE: Record<BadgeSize, string> = {
  sm: 'h-5 gap-1 px-1.5 text-[11px]',
  md: 'h-6 gap-1.5 px-2 text-xs',
  lg: 'h-7 gap-1.5 px-2.5 text-sm',
}
const ICON_SIZE: Record<BadgeSize, number> = { sm: 12, md: 13, lg: 15 }

export interface BadgeProps extends ComponentProps<'span'> {
  tone?: Tone
  variant?: 'soft' | 'outline' | 'solid'
  size?: BadgeSize
  icon?: LucideIcon
  /** Leading status dot (instead of / in addition to an icon). */
  dot?: boolean
  /** Animated ring on the dot — use only for genuinely urgent states (fraud alert, live). */
  pulse?: boolean
  /** Monospace + uppercase label, e.g. for codes like "LIVE". */
  caps?: boolean
}

export function Badge({
  tone = 'neutral',
  variant = 'soft',
  size = 'md',
  icon: Icon,
  dot = false,
  pulse = false,
  caps = false,
  className,
  children,
  ...props
}: BadgeProps) {
  const t = TONE_CLASSES[tone]
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-md font-medium whitespace-nowrap ring-1 ring-inset',
        SIZE[size],
        t[variant],
        caps && 'font-mono tracking-wider uppercase',
        className,
      )}
      {...props}
    >
      {dot ? (
        <span className="relative inline-flex size-1.5" aria-hidden="true">
          {pulse ? (
            <span className={cn('absolute inset-0 rounded-full opacity-0 animate-pulse-ring', t.text)} />
          ) : null}
          <span className={cn('relative inline-flex size-1.5 rounded-full', t.dot)} />
        </span>
      ) : null}
      {Icon ? <Icon size={ICON_SIZE[size]} strokeWidth={2.25} aria-hidden="true" className="shrink-0" /> : null}
      {children}
    </span>
  )
}

export interface RiskBadgeProps extends Omit<BadgeProps, 'tone' | 'children'> {
  level: RiskLevel
  /** Show the icon (default true). */
  showIcon?: boolean
  /** Suffix " risk" after the label (default true). */
  withSuffix?: boolean
}

/** LOW / MEDIUM / HIGH / CRITICAL. CRITICAL pulses by default (disable with `pulse={false}`). */
export function RiskBadge({ level, showIcon = true, withSuffix = true, pulse, title, ...props }: RiskBadgeProps) {
  const meta = RISK_META[level]
  const shouldPulse = pulse ?? level === 'CRITICAL'
  return (
    <Badge
      tone={meta.tone}
      icon={showIcon ? meta.icon : undefined}
      dot={shouldPulse}
      pulse={shouldPulse}
      title={title ?? meta.description}
      {...props}
    >
      {meta.label}
      {withSuffix ? ' risk' : ''}
    </Badge>
  )
}

export interface PredictionBadgeProps extends Omit<BadgeProps, 'tone' | 'children'> {
  prediction: Prediction
  showIcon?: boolean
}

/** FRAUD (red, shield-alert) / LEGITIMATE (green, shield-check). */
export function PredictionBadge({ prediction, showIcon = true, ...props }: PredictionBadgeProps) {
  const meta = PREDICTION_META[prediction]
  return (
    <Badge tone={meta.tone} icon={showIcon ? meta.icon : undefined} {...props}>
      {meta.label}
    </Badge>
  )
}
