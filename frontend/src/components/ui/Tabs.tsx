import {
  createContext,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from './cn'

interface TabsContextValue {
  value: string
  setValue: (v: string) => void
  baseId: string
  variant: 'underline' | 'pill'
}

const TabsContext = createContext<TabsContextValue | null>(null)

function useTabs(component: string): TabsContextValue {
  const ctx = useContext(TabsContext)
  if (!ctx) throw new Error(`<${component}> must be used inside <Tabs>`)
  return ctx
}

export interface TabsProps {
  /** Controlled value. */
  value?: string
  /** Uncontrolled initial value. */
  defaultValue?: string
  onValueChange?: (value: string) => void
  /** `underline` for page sections, `pill` (segmented control) for compact toggles inside cards. */
  variant?: 'underline' | 'pill'
  className?: string
  children: ReactNode
}

/**
 * WAI-ARIA tabs (automatic activation, ←/→/Home/End keyboard support).
 *
 * <Tabs defaultValue="roc">
 *   <TabList aria-label="Curves"><Tab value="roc">ROC</Tab><Tab value="pr">PR</Tab></TabList>
 *   <TabPanel value="roc">…</TabPanel><TabPanel value="pr">…</TabPanel>
 * </Tabs>
 */
export function Tabs({ value, defaultValue = '', onValueChange, variant = 'underline', className, children }: TabsProps) {
  const [inner, setInner] = useState(defaultValue)
  const baseId = useId()
  const current = value ?? inner
  const setValue = useCallback(
    (v: string) => {
      if (value === undefined) setInner(v)
      onValueChange?.(v)
    },
    [value, onValueChange],
  )
  return (
    <TabsContext.Provider value={{ value: current, setValue, baseId, variant }}>
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  )
}

export interface TabListProps extends ComponentProps<'div'> {
  'aria-label': string
}

export function TabList({ className, children, ...props }: TabListProps) {
  const { variant } = useTabs('TabList')
  const ref = useRef<HTMLDivElement>(null)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)') ?? [])
    const idx = tabs.findIndex((t) => t === document.activeElement)
    if (idx < 0) return
    let next = -1
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    if (next >= 0) {
      e.preventDefault()
      tabs[next].focus()
      tabs[next].click()
    }
  }

  return (
    <div
      ref={ref}
      role="tablist"
      onKeyDown={onKeyDown}
      className={cn(
        'flex max-w-full items-center overflow-x-auto',
        variant === 'underline' && 'gap-1 border-b border-line',
        variant === 'pill' && 'inline-flex gap-0.5 rounded-lg bg-surface-2 p-1 ring-1 ring-line ring-inset',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export interface TabProps extends Omit<ComponentProps<'button'>, 'value'> {
  value: string
  icon?: LucideIcon
}

export function Tab({ value, icon: Icon, className, children, disabled, ...props }: TabProps) {
  const ctx = useTabs('Tab')
  const selected = ctx.value === value
  return (
    <button
      type="button"
      role="tab"
      id={`${ctx.baseId}-tab-${value}`}
      aria-selected={selected}
      aria-controls={`${ctx.baseId}-panel-${value}`}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      onClick={() => ctx.setValue(value)}
      className={cn(
        'inline-flex shrink-0 items-center gap-2 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-40',
        ctx.variant === 'underline' &&
          cn(
            '-mb-px border-b-2 px-3 py-2.5',
            selected ? 'border-primary-400 text-fg' : 'border-transparent text-fg-subtle hover:text-fg-muted',
          ),
        ctx.variant === 'pill' &&
          cn(
            'h-8 rounded-md px-3 text-xs',
            selected ? 'bg-surface-3 text-fg shadow-card ring-1 ring-line-strong ring-inset' : 'text-fg-subtle hover:text-fg-muted',
          ),
        className,
      )}
      {...props}
    >
      {Icon ? <Icon size={15} aria-hidden="true" className={selected ? 'text-primary-400' : undefined} /> : null}
      {children}
    </button>
  )
}

export interface TabPanelProps extends ComponentProps<'div'> {
  value: string
  /** Keep the panel mounted when hidden (preserves chart state). Default false. */
  keepMounted?: boolean
}

export function TabPanel({ value, keepMounted = false, className, ...props }: TabPanelProps) {
  const ctx = useTabs('TabPanel')
  const selected = ctx.value === value
  if (!selected && !keepMounted) return null
  return (
    <div
      role="tabpanel"
      id={`${ctx.baseId}-panel-${value}`}
      aria-labelledby={`${ctx.baseId}-tab-${value}`}
      hidden={!selected}
      tabIndex={0}
      className={cn('pt-4 animate-fade-in focus-visible:outline-offset-4', className)}
      {...props}
    />
  )
}
