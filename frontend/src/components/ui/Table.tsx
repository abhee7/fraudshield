import type { ComponentProps, ReactNode } from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import { cn } from './cn'

export type SortDirection = 'asc' | 'desc'
type Align = 'left' | 'center' | 'right'

const ALIGN: Record<Align, string> = { left: 'text-left', center: 'text-center', right: 'text-right' }

export interface TableProps extends ComponentProps<'table'> {
  /** Accessible caption (visually hidden unless `showCaption`). Strongly recommended. */
  caption?: ReactNode
  showCaption?: boolean
  /** Classes for the scroll container (border, radius, max-height …). */
  containerClassName?: string
  /** Tighter rows for dense data. */
  density?: 'comfortable' | 'compact'
  /** Keep the header visible while the container scrolls vertically (needs a max-height). */
  stickyHeader?: boolean
}

export function Table({
  caption,
  showCaption = false,
  containerClassName,
  density = 'comfortable',
  stickyHeader = false,
  className,
  children,
  ...props
}: TableProps) {
  return (
    <div
      className={cn('relative w-full overflow-x-auto rounded-xl border border-line bg-surface', containerClassName)}
      data-density={density}
      data-sticky={stickyHeader || undefined}
    >
      <table className={cn('group/table w-full border-collapse text-sm', className)} {...props}>
        {caption ? (
          <caption className={cn(showCaption ? 'px-4 py-3 text-left text-sm text-fg-subtle caption-bottom' : 'sr-only')}>
            {caption}
          </caption>
        ) : null}
        {children}
      </table>
    </div>
  )
}

export function THead({ className, ...props }: ComponentProps<'thead'>) {
  return (
    <thead
      className={cn(
        'border-b border-line bg-surface-2/80 in-data-sticky:sticky in-data-sticky:top-0 in-data-sticky:z-10 in-data-sticky:backdrop-blur',
        className,
      )}
      {...props}
    />
  )
}

export function TBody({ className, ...props }: ComponentProps<'tbody'>) {
  return <tbody className={cn('divide-y divide-line', className)} {...props} />
}

export interface TRProps extends ComponentProps<'tr'> {
  /** Hover highlight + pointer cursor for clickable rows. Also give the row a keyboard path (a link/button in a cell). */
  interactive?: boolean
  selected?: boolean
  /** Left red rail for fraud rows. */
  flagged?: boolean
}

export function TR({ interactive, selected, flagged, className, ...props }: TRProps) {
  return (
    <tr
      aria-selected={selected || undefined}
      className={cn(
        'transition-colors duration-100',
        interactive && 'cursor-pointer hover:bg-surface-2/70',
        selected && 'bg-primary-500/10',
        flagged && 'shadow-[inset_3px_0_0_0_var(--color-danger-500)]',
        className,
      )}
      {...props}
    />
  )
}

export interface THProps extends ComponentProps<'th'> {
  align?: Align
  /** Renders a sort button with an up/down affordance. */
  sortable?: boolean
  /** Current sort direction for this column, or false/undefined when not sorted by it. */
  sortDirection?: SortDirection | false
  onSort?: () => void
}

export function TH({
  align = 'left',
  sortable = false,
  sortDirection,
  onSort,
  className,
  children,
  scope = 'col',
  ...props
}: THProps) {
  const SortIcon = sortDirection === 'asc' ? ChevronUp : sortDirection === 'desc' ? ChevronDown : ChevronsUpDown
  return (
    <th
      scope={scope}
      aria-sort={sortable ? (sortDirection === 'asc' ? 'ascending' : sortDirection === 'desc' ? 'descending' : 'none') : undefined}
      className={cn(
        'h-10 px-4 text-[11px] font-semibold tracking-wider whitespace-nowrap text-fg-subtle uppercase',
        ALIGN[align],
        className,
      )}
      {...props}
    >
      {sortable ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            'group/sort -mx-1.5 inline-flex items-center gap-1 rounded px-1.5 py-1 uppercase transition-colors hover:text-fg',
            sortDirection && 'text-primary-300',
            align === 'right' && 'flex-row-reverse',
          )}
        >
          {children}
          <SortIcon
            size={13}
            aria-hidden="true"
            className={cn('shrink-0', !sortDirection && 'opacity-40 group-hover/sort:opacity-100')}
          />
        </button>
      ) : (
        children
      )}
    </th>
  )
}

export interface TDProps extends ComponentProps<'td'> {
  align?: Align
  /** Tabular numerals + right alignment default for figures. */
  numeric?: boolean
  /** Monospace (IDs, references). */
  mono?: boolean
  muted?: boolean
}

export function TD({ align, numeric, mono, muted, className, ...props }: TDProps) {
  return (
    <td
      className={cn(
        'px-4 py-3 align-middle text-fg in-data-[density=compact]:py-2',
        ALIGN[align ?? (numeric ? 'right' : 'left')],
        numeric && 'num whitespace-nowrap',
        mono && 'font-mono text-[13px]',
        muted && 'text-fg-muted',
        className,
      )}
      {...props}
    />
  )
}
