import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from './cn'

export interface PaginationProps {
  /** 1-based current page (matches the API's `page`). */
  page: number
  /** Total pages (API `pages`). */
  pages: number
  onPageChange: (page: number) => void
  /** Total item count (API `total`) — enables the "Showing x–y of z" summary. */
  total?: number
  pageSize?: number
  disabled?: boolean
  className?: string
  /** Max numbered buttons incl. first/last (default 7). */
  siblingWindow?: number
}

type PageToken = number | 'gap-left' | 'gap-right'

function buildPages(page: number, pages: number, max: number): PageToken[] {
  if (pages <= max) return Array.from({ length: pages }, (_, i) => i + 1)
  const inner = Math.max(1, max - 4) // slots between first/last and gaps
  let start = Math.max(2, page - Math.floor(inner / 2))
  const end = Math.min(pages - 1, start + inner - 1)
  start = Math.max(2, Math.min(start, end - inner + 1))
  const tokens: PageToken[] = [1]
  if (start > 2) tokens.push('gap-left')
  for (let p = start; p <= end; p++) tokens.push(p)
  if (end < pages - 1) tokens.push('gap-right')
  tokens.push(pages)
  return tokens
}

const BTN =
  'inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-xs font-medium num transition-colors disabled:pointer-events-none disabled:opacity-40'

export function Pagination({
  page,
  pages,
  onPageChange,
  total,
  pageSize,
  disabled = false,
  className,
  siblingWindow = 7,
}: PaginationProps) {
  const safePages = Math.max(1, pages)
  const current = Math.min(Math.max(1, page), safePages)
  const tokens = buildPages(current, safePages, Math.max(5, siblingWindow))
  const from = total !== undefined && pageSize ? (total === 0 ? 0 : (current - 1) * pageSize + 1) : undefined
  const to = total !== undefined && pageSize ? Math.min(current * pageSize, total) : undefined

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex flex-col-reverse items-center justify-between gap-3 sm:flex-row', className)}
    >
      <p className="text-xs text-fg-subtle" aria-live="polite">
        {from !== undefined && to !== undefined ? (
          <>
            Showing <span className="num text-fg-muted">{from.toLocaleString()}</span>–
            <span className="num text-fg-muted">{to.toLocaleString()}</span> of{' '}
            <span className="num text-fg-muted">{total!.toLocaleString()}</span>
          </>
        ) : (
          <>
            Page <span className="num text-fg-muted">{current}</span> of{' '}
            <span className="num text-fg-muted">{safePages}</span>
          </>
        )}
      </p>
      <ul className="flex items-center gap-1">
        <li>
          <button
            type="button"
            className={cn(BTN, 'gap-1 text-fg-muted hover:bg-surface-2 hover:text-fg')}
            onClick={() => onPageChange(current - 1)}
            disabled={disabled || current <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft size={15} aria-hidden="true" />
            <span className="hidden sm:inline">Prev</span>
          </button>
        </li>
        {tokens.map((t) =>
          typeof t === 'number' ? (
            <li key={t} className={cn(t !== current && 'hidden sm:block')}>
              <button
                type="button"
                className={cn(
                  BTN,
                  t === current
                    ? 'bg-primary-500/15 text-primary-200 ring-1 ring-primary-400/40 ring-inset'
                    : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                )}
                onClick={() => onPageChange(t)}
                disabled={disabled}
                aria-current={t === current ? 'page' : undefined}
                aria-label={`Page ${t}`}
              >
                {t}
              </button>
            </li>
          ) : (
            <li key={t} className="hidden px-1 text-xs text-fg-subtle sm:block" aria-hidden="true">
              …
            </li>
          ),
        )}
        <li>
          <button
            type="button"
            className={cn(BTN, 'gap-1 text-fg-muted hover:bg-surface-2 hover:text-fg')}
            onClick={() => onPageChange(current + 1)}
            disabled={disabled || current >= safePages}
            aria-label="Next page"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  )
}
