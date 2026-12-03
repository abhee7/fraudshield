import { useState } from 'react'
import { Database, Palette, Play, Search, ShieldAlert, Upload } from 'lucide-react'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Field,
  InfoTip,
  Input,
  Pagination,
  PredictionBadge,
  ProbabilityMeter,
  ProgressBar,
  RISK_LEVELS,
  RiskBadge,
  SectionHeader,
  Select,
  Skeleton,
  SourceTag,
  StatCard,
  StatusPill,
  Tab,
  TabList,
  TabPanel,
  Table,
  Tabs,
  TBody,
  TD,
  TH,
  THead,
  TR,
  classColors,
  riskColors,
  seriesColors,
  type SortDirection,
} from '@/components/ui'

/**
 * DEV-ONLY living style guide (route /design, registered only when import.meta.env.DEV).
 * Shows every primitive with neutral placeholder content — no business data.
 */
const SWATCHES: { group: string; items: [string, string][] }[] = [
  {
    group: 'Surfaces',
    items: [
      ['canvas', '#070B18'],
      ['surface', '#0B1124'],
      ['surface-2', '#111A33'],
      ['surface-3', '#18233F'],
      ['line', '#1C2747'],
      ['line-strong', '#2A3961'],
    ],
  },
  {
    group: 'Text',
    items: [
      ['fg', '#EEF2FF'],
      ['fg-muted', '#B4BED6'],
      ['fg-subtle', '#8792B2'],
    ],
  },
  {
    group: 'Brand & status',
    items: [
      ['primary-400', '#4C8DFF'],
      ['primary-600', '#1D5EF0'],
      ['success-400', '#34D399'],
      ['warning-400', '#F7B93E'],
      ['serious-400', '#FF8B4D'],
      ['danger-400', '#FF5D6C'],
      ['orchid-500', '#B565C6'],
    ],
  },
  {
    group: 'Chart series (fixed order)',
    items: seriesColors.map((c, i) => [`chart-${i + 1}`, c.toUpperCase()] as [string, string]),
  },
  {
    group: 'Chart classes & risk fills',
    items: [
      ['legit', classColors.legit.toUpperCase()],
      ['fraud', classColors.fraud.toUpperCase()],
      ...RISK_LEVELS.map((r) => [`risk ${r.toLowerCase()}`, riskColors[r].toUpperCase()] as [string, string]),
    ],
  },
]

export default function DesignSystemPage() {
  const [p, setP] = useState(0.5)
  const [t, setT] = useState(0.5)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState<SortDirection>('desc')
  const [loading, setLoading] = useState(false)

  return (
    <div className="space-y-10 animate-fade-in">
      <SectionHeader
        as="h1"
        icon={Palette}
        eyebrow="Dev only"
        title="FraudShield design system"
        description="Living reference of tokens and UI primitives. Content here is neutral placeholder text — see docs/design-system.md."
      />

      {/* Palette */}
      <section className="space-y-4">
        <SectionHeader title="Colour tokens" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {SWATCHES.map((g) => (
            <Card key={g.group} padding="sm">
              <p className="mb-3 text-xs font-medium text-fg-subtle">{g.group}</p>
              <ul className="grid grid-cols-2 gap-2">
                {g.items.map(([name, hex]) => (
                  <li key={name} className="flex items-center gap-2">
                    <span className="size-7 shrink-0 rounded-md ring-1 ring-line-strong" style={{ background: hex }} />
                    <span className="min-w-0">
                      <span className="block truncate text-xs text-fg">{name}</span>
                      <span className="block font-mono text-[11px] text-fg-subtle">{hex}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>

      {/* Typography */}
      <section className="space-y-4">
        <SectionHeader title="Typography" />
        <Card className="space-y-3">
          <p className="text-3xl font-semibold tracking-tight">Display 30/36 semibold</p>
          <p className="text-xl font-semibold tracking-tight">Heading 20/28 semibold</p>
          <p className="text-base">Body 16/24 — Inter Variable</p>
          <p className="text-sm text-fg-muted">Secondary 14/20 — fg-muted</p>
          <p className="text-xs text-fg-subtle">Caption 12/16 — fg-subtle</p>
          <p className="num font-mono text-sm">TXN-REFERENCE · 0123456789 · JetBrains Mono, tabular, slashed zero</p>
        </Card>
      </section>

      {/* Buttons & badges */}
      <section className="space-y-4">
        <SectionHeader title="Buttons & badges" />
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button leftIcon={Play}>Primary</Button>
            <Button variant="secondary" leftIcon={Upload}>
              Secondary
            </Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger" leftIcon={ShieldAlert}>
              Danger
            </Button>
            <Button loading={loading} loadingText="Working…" onClick={() => setLoading((v) => !v)}>
              Toggle loading
            </Button>
            <Button size="sm">Small</Button>
            <Button size="lg">Large</Button>
            <Button size="icon" variant="secondary" aria-label="Search">
              <Search size={18} aria-hidden="true" />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {RISK_LEVELS.map((r) => (
              <RiskBadge key={r} level={r} />
            ))}
            <PredictionBadge prediction="FRAUD" />
            <PredictionBadge prediction="LEGITIMATE" />
            <SourceTag source="dataset" />
            <SourceTag source="live" />
            <SourceTag source="model" />
            <SourceTag source="simulated" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Neutral</Badge>
            <Badge tone="primary" dot>
              Primary
            </Badge>
            <Badge tone="success" variant="outline">
              Outline
            </Badge>
            <Badge tone="danger" variant="solid" caps>
              Solid
            </Badge>
            <StatusPill />
            <StatusPill online={false} />
            <StatusPill online modelLoaded={false} />
            <StatusPill online modelLoaded />
          </div>
        </Card>
      </section>

      {/* Stat cards (no values: placeholders only) */}
      <section className="space-y-4">
        <SectionHeader title="Stat cards" description="Values intentionally empty — the kit never ships invented figures." />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Dataset label" value={null} source="dataset" icon={Database} tone="primary" hint="Hint text" />
          <StatCard label="Live label" value={null} source="live" icon={ShieldAlert} tone="danger" info="Definition tooltip" />
          <StatCard label="Model label" value={null} source="model" tone="success" />
          <StatCard label="Loading" value={null} loading source="live" hint="x" />
        </div>
      </section>

      {/* Meter */}
      <section className="space-y-4">
        <SectionHeader title="Probability meter" description="Drag the sliders — zones follow the risk rules of architecture.md §5." />
        <Card className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            <Field label="Probability (demo control)">
              <Input type="range" min={0} max={1} step={0.01} value={p} onChange={(e) => setP(Number(e.target.value))} className="h-auto border-0 bg-transparent px-0 accent-primary-500 focus:ring-0" />
            </Field>
            <Field label="Threshold (demo control)">
              <Input type="range" min={0.05} max={0.95} step={0.01} value={t} onChange={(e) => setT(Number(e.target.value))} className="h-auto border-0 bg-transparent px-0 accent-primary-500 focus:ring-0" />
            </Field>
          </div>
          <div className="space-y-6">
            <ProbabilityMeter probability={p} threshold={t} size="lg" />
            <ProgressBar value={p} label="ProgressBar" showValue tone="primary" />
          </div>
        </Card>
      </section>

      {/* Forms */}
      <section className="space-y-4">
        <SectionHeader title="Form controls" />
        <Card className="grid gap-4 md:grid-cols-3">
          <Field label="Text input" hint="Helper text">
            <Input placeholder="Placeholder" leftIcon={Search} />
          </Field>
          <Field label="Numeric input" required error="Error message example">
            <Input numeric suffix="units" placeholder="0.00" />
          </Field>
          <Field label="Select">
            <Select
              placeholder="All options"
              options={[
                { value: 'a', label: 'Option A' },
                { value: 'b', label: 'Option B' },
              ]}
            />
          </Field>
        </Card>
      </section>

      {/* Tabs + table */}
      <section className="space-y-4">
        <SectionHeader title="Tabs, table & pagination" />
        <Card>
          <CardHeader>
            <CardTitle>Card title</CardTitle>
            <CardDescription>Card description</CardDescription>
          </CardHeader>
          <Tabs defaultValue="one">
            <TabList aria-label="Example tabs">
              <Tab value="one">Underline tab</Tab>
              <Tab value="two">Second</Tab>
            </TabList>
            <TabPanel value="one">
              <Table caption="Example table">
                <THead>
                  <TR>
                    <TH>Reference</TH>
                    <TH sortable sortDirection={sort} onSort={() => setSort((s) => (s === 'asc' ? 'desc' : 'asc'))} align="right">
                      Amount
                    </TH>
                    <TH>Prediction</TH>
                    <TH>
                      <span className="inline-flex items-center gap-1">
                        Risk <InfoTip content="Tooltip on a header" />
                      </span>
                    </TH>
                  </TR>
                </THead>
                <TBody>
                  <TR>
                    <TD colSpan={4}>
                      <EmptyState size="sm" title="No rows" description="Table primitives preview — rows come from the API." />
                    </TD>
                  </TR>
                </TBody>
              </Table>
              <Pagination className="mt-4" page={page} pages={12} onPageChange={setPage} />
            </TabPanel>
            <TabPanel value="two">
              <Tabs defaultValue="a" variant="pill">
                <TabList aria-label="Pill tabs">
                  <Tab value="a">Pill A</Tab>
                  <Tab value="b">Pill B</Tab>
                </TabList>
              </Tabs>
            </TabPanel>
          </Tabs>
        </Card>
      </section>

      {/* Feedback */}
      <section className="space-y-4">
        <SectionHeader title="Feedback" />
        <div className="grid gap-4 md:grid-cols-2">
          <Alert tone="info" title="Info">Callout body text.</Alert>
          <Alert tone="success" title="Success">Callout body text.</Alert>
          <Alert tone="warning" title="Warning">Callout body text.</Alert>
          <Alert tone="danger" title="Danger" onDismiss={() => undefined}>
            Callout body text.
          </Alert>
          <Card>
            <ErrorState message="API error detail goes here." onRetry={() => undefined} size="sm" />
          </Card>
          <Card className="space-y-3">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton shape="text" />
            <Skeleton shape="text" className="w-2/3" />
            <Skeleton className="h-24" />
          </Card>
        </div>
      </section>
    </div>
  )
}
