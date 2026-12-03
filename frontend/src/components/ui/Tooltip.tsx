import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Info } from 'lucide-react'
import { cn } from './cn'

type Side = 'top' | 'bottom' | 'left' | 'right'

const SIDE: Record<Side, string> = {
  top: 'bottom-full left-1/2 mb-2 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-2 -translate-x-1/2',
  left: 'right-full top-1/2 mr-2 -translate-y-1/2',
  right: 'left-full top-1/2 ml-2 -translate-y-1/2',
}

export interface TooltipProps {
  content: ReactNode
  /** A single focusable element (button, link, or an element with tabIndex={0}). */
  children: ReactElement<{ 'aria-describedby'?: string }>
  side?: Side
  className?: string
}

/**
 * Lightweight tooltip: shows on hover and keyboard focus, hides on Escape, wired via
 * aria-describedby. Supplementary text only — never hide essential information in it.
 */
export function Tooltip({ content, children, side = 'top', className }: TooltipProps) {
  const id = useId()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const trigger = isValidElement(children)
    ? cloneElement(children, {
        'aria-describedby': [children.props['aria-describedby'], id].filter(Boolean).join(' '),
      })
    : children

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {trigger}
      <span
        id={id}
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 w-max max-w-64 rounded-md bg-surface-3 px-2.5 py-1.5 text-xs leading-snug font-normal text-fg normal-case shadow-pop transition-opacity duration-150',
          open ? 'opacity-100' : 'invisible opacity-0',
          SIDE[side],
          className,
        )}
      >
        {content}
      </span>
    </span>
  )
}

/** Small focusable "i" icon with a tooltip — for metric definitions (recall, PR-AUC …). */
export function InfoTip({ content, label = 'More information', side }: { content: ReactNode; label?: string; side?: Side }) {
  return (
    <Tooltip content={content} side={side}>
      <button
        type="button"
        aria-label={label}
        className="inline-grid size-5 place-items-center rounded-full text-fg-subtle transition-colors hover:text-primary-300"
      >
        <Info size={14} aria-hidden="true" />
      </button>
    </Tooltip>
  )
}
