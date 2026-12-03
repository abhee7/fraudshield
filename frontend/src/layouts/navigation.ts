import { BrainCircuit, ChartLine, Info, LayoutDashboard, ReceiptText, ScanSearch, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  /** One-line purpose shown under the page title in the header. */
  description: string
  icon: LucideIcon
  /** Sidebar section heading this item sits under (ArchitectUI-style grouped menu). */
  section: NavSection
  /** Match the path exactly (only for "/"). */
  end?: boolean
}

export type NavSection = 'Overview' | 'Detection' | 'Insights' | 'Project'

/** Sidebar section order. */
export const NAV_SECTIONS: readonly NavSection[] = ['Overview', 'Detection', 'Insights', 'Project']

/** The six FraudShield pages. Order = sidebar order. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    description: 'Dataset overview and live detection activity at a glance.',
    icon: LayoutDashboard,
    section: 'Overview',
    end: true,
  },
  {
    to: '/detect',
    label: 'Fraud Detection',
    description: 'Score a transaction with the trained model.',
    icon: ScanSearch,
    section: 'Detection',
  },
  {
    to: '/transactions',
    label: 'Transaction History',
    description: 'Every prediction recorded by this instance.',
    icon: ReceiptText,
    section: 'Detection',
  },
  {
    to: '/analytics',
    label: 'Analytics',
    description: 'Patterns in the dataset and in live predictions.',
    icon: ChartLine,
    section: 'Insights',
  },
  {
    to: '/models',
    label: 'Model Performance',
    description: 'How the candidate models compare on the held-out test split.',
    icon: BrainCircuit,
    section: 'Insights',
  },
  {
    to: '/about',
    label: 'About',
    description: 'Project scope, dataset, methodology and limitations.',
    icon: Info,
    section: 'Project',
  },
]

export function findNavItem(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)))
}
