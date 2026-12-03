import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from './cn'

export interface SectionHeaderProps {
  title: ReactNode
  description?: ReactNode
  /** Small uppercase label above the title, e.g. "Live monitoring". */
  eyebrow?: ReactNode
  icon?: LucideIcon
  /** Custom icon element (e.g. the LogoMark) used instead of `icon` in the page-title tile. */
  iconElement?: ReactNode
  /** Right-aligned actions (buttons, filters, source tags). */
  actions?: ReactNode
  /** Heading level: use `h1` once per page (page header), `h2` for sections. */
  as?: 'h1' | 'h2' | 'h3'
  className?: string
}

export function SectionHeader({
  title,
  description,
  eyebrow,
  icon: Icon,
  iconElement,
  actions,
  as: Heading = 'h2',
  className,
}: SectionHeaderProps) {
  // Page header: ArchitectUI "app-page-title" band — full-bleed strip under the header with a 60px
  // icon tile, the heading, a 60%-opacity subheading and right-aligned actions. Its negative margins
  // cancel the AppLayout <main> padding (px-4 py-5 / sm:p-[30px]).
  if (Heading === 'h1') {
    return (
      <div
        className={cn(
          '-mx-4 -mt-5 mb-6 border-b border-line bg-[var(--page-title-bg)] px-4 py-5',
          'sm:-mx-[30px] sm:-mt-[30px] sm:mb-[30px] sm:p-[30px]',
          className,
        )}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 items-center gap-4 sm:gap-[30px]">
            {iconElement || Icon ? (
              <div className="grid size-[60px] shrink-0 place-items-center rounded-md bg-surface text-primary-400 shadow-card ring-1 ring-line">
                {iconElement ?? (Icon ? <Icon size={30} strokeWidth={1.5} aria-hidden="true" /> : null)}
              </div>
            ) : null}
            <div className="min-w-0">
              <h1 className="text-xl font-medium tracking-tight text-balance text-fg sm:text-[1.35rem] sm:leading-8">
                {title}
              </h1>
              {description ? (
                <p className="max-w-3xl pt-[3px] text-sm text-pretty text-fg opacity-60">{description}</p>
              ) : null}
            </div>
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2 md:ml-auto">{actions}</div> : null}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? (
          <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-primary-500/12 text-primary-300 ring-1 ring-primary-400/25">
            <Icon size={20} aria-hidden="true" />
          </div>
        ) : null}
        <div className="min-w-0 space-y-1">
          {eyebrow ? (
            <p className="font-mono text-[11px] font-medium tracking-[0.16em] text-primary-400 uppercase">{eyebrow}</p>
          ) : null}
          <Heading
            className={cn(
              'font-semibold tracking-tight text-balance text-fg',
              Heading === 'h2' && 'text-lg sm:text-xl',
              Heading === 'h3' && 'text-base',
            )}
          >
            {title}
          </Heading>
          {description ? <p className="max-w-3xl text-sm text-pretty text-fg-subtle">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
