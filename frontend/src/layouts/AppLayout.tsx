import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { GraduationCap, Menu, Moon, Palette, Sun, X } from 'lucide-react'
import { BRAND_NAME, BRAND_TAGLINE, Logo, StatusPill, cn } from '@/components/ui'
import { useTheme } from '@/hooks/useTheme'
import { NAV_ITEMS, NAV_SECTIONS, findNavItem } from './navigation'

/*
 * Application shell modelled on the ArchitectUI admin layout (DashboardPack, MIT):
 *   – fixed 60px header: logo zone (sidebar width) with a collapse toggle, then page breadcrumb + actions
 *   – fixed 280px sidebar under the header, collapsible to an 80px icon rail that expands on hover/focus,
 *     with uppercase section headings and "metismenu"-style items (icon box left, bold active item)
 *   – content area with 30px padding, ArchitectUI page-title band (see SectionHeader as="h1"), 60px footer
 * Rebuilt with Tailwind + FraudShield tokens (no Bootstrap), so light and dark themes both work.
 */

const SIDEBAR_KEY = 'fraudshield-sidebar-collapsed'

export interface AppLayoutProps {
  /** Backend reachable (from GET /api/health). `null`/`undefined` = not checked yet. */
  online?: boolean | null
  /** `health.model_loaded` */
  modelLoaded?: boolean | null
  /** `health.model_name` */
  modelName?: string | null
  /** Override the header title (defaults to the active nav item's label). */
  title?: ReactNode
  /** Extra controls on the right side of the header (e.g. a refresh button). */
  headerActions?: ReactNode
}

/* ─────────────────────────── Sidebar menu ─────────────────────────── */

function SidebarNav({ expanded = true, onNavigate }: { expanded?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="px-4 pt-1 pb-6">
      {NAV_SECTIONS.map((section) => {
        const items = NAV_ITEMS.filter((i) => i.section === section)
        return (
          <div key={section}>
            {expanded ? (
              <h5 className="my-3 text-xs font-bold tracking-wide whitespace-nowrap text-primary-400 uppercase">{section}</h5>
            ) : (
              <div className="mx-1 my-[1.1rem] h-px bg-line" role="presentation" />
            )}
            <ul className="space-y-0.5">
              {items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    onClick={onNavigate}
                    title={expanded ? undefined : label}
                    aria-label={expanded ? undefined : label}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex h-10 items-center rounded-md text-sm whitespace-nowrap transition-colors duration-300',
                        expanded ? 'pr-4 pl-[45px]' : 'justify-center',
                        isActive
                          ? 'bg-[var(--sidebar-active-bg)] font-bold text-primary-400'
                          : 'text-fg hover:bg-[var(--sidebar-active-bg)]',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          aria-hidden="true"
                          className={cn(
                            'grid size-[34px] place-items-center transition-opacity duration-300',
                            expanded && 'absolute top-1/2 left-[5px] -translate-y-1/2',
                            isActive ? 'opacity-100' : 'opacity-40 group-hover:opacity-70',
                          )}
                        >
                          <Icon size={20} strokeWidth={1.75} />
                        </span>
                        {expanded ? <span className="truncate">{label}</span> : null}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}

function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="space-y-2 border-t border-line p-4">
      <div className="flex gap-2.5 rounded-md bg-surface-2 p-3 ring-1 ring-line ring-inset">
        <GraduationCap size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-primary-400" />
        <p className="text-[11px] leading-relaxed text-fg-subtle">
          <span className="font-semibold text-fg-muted">Academic prototype.</span> Trained on the public ULB credit-card
          fraud dataset — not a certified payment-security system.
        </p>
      </div>
      {import.meta.env.DEV ? (
        <NavLink
          to="/design"
          onClick={onNavigate}
          className="flex h-8 items-center gap-2 rounded-md px-3 text-xs text-fg-subtle hover:bg-surface-2 hover:text-fg-muted"
        >
          <Palette size={14} aria-hidden="true" /> Design system (dev only)
        </NavLink>
      ) : null}
    </div>
  )
}

/* ─────────────────────────── Mobile drawer ─────────────────────────── */

function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && panelRef.current) {
        // Minimal focus trap.
        const focusables = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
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
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      previouslyFocused?.focus()
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <div className="absolute inset-0 bg-fg/45 animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        id="mobile-nav"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-surface shadow-pop animate-slide-in-left"
      >
        <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-line px-6">
          <Logo size="sm" />
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="grid size-9 place-items-center rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          <SidebarNav onNavigate={onClose} />
        </div>
        <SidebarFooter onNavigate={onClose} />
      </div>
    </div>
  )
}

/* ─────────────────────────── Header pieces ─────────────────────────── */

/** ArchitectUI-style hamburger (three bars that morph into an arrow when the sidebar is closed). */
function CollapseToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      aria-pressed={collapsed}
      title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      className="group grid size-9 shrink-0 place-items-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg"
    >
      <span aria-hidden="true" className="relative block h-3.5 w-[22px]">
        <span className="absolute top-0 left-0 h-0.5 w-[22px] rounded-full bg-current" />
        <span className={cn('absolute top-1.5 left-0 h-0.5 rounded-full bg-current transition-all duration-300', collapsed ? 'w-3.5' : 'w-[22px]')} />
        <span className="absolute top-3 left-0 h-0.5 w-[22px] rounded-full bg-current" />
      </span>
    </button>
  )
}

function ThemeToggle({ theme, onToggle }: { theme: 'light' | 'dark'; onToggle: () => void }) {
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={dark ? 'Light theme' : 'Dark theme'}
      className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-fg-muted ring-1 ring-line transition-colors ring-inset hover:bg-surface-3 hover:text-primary-400"
    >
      {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
    </button>
  )
}

/* ─────────────────────────── Layout ─────────────────────────── */

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1'
  } catch {
    return false
  }
}

export function AppLayout({ online, modelLoaded, modelName, title, headerActions }: AppLayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [peek, setPeek] = useState(false) // hover/focus on the collapsed rail temporarily expands it
  const { theme, toggleTheme } = useTheme()
  const { pathname } = useLocation()
  const active = findNavItem(pathname)
  const pageTitle = title ?? active?.label ?? BRAND_NAME
  const expanded = !collapsed || peek

  useEffect(() => {
    document.title = active ? `${active.label} · ${BRAND_NAME}` : `${BRAND_NAME} — Credit Card Fraud Detection`
  }, [active])

  // Scroll to top on route change (SPA navigation keeps scroll otherwise).
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [pathname])

  const toggleCollapsed = useCallback(() => {
    setPeek(false)
    setCollapsed((c) => {
      const next = !c
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  return (
    // overflow-x-clip: hidden (opacity-0) tooltips near the right edge must not create a sideways page
    // scroll; `clip` (unlike `hidden`) keeps sticky headers working.
    <div className="relative isolate min-h-dvh overflow-x-clip bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-primary-600 focus:px-3 focus:py-2 focus:text-sm focus:text-white"
      >
        Skip to content
      </a>

      {/* ── Header (ArchitectUI .app-header) ── */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-[60px] items-center border-b border-line bg-[var(--header-bg)] shadow-card backdrop-blur-md">
        {/* Logo zone = sidebar width on desktop */}
        <div
          className={cn(
            'hidden h-full shrink-0 items-center gap-2 px-6 transition-[width] duration-200 lg:flex',
            collapsed ? 'w-20 justify-center px-0' : 'w-[280px]',
          )}
        >
          {collapsed ? null : <Logo size="sm" />}
          <div className={cn(!collapsed && 'ml-auto')}>
            <CollapseToggle collapsed={collapsed} onToggle={toggleCollapsed} />
          </div>
        </div>

        {/* Mobile: menu button + logo */}
        <div className="flex items-center gap-2 pl-3 lg:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav"
            className="grid size-9 place-items-center rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <Logo size="sm" />
        </div>

        {/* Header content (ArchitectUI .app-header__content) */}
        <div className="flex h-full min-w-0 flex-1 items-center gap-3 px-3 sm:px-6">
          <div className="hidden min-w-0 lg:block">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">
              {BRAND_NAME}
              <span aria-hidden="true" className="opacity-50">
                /
              </span>
              <span className="text-primary-400">{active?.label ?? 'Page'}</span>
            </p>
            <p className="truncate text-sm font-semibold text-fg">{pageTitle}</p>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {headerActions}
            <StatusPill online={online} modelLoaded={modelLoaded} modelName={modelName} compact />
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
          </div>
        </div>
      </header>

      {/* ── Sidebar (ArchitectUI .app-sidebar, fixed, closable) ── */}
      <aside
        onMouseEnter={() => collapsed && setPeek(true)}
        onMouseLeave={() => setPeek(false)}
        onFocusCapture={() => collapsed && setPeek(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPeek(false)
        }}
        className={cn(
          'fixed top-[60px] bottom-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width,box-shadow] duration-300 lg:flex',
          'shadow-[7px_0_60px_rgb(0_0_0/0.05)]',
          expanded ? 'w-[280px]' : 'w-20',
          collapsed && peek && 'shadow-pop',
        )}
      >
        <div className="flex-1 overflow-x-hidden overflow-y-auto">
          <SidebarNav expanded={expanded} />
        </div>
        {expanded ? <SidebarFooter /> : null}
      </aside>

      <MobileDrawer open={drawerOpen} onClose={closeDrawer} />

      {/* ── Main (ArchitectUI .app-main__outer) ── */}
      <div
        className={cn(
          'flex min-h-dvh flex-col pt-[60px] transition-[padding] duration-200',
          collapsed ? 'lg:pl-20' : 'lg:pl-[280px]',
        )}
      >
        <main id="main" tabIndex={-1} className="w-full flex-1 px-4 py-5 focus:outline-none sm:p-[30px]">
          <div className="mx-auto max-w-[1600px]">
            <Outlet />
          </div>
        </main>

        {/* Footer (ArchitectUI .app-footer) */}
        <footer className="border-t border-line bg-surface">
          <div className="flex min-h-[60px] flex-col justify-center gap-1 px-4 py-3 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between sm:px-[30px]">
            <span>
              <span className="font-semibold text-fg-muted">{BRAND_NAME}</span> · {BRAND_TAGLINE}
            </span>
            <span className="flex items-center gap-2">
              <span className="rounded bg-success-600 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">Academic</span>
              ULB Credit Card Fraud Detection dataset
            </span>
          </div>
        </footer>
      </div>
    </div>
  )
}

export default AppLayout
