# FraudShield Design System

> Owner: **Agent 6 – UI/UX Designer**. Implementation lives in `frontend/src/index.css` (tokens)
> and `frontend/src/components/ui/**` (primitives). Pages and data-fetching belong to the Frontend agent.
> A living, dev-only style guide is served at **`/design`** when running `npm run dev`.

**Brand:** FraudShield · **Tagline:** *Catch card fraud with machine learning* (academic prototype — avoid wording that implies production-grade protection)
**Personality:** a clean fintech admin console in the style of the **ArchitectUI** dashboard template —
white header and sidebar on a light-grey page, one royal-blue accent — with the original **dark-navy**
security-console theme one click away. Colour is reserved for meaning (fraud, risk, provenance); everything
else stays neutral.

## 0. Layout & themes (ArchitectUI-based)

**Layout source.** The application shell reproduces the structure of *ArchitectUI React Theme Free* v4.9.3
by DashboardPack (MIT licence). It was **rebuilt in Tailwind** rather than imported: the template's Bootstrap 5
and SCSS would conflict with Tailwind and restyle every component. No template code or assets are bundled.

| ArchitectUI element | FraudShield implementation | Size |
|---|---|---|
| `.app-header` | `layouts/AppLayout.tsx` header: logo zone (sidebar width) with collapse toggle, breadcrumb + page name, model status pill, theme toggle | 60 px high, fixed |
| `.app-sidebar` + `vertical-nav-menu` | Fixed sidebar with uppercase section headings (Overview, Detection, Insights, Project — `navigation.ts`), items with a 34 px icon box, bold active item on `--sidebar-active-bg` | 280 px; collapses to an 80 px icon rail that expands on hover/focus (state saved in `localStorage['fraudshield-sidebar-collapsed']`) |
| `.app-page-title` | `SectionHeader as="h1"`: full-bleed band, 60 px icon tile, heading, 60 %-opacity subheading, actions right | cancels the 30 px `<main>` padding |
| `.app-main__inner` | `<main>` | 30 px padding (`px-4 py-5` on mobile) |
| `.app-footer` | footer bar | ≥ 60 px |
| mobile menu | slide-in drawer below `lg` (1024 px) | 280 px |

**Themes.** Light is the default; dark navy is the alternative. The header's sun/moon button calls
`hooks/useTheme.ts`, which sets `<html data-theme="light|dark">` and saves `localStorage['fraudshield-theme']`.
An inline script in `index.html` applies the saved theme before first paint, so the page doesn't flash.

* `@theme` in `src/index.css` holds the **light** values; `:root[data-theme='dark']` overrides the same
  variables with the **dark** values listed in §2 below. Token names and roles are identical in both themes,
  so components never branch on the theme.
* Shade roles in both themes: `*-300/400` = text colours, `*-500` = vivid fill for tints/dots/glows,
  `*-600` = solid fill behind white text (≥ 4.5:1).
* Extra theme variables: `--seq-0…5` (heatmap ramp: pale → deep in light, dim → bright in dark; indices ≥ 4
  take `text-canvas`, lower ones `text-fg`), `--sidebar-active-bg`, `--header-bg`, `--page-title-bg`,
  `--brand-gradient`, `--grid-line`, `--logo-spike`, `--logo-fill-opacity`.
* Charts: `chartTokens` and `sequentialBlue` in `chartTheme.ts` are `var(--…)` strings, so axes, grids,
  tooltips and heatmaps follow the theme with no re-render. Series colours (`seriesColors`, `classColors`,
  `riskColors`) stay fixed and keep ≥ 3:1 against both white and navy cards.

Light palette (ArchitectUI-derived):

| Token | Light | Token | Light |
|---|---|---|---|
| `canvas` | `#F1F4F6` | `primary-400/500` | `#3F6AD8` |
| `surface` | `#FFFFFF` | `primary-600` (button) | `#3762D0` |
| `surface-2` | `#F7F9FC` | `success-400` / `-500` | `#13804F` / `#3AC47D` |
| `surface-3` | `#E8EEFA` | `warning-400` / `-500` | `#946200` / `#F7B924` |
| `line` / `line-strong` | `#E2E7EF` / `#CBD3DF` | `serious-400` / `-500` | `#B0480C` / `#F06A24` |
| `fg` / `fg-muted` / `fg-subtle` | `#2B3340` / `#4A5361` / `#67707D` | `danger-400` / `-500` | `#C4183F` / `#D92550` |

---

## 1. Stack & setup

| Item | Choice |
|---|---|
| Build | Vite 8, React 19, TypeScript 7 (`tsc -b` in `npm run build`) |
| Styling | **Tailwind CSS v4** via `@tailwindcss/vite` — CSS-first config, **no `tailwind.config.js`**. Tokens are declared in `@theme { … }` in `src/index.css` |
| Class helper | `cn()` = `clsx` + `tailwind-merge` (configured for the custom utilities) — `import { cn } from '@/components/ui'` |
| Icons | `lucide-react` v1 (note renamed icons: `TriangleAlert`, `CircleAlert`, `CircleCheck`, `LoaderCircle`, `ChartColumn`, `ChartLine`) |
| Charts | `recharts` v3 + `chartTheme.ts` |
| Fonts | Self-hosted: `@fontsource-variable/inter` (UI), `@fontsource/jetbrains-mono` 400/500/600 (numbers, IDs). Imported in `main.tsx`; no CDN |
| Alias | `@/` → `src/` (tsconfig `paths` + Vite `resolve.alias`) |
| API proxy | Dev & preview: `/api` → `http://localhost:8000` |
| Lint | `npm run lint` (oxlint) |

Two themes: **light (default)** and **dark navy**. See §0. The hex values in §2 below are the **dark** theme;
the light values are in the §0 table. Re-check contrast in both themes when changing a token.

---

## 2. Colour tokens

Every token is a Tailwind colour: `bg-<token>`, `text-<token>`, `border-<token>`, `ring-<token>`, `from-<token>`…
Opacity modifiers work on all of them (`bg-danger-500/15`).

### 2.1 Surfaces & lines (back → front)

| Token | Hex | Use |
|---|---|---|
| `canvas` | `#070B18` | Page background (body). |
| `surface` | `#0B1124` | Cards, sidebar, tables. |
| `surface-2` | `#111A33` | Raised: inputs, table header, hovered rows, nested cards (`Card variant="raised"`). |
| `surface-3` | `#18233F` | Highest: active nav item, selected pill tab, tooltips, skeleton highlight. |
| `line` | `#1C2747` | Default 1px border & dividers (`border-line`, `divide-line`). |
| `line-strong` | `#2A3961` | Input borders, emphasised outlines, hover borders. |

### 2.2 Text

| Token | Hex | Contrast (canvas / surface-3) | Use |
|---|---|---|---|
| `fg` | `#EEF2FF` | 17.6 / 13.9 | Primary text, values. |
| `fg-muted` | `#B4BED6` | 10.5 / 8.4 | Secondary text, labels. |
| `fg-subtle` | `#8792B2` | 6.3 / 5.0 | Captions, axis ticks, placeholders. **Lowest allowed text colour.** |

Never use `text-slate-*`, `text-gray-*` etc. — the Tailwind default palette is still present but is not part of the system.

### 2.3 Brand — electric blue

| Token | Hex | Use |
|---|---|---|
| `primary-200` | `#BCD4FF` | Text on soft-blue fills. |
| `primary-300` | `#8AB6FF` | Links, active sort header. |
| `primary-400` | `#4C8DFF` | Icons, active nav rail, **focus ring**, eyebrow text (5.9:1 on surface). |
| `primary-500` | `#2F74FF` | Glows, hover of primary button, progress fill. |
| `primary-600` | `#1D5EF0` | Primary button fill (white text 5.4:1). |
| `primary-700` | `#1747C2` | Pressed. |
| `primary-900` | `#0E2556` | Deep tint. |

Secondary accent **orchid** (`orchid-300 #DCB3E6`, `orchid-500 #B565C6`) is used only for the "Model" provenance tag and backdrop glow — not a status.

### 2.4 Status (always icon + label, never colour alone)

| Scale | 300 (text on soft fill) | 400 (text/icon on navy) | 500 (fills, bars) | 600 (solid fill w/ white text) | Meaning |
|---|---|---|---|---|---|
| `success` | `#86EFCB` | `#34D399` | `#10B981` | `#0A8F65` | LEGITIMATE, LOW risk, healthy |
| `warning` | `#FCD68A` | `#F7B93E` | `#E59E0B` | `#B87908` | MEDIUM risk, model not loaded, simulated |
| `serious` | `#FFB98F` | `#FF8B4D` | `#F06A24` | `#C2501A` | HIGH risk |
| `danger` | `#FFA3AB` | `#FF5D6C` | `#E5484D` | `#C42B3C` | FRAUD, CRITICAL risk, errors, backend offline |

Aliases: `fraud #E5484D`, `legit #19A08A`, `risk-low #34D399`, `risk-medium #F7B93E`, `risk-high #FF8B4D`, `risk-critical #FF5D6C`.

Soft badge recipe (`bg-<tone>-500/15 text-<tone>-300 ring-<tone>-400/30`) measures ≥ 7.8:1.

### 2.5 Data-viz palette (charts only)

Validated for the dark surfaces `#0B1124` and `#111A33` (OKLCH lightness band 0.48–0.67, chroma ≥ 0.10,
adjacent-pair ΔE ≥ 9.7 under protan/deutan simulation, normal-vision ΔE ≥ 16, ≥ 3:1 against the surface).

| Slot | Token | Hex | Name |
|---|---|---|---|
| 1 | `chart-1` | `#3B8BEB` | azure |
| 2 | `chart-2` | `#C8742A` | copper |
| 3 | `chart-3` | `#B565C6` | orchid |
| 4 | `chart-4` | `#1FA38A` | teal |
| 5 | `chart-5` | `#B08F1C` | ochre |

* **Fixed order, never cycled.** Max 5 series per chart; beyond that use small multiples.
* **Model comparison (4 models):** build the map once with `buildModelColorMap(models.map(m => m.key))`
  in the order the API returns `metrics.models`, then colour by `model.key` everywhere (charts, legend swatches,
  table swatches). Colour follows the model — never its rank or the current sort.
* **Fraud vs legitimate in charts:** `classColors.legit #19A08A` (teal-green) and `classColors.fraud #E5484D`.
  The UI green `#34D399` is *not* used in charts because the red/green pair fails colour-blind separation;
  teal vs red passes (ΔE 9.5 deutan).
* **Risk-level fills:** `riskColors` = LOW `#19A08A`, MEDIUM `#B98A12`, HIGH `#DC6A2C`, CRITICAL `#E5484D` —
  always with category labels on the axis (the colours are not separable on their own).
* **Magnitude / heatmap:** `sequentialBlue` (6 steps, dim → bright).

---

## 3. Typography

| Role | Classes | Size / line-height |
|---|---|---|
| Page title (h1, via `SectionHeader as="h1"`) | `text-2xl sm:text-[1.75rem] font-semibold tracking-tight` | 24→28 / 36 |
| Section title (h2) | `text-lg sm:text-xl font-semibold tracking-tight` | 18→20 / 28 |
| Card title (h3) | `text-base font-semibold tracking-tight` | 16 / 24 |
| Stat value | `num text-3xl font-semibold tracking-tight` | 30 / 36 |
| Body | `text-sm` (default UI) / `text-base` (long-form About text) | 14 / 20, 16 / 24 |
| Label | `text-sm font-medium text-fg-muted` | 14 / 20 |
| Caption, hint, axis | `text-xs text-fg-subtle` | 12 / 16 |
| Eyebrow / table header | `font-mono text-[11px] uppercase tracking-[0.16em]` (eyebrow) · `text-[11px] uppercase tracking-wider` (TH) | 11 |

**Fonts:** `font-sans` = Inter Variable (default on body). `font-mono` = JetBrains Mono — use for
transaction references, IDs, feature values, probability readouts, code.

**Numbers:** add the custom utility **`num`** to every figure (tabular numerals + slashed zero) so columns
align and digits don't jitter while updating. `TD numeric`, `StatCard`, `ProbabilityMeter`, `Pagination`
already apply it.

Formatting helpers (exported from `@/components/ui`): `formatPercent(0.973) → "97.3%"`, `formatScore(0.9734) → "0.973"`,
`formatInteger`, `formatCompact (12.3K)`, `formatAmount(1234.5) → "1,234.50"` (plain number, **no currency
symbol**: the dataset does not state the currency; same output as `lib/format.formatMoney`).

---

## 4. Spacing, radius, elevation, layout

* **Spacing scale:** Tailwind default (4px base). Page gutter `px-4 sm:px-6 lg:px-8`; vertical rhythm between
  page sections `space-y-6` (dense) / `space-y-8`; grid gaps `gap-4` (cards) / `gap-6` (sections).
  Card padding `p-5` (default), `p-4` (`padding="sm"`), `p-0` for edge-to-edge tables.
* **Radius:** `rounded-xl` (12px) cards/tables/alerts · `rounded-lg` (8px) buttons, inputs · `rounded-md` (6px) badges, small buttons · `rounded-full` pills, dots.
* **Borders:** always 1px `border-line`; hover/emphasis `border-line-strong`. Avoid heavy shadows.
* **Shadows:** `shadow-card` (default card), `shadow-pop` (tooltips, drawer, hovered interactive card),
  `shadow-glow` (primary hover), `shadow-glow-danger` (danger hover). Use glow sparingly.
* **Decorative utilities:** `bg-grid` (44px 1px grid, used in the app backdrop), `edge-highlight` (blue hairline on a card's top edge — `Card accent`; max one per view), `text-gradient-brand` (wordmark only).
* **Max content width:** `max-w-[1440px]` (set by AppLayout).

### Responsive breakpoints (Tailwind defaults)

| Prefix | Min width | Layout behaviour |
|---|---|---|
| — | 0 | Single column; top bar with menu button → slide-in drawer; status pill shows dot only. |
| `sm` | 640px | 2-column stat grids; pagination shows numbered pages. |
| `md` | 768px | 2-column chart grids, forms in 2–3 columns. |
| `lg` | 1024px | **Fixed 256px sidebar** appears (`lg:pl-64` content); header shows breadcrumb + page title. |
| `xl` | 1280px | 4-column stat rows, 3-column chart grids. |
| `2xl` | 1536px | Content capped at 1440px. |

Recommended grids: stat row `grid gap-4 sm:grid-cols-2 xl:grid-cols-4`; charts `grid gap-4 lg:grid-cols-2`;
detect page `grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]` (form + sticky result panel).

---

## 5. Motion

| Utility | Duration | Use |
|---|---|---|
| `animate-fade-in` | 280ms | Page/route content, tab panels, empty states. |
| `animate-slide-up` | 360ms | Cards appearing (StatCard does it), alerts, a fresh prediction result. |
| `animate-slide-in-left` | 260ms | Mobile drawer. |
| `animate-pulse-ring` | 1.8s ∞ | Ring around a status dot: CRITICAL badge, "Live" tag, backend status. Urgent states only. |
| `animate-pulse-dot` | 1.8s ∞ | "Checking…" status. |
| `animate-shimmer` | 1.6s ∞ | Skeletons. |
| `animate-spin` | — | Button loading spinner. |

Stagger cards with inline `style={{ animationDelay: '60ms' }}` (≤ 4 steps of 60ms).
**`prefers-reduced-motion: reduce` disables every animation and transition globally** (in `index.css`) —
no extra work needed, but never encode information *only* in motion.

---

## 6. Component catalogue

Import everything from **`@/components/ui`**. All components accept `className` (merged with `cn`, so
overrides win). Shared types: `Tone = 'neutral'|'primary'|'success'|'warning'|'serious'|'danger'`,
`RiskLevel = 'LOW'|'MEDIUM'|'HIGH'|'CRITICAL'`, `Prediction = 'FRAUD'|'LEGITIMATE'`,
`DataSource = 'dataset'|'live'|'model'|'simulated'`.

### Brand & shell
* **`Logo`** `{ size?: 'sm'|'md'|'lg'; withTagline?: boolean; markOnly?: boolean }` · **`LogoMark`** `{ size?: number; title?: string }` · constants `BRAND_NAME`, `BRAND_TAGLINE`.
* **`StatusPill`** `{ online?: boolean|null; modelLoaded?: boolean|null; modelName?: string|null; compact?: boolean }` — states: unknown (`null`) → "Checking backend…", offline, "Model not loaded", "<model> ready".
* **`AppLayout`** (`src/layouts/AppLayout.tsx`) `{ online?, modelLoaded?, modelName?, title?: ReactNode, headerActions?: ReactNode }` — sidebar + header + `<Outlet/>`, skip link, mobile drawer (Esc, focus trap, scroll lock), sets `document.title`. Nav config in `src/layouts/navigation.ts` (`NAV_ITEMS`, `findNavItem`).

### Layout & content
* **`Card`** `{ padding?: 'none'|'sm'|'md'|'lg'; variant?: 'default'|'raised'|'outline'; interactive?: boolean; accent?: boolean; as?: 'div'|'section'|'article'|'aside' }` + div props.
  Slots: **`CardHeader`** `{ actions?: ReactNode }`, **`CardTitle`** `{ as?: 'h2'|'h3'|'h4' }`, **`CardDescription`**, **`CardContent`**, **`CardFooter`**.
* **`SectionHeader`** `{ title; description?; eyebrow?; icon?: LucideIcon; actions?; as?: 'h1'|'h2'|'h3' }` — use `as="h1"` exactly once per page.
* **`StatCard`** `{ label; value: ReactNode|null|undefined; unit?; hint?; delta?: { value: ReactNode; direction?: 'up'|'down'|'flat'; tone?: 'positive'|'negative'|'neutral' }; icon?: LucideIcon; tone?: Tone; source?: DataSource; info?: ReactNode; loading?: boolean }`. `null` value renders "—" (+ sr-only "Not available"). Pass pre-formatted values.
* **`SourceTag`** `{ source: DataSource; compact?: boolean }` — DATASET (neutral, database icon), LIVE (blue, pulsing dot), MODEL (orchid, cpu icon), SIMULATED (amber, flask icon).

```tsx
<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
  <StatCard label="Transactions in dataset" value={formatInteger(stats.dataset.rows)} source="dataset" icon={Database} />
  <StatCard label="Fraud detected" value={formatInteger(stats.live.fraud_detected)} source="live" tone="danger" icon={ShieldAlert}
            hint={`${formatPercent(stats.live.fraud_pct / 100)} of analysed`} />
  <StatCard label="Recall" value={stats.model ? formatScore(stats.model.recall) : null} source="model" tone="success"
            info="Share of actual frauds the model catches on the held-out test split." />
</div>
```

### Status badges
* **`Badge`** `{ tone?: Tone; variant?: 'soft'|'outline'|'solid'; size?: 'sm'|'md'|'lg'; icon?: LucideIcon; dot?: boolean; pulse?: boolean; caps?: boolean }`.
* **`RiskBadge`** `{ level: RiskLevel; showIcon?=true; withSuffix?=true; pulse?; size?; variant? }` — "Low risk" (green, shield-check), "Medium risk" (amber, circle-alert), "High risk" (orange, triangle-alert), "Critical risk" (red, shield-x, **pulses by default**). Title attribute carries the rule.
* **`PredictionBadge`** `{ prediction: Prediction; showIcon?; size?; variant? }` — Fraud (red, shield-alert) / Legitimate (green, shield-check).
* Metadata maps for custom UIs: `RISK_META`, `PREDICTION_META`, `SOURCE_META`, `TONE_CLASSES`, `RISK_LEVELS`. `getRiskLevel(p, t)` mirrors architecture §5 for previews only — **display the API's `risk_level` for real results.**

### Actions & forms
* **`Button`** `{ variant?: 'primary'|'secondary'|'outline'|'ghost'|'danger'; size?: 'sm'|'md'|'lg'|'icon'|'icon-sm'; loading?; loadingText?; leftIcon?: LucideIcon; rightIcon?: LucideIcon; fullWidth? }` + button props. Defaults to `type="button"`; icon-only buttons need `aria-label`. One primary button per view region.
* **`Input`** `{ invalid?; leftIcon?: LucideIcon; suffix?: string; inputSize?: 'sm'|'md'; numeric?: boolean }` + input props. Use `numeric` for amounts and V1–V28.
* **`Textarea`** `{ invalid? }` + textarea props.
* **`Select`** `{ invalid?; options?: { value; label; disabled? }[]; placeholder?: string; selectSize?: 'sm'|'md' }` + select props (native select).
* **`Label`** `{ required? }`. **`Field`** `{ label; id?; hint?; error?; required?; inline?; children: one Input/Select/Textarea }` — auto-wires `id`/`htmlFor`, `aria-describedby`, `aria-required` and `invalid`. Children must be kit controls (raw `<input>` would receive an unknown `invalid` prop).

```tsx
<Field label="Amount" hint="Transaction amount (currency not stated in the dataset)" error={errors.Amount} required>
  <Input numeric inputMode="decimal" value={amount} onChange={…} />
</Field>
```

### Data display
* **`Table`** `{ caption?; showCaption?; containerClassName?; density?: 'comfortable'|'compact'; stickyHeader? }`, **`THead`**, **`TBody`**, **`TR`** `{ interactive?; selected?; flagged? }` (flagged = red left rail for fraud rows), **`TH`** `{ align?; sortable?; sortDirection?: 'asc'|'desc'|false; onSort? }` (renders a button + `aria-sort`), **`TD`** `{ align?; numeric?; mono?; muted? }`. Wraps in a horizontally scrollable bordered container — no page overflow on mobile.
* **`Pagination`** `{ page (1-based); pages; onPageChange; total?; pageSize?; disabled?; siblingWindow? }` — maps 1:1 to the API's `{page, pages, total, page_size}`.
* **`Tabs`** `{ value?; defaultValue?; onValueChange?; variant?: 'underline'|'pill' }` + **`TabList`** `{ 'aria-label' (required) }`, **`Tab`** `{ value; icon? }`, **`TabPanel`** `{ value; keepMounted? }`. Arrow/Home/End keys supported. Use `pill` for compact toggles in a card header (e.g. ROC ↔ PR curve).
* **`ProgressBar`** `{ value; max?=1; tone?; label?; showValue?; valueText?; size?: 'xs'|'sm'|'md' }`.
* **`ProbabilityMeter`** `{ probability (0..1); threshold?; riskLevel?; label?; size?: 'sm'|'md'|'lg'; showScale?; showValue? }` — track tinted by the four risk zones (they move with t), fill coloured by risk level, white marker + "t = 0.42" chip at the threshold, `role="meter"` with full `aria-valuetext`.

```tsx
<ProbabilityMeter probability={result.fraud_probability} threshold={result.threshold} riskLevel={result.risk_level} size="lg" />
```

### Feedback
* **`Skeleton`** `{ shape?: 'rect'|'circle'|'text' }` (size via className) · **`SkeletonText`** `{ lines? }`. Mark the loading region `aria-busy`.
* **`EmptyState`** `{ icon?; title; description?; action?; size?: 'sm'|'md' }`.
* **`ErrorState`** `{ title?; message?; onRetry?; retryLabel?; retrying?; icon?; size? }` — show the API `detail` as `message`.
* **`Alert`** / **`Callout`** `{ tone?: 'info'|'success'|'warning'|'danger'; title?; icon?; actions?; onDismiss? }` — danger/warning use `role="alert"`. Use `warning` for "model not trained — run `python -m ml.train`" (503s), `info` for academic disclaimers.
* **`Tooltip`** `{ content; children: single focusable element; side?: 'top'|'bottom'|'left'|'right' }` (hover + focus, Esc closes, `aria-describedby`). **`InfoTip`** `{ content; label?; side? }` — (i) button for metric definitions.

### Charts
* **`ChartCard`** `{ title; description?; source?: DataSource; info?; actions?; height?=280; loading?; error?; onRetry?; empty?; emptyTitle?; emptyDescription?; footer?; summary?: string; children }` — handles loading/error/empty states and provenance; child should be a `ResponsiveContainer width="100%" height="100%"`.
* **`ChartTooltip`** `{ valueFormatter?; labelFormatter?; footer? }` (+ Recharts-injected `active/payload/label`).
* **`chartTheme.ts`** exports: `seriesColors`, `buildModelColorMap`, `classColors`, `riskColors`, `sequentialBlue`, `chartTokens`, `axisProps`, `valueAxisProps`, `gridProps`, `tooltipProps`, `lineTooltipCursor`, `legendProps`, `barProps`, `lineProps`, `areaProps`, `thresholdLineProps`, `chartMargin`, formatters.

---

## 7. Chart guidelines

```tsx
<ChartCard title="Fraud rate by hour of day" source="dataset" height={260}
           summary="Bar chart of fraud rate for each hour 0–23 from the ULB dataset.">
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={eda.hourly} margin={chartMargin}>
      <CartesianGrid {...gridProps} />
      <XAxis dataKey="hour" {...axisProps} />
      <YAxis {...valueAxisProps} tickFormatter={(v) => formatPercent(v, 0)} />
      <Tooltip {...tooltipProps} content={<ChartTooltip valueFormatter={(v) => formatPercent(v, 2)} labelFormatter={(h) => `${h}:00`} />} />
      <Bar dataKey="fraud_rate" name="Fraud rate" fill={classColors.fraud} {...barProps} />
    </BarChart>
  </ResponsiveContainer>
</ChartCard>
```

1. **Pick the form first.** Comparison across models → grouped bars (metrics on x, one bar per model) or a
   horizontal bar per metric; curves (ROC/PR) → lines with a dashed diagonal/baseline; class imbalance →
   a single big number + 100% stacked bar (a pie of 99.83% vs 0.17% hides the minority class);
   time → line/area; distributions → histogram bars; confusion matrix → 2×2 grid of Cards using
   `sequentialBlue` intensity with the count printed in each cell.
2. **Colour by job:** identity → `seriesColors` / `buildModelColorMap`; fraud vs legit → `classColors`;
   risk → `riskColors`; magnitude → `sequentialBlue`. Status colours are never reused as "series 4".
3. **One y-axis.** Never dual axes. Fraud counts (hundreds) and legit counts (hundreds of thousands) do not
   share a linear axis — use separate charts, a log scale with a visible "log scale" note, or rates.
4. **Marks:** bars `barProps` (4px rounded data end, ≤ 36px wide); lines 2px, no dots until hover; area fills use a
   vertical gradient from the series colour at 35% to 0%:
   `<defs><linearGradient id="gFraud" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={classColors.fraud} stopOpacity={0.35}/><stop offset="100%" stopColor={classColors.fraud} stopOpacity={0}/></linearGradient></defs>` → `fill="url(#gFraud)"`.
5. **Legend** for ≥ 2 series (`legendProps`), and direct labels when ≤ 4 series where space allows. Text in charts uses text tokens, never the series colour.
6. **Threshold:** show the decision threshold with `<ReferenceLine {...thresholdLineProps} x|y={t} label=… />`.
7. **Hover:** every chart gets `Tooltip {...tooltipProps}` with `ChartTooltip`; for line charts set `cursor={lineTooltipCursor}`.
8. **Provenance:** every ChartCard sets `source`. Dataset and live charts must never be mixed in one plot.
9. **Accessibility:** give each ChartCard a `summary`; on the Models page also offer the numbers in a `Table`
   (e.g. a "Table" pill tab next to the chart).
10. **Empty/loading/error:** use the ChartCard props — never render an empty axis frame.

---

## 8. Content & data-honesty rules

* **Every statistic shows its provenance** (`SourceTag` via `StatCard.source` / `ChartCard.source`):
  *Dataset* = offline EDA of the ULB CSV (`eda.json`), *Live* = predictions stored in SQLite, *Model* =
  held-out test metrics, *Simulated* = replayed held-out rows.
* No invented numbers, sample KPIs or lorem stats anywhere — when data is missing show `—`, an `EmptyState`,
  or an `Alert` explaining how to produce it (e.g. train the model).
* Never claim production-grade security; keep the "Academic prototype" disclaimer (sidebar footer + About).
* Probabilities: show as percentages with 1 decimal (`97.3%`); metric scores as 3-decimal fractions (`0.973`)
  or percentages — pick one per page and stay consistent. Accuracy must never be presented alone
  (dataset is 99.83% legitimate) — pair it with precision/recall/PR-AUC.
* Copy tone: concise, neutral, factual. Labels in Sentence case; status words (FRAUD/LEGITIMATE) as badges.

---

## 9. Accessibility checklist

* Text contrast ≥ 4.5:1 for every text token on every surface (lowest: `fg-subtle` on `surface-3` = 5.0:1);
  white on `primary-600` 5.4:1, on `danger-600` 5.6:1.
* Global `:focus-visible` ring: 2px `primary-400`, 2px offset — don't remove outlines; for custom widgets keep them focusable.
* Risk, prediction and backend status always combine **icon + text + colour**.
* Skip link ("Skip to content") → `#main`; landmarks: `aside > nav[aria-label=Main]`, `header`, `main`, `footer`.
* Mobile drawer: `role="dialog"` + `aria-modal`, Esc closes, focus trapped and restored, body scroll locked.
* Tabs follow the WAI-ARIA pattern; sortable headers expose `aria-sort`; pagination uses `aria-current="page"`.
* Forms: use `Field` (label association, `aria-describedby`, errors with `role="alert"`).
* Charts: `ChartCard summary` + table alternative for key numbers.
* Reduced motion honoured globally. Touch targets ≥ 32px (buttons `sm` = 32px, default 40px).

---

## 10. File map

```
frontend/src/
├── index.css                 # Tailwind v4 @theme tokens, utilities (num, bg-grid, edge-highlight, text-gradient-brand), base, reduced motion
├── main.tsx                  # font imports + root
├── App.tsx                   # routes (stub pages); /design dev-only
├── layouts/
│   ├── AppLayout.tsx         # shell (sidebar/drawer/header/Outlet)
│   └── navigation.ts         # NAV_ITEMS, findNavItem
├── pages/                    # stubs — owned by the Frontend agent
└── components/ui/            # design-system primitives (UI/UX agent)
    ├── index.ts  cn.ts  semantic.ts  chartTheme.ts
    ├── Logo.tsx  StatusPill.tsx  SourceTag.tsx  SectionHeader.tsx
    ├── Card.tsx  StatCard.tsx  ChartCard.tsx  ChartTooltip.tsx
    ├── Badge.tsx (Badge, RiskBadge, PredictionBadge)
    ├── Button.tsx  Input.tsx (Input, Textarea, Select)  Field.tsx (Label, Field)
    ├── Table.tsx  Pagination.tsx  Tabs.tsx
    ├── ProgressBar.tsx (ProgressBar, ProbabilityMeter)
    ├── Feedback.tsx (Skeleton, SkeletonText, EmptyState, ErrorState, Alert/Callout)
    └── Tooltip.tsx (Tooltip, InfoTip)
```
