import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/components/ui'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  /** `drawer` slides in from the right (full screen on phones); `dialog` is a centred box. */
  variant?: 'dialog' | 'drawer'
  size?: 'sm' | 'md' | 'lg'
  footer?: ReactNode
  children: ReactNode
  /** Element to focus first (defaults to the first focusable control). */
  initialFocusRef?: RefObject<HTMLElement | null>
}

// Stack of open modals so Escape / focus trapping only affect the top-most one.
const stack: string[] = []
let lockCount = 0

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Accessible modal dialog / side drawer: focus trap, Esc to close, scroll lock, focus restore. */
export function Modal({
  open,
  onClose,
  title,
  description,
  variant = 'dialog',
  size = 'md',
  footer,
  children,
  initialFocusRef,
}: ModalProps) {
  const id = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    stack.push(id)
    const previouslyFocused = document.activeElement as HTMLElement | null
    if (lockCount++ === 0) document.body.style.overflow = 'hidden'

    const focusFirst = () => {
      const target =
        initialFocusRef?.current ?? panelRef.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panelRef.current
      target?.focus()
    }
    const raf = window.requestAnimationFrame(focusFirst)

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key === 'Tab' && panelRef.current) {
        const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null,
        )
        if (items.length === 0) {
          e.preventDefault()
          return
        }
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      const idx = stack.lastIndexOf(id)
      if (idx >= 0) stack.splice(idx, 1)
      if (--lockCount === 0) document.body.style.overflow = ''
      previouslyFocused?.focus?.()
    }
  }, [open, id, initialFocusRef])

  if (!open) return null

  const titleId = `${id}-title`
  const descId = description ? `${id}-desc` : undefined
  const drawer = variant === 'drawer'

  return createPortal(
    <div className={cn('fixed inset-0 z-[70] flex', drawer ? 'justify-end' : 'items-center justify-center p-4')}>
      <div
        className="absolute inset-0 bg-canvas/75 backdrop-blur-sm animate-fade-in"
        onClick={() => onCloseRef.current()}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className={cn(
          'relative flex max-h-full flex-col border-line bg-surface shadow-pop focus:outline-none',
          drawer
            ? 'h-full w-full border-l animate-fade-in sm:max-w-xl lg:max-w-2xl'
            : cn(
                'w-full rounded-xl border animate-slide-up',
                size === 'sm' && 'max-w-sm',
                size === 'md' && 'max-w-lg',
                size === 'lg' && 'max-w-3xl',
              ),
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-base font-semibold tracking-tight text-fg">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="text-sm text-fg-subtle">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Close"
            className="-m-1 grid size-9 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-surface-2 hover:text-fg"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-4">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}

export default Modal
