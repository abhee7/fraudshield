import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FilterX, ReceiptText, RefreshCw, Search, SearchX } from 'lucide-react'
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Pagination,
  PredictionBadge,
  RISK_LEVELS,
  RISK_META,
  RiskBadge,
  SectionHeader,
  Select,
  SourceTag,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  formatInteger,
} from '@/components/ui'
import { ProbabilityCell, ReviewStatusBadge, TransactionSourceBadge } from '@/components/TransactionBadges'
import { useAsync, useDebouncedValue } from '@/hooks/useAsync'
import { formatDateTime, formatMoney } from '@/lib/format'
import { REVIEW_META, REVIEW_STATUSES, TRANSACTION_SOURCES, TRANSACTION_SOURCE_META } from '@/lib/labels'
import { api } from '@/services/api'
import type { Prediction, ReviewStatus, RiskLevel, SortBy, SortOrder, TransactionQuery, TransactionSource } from '@/types/api'
import TransactionDetailDrawer from './transactions/TransactionDetailDrawer'

const PAGE_SIZES = [10, 25, 50, 100]
const SORTS: readonly SortBy[] = ['created_at', 'transaction_amount', 'fraud_probability', 'id']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined
}

/** Parse the URL query string into a validated API query. */
function parseQuery(p: URLSearchParams): Required<Pick<TransactionQuery, 'page' | 'page_size' | 'sort_by' | 'sort_order'>> &
  TransactionQuery {
  const page = Math.max(1, Math.floor(Number(p.get('page')) || 1))
  const size = Number(p.get('page_size'))
  return {
    page,
    page_size: PAGE_SIZES.includes(size) ? size : 10,
    search: p.get('search')?.slice(0, 64) || undefined,
    prediction: pick<Prediction>(p.get('prediction'), ['FRAUD', 'LEGITIMATE']),
    risk_level: pick<RiskLevel>(p.get('risk_level'), RISK_LEVELS),
    source: pick<TransactionSource>(p.get('source'), TRANSACTION_SOURCES),
    review_status: pick<ReviewStatus>(p.get('review_status'), REVIEW_STATUSES),
    sort_by: pick<SortBy>(p.get('sort_by'), SORTS) ?? 'created_at',
    sort_order: pick<SortOrder>(p.get('sort_order'), ['asc', 'desc']) ?? 'desc',
    date_from: DATE_RE.test(p.get('date_from') ?? '') ? (p.get('date_from') as string) : undefined,
    date_to: DATE_RE.test(p.get('date_to') ?? '') ? (p.get('date_to') as string) : undefined,
  }
}

const FILTER_KEYS = ['search', 'prediction', 'risk_level', 'source', 'review_status', 'date_from', 'date_to'] as const

export default function TransactionsPage() {
  const [params, setParams] = useSearchParams()
  const query = useMemo(() => parseQuery(params), [params])
  const queryKey = JSON.stringify(query)
  const openId = Number(params.get('open')) || null

  const list = useAsync((signal) => api.transactions(query, { signal }), [queryKey])

  // Debounced search box <-> URL.
  const [searchText, setSearchText] = useState(query.search ?? '')
  const debouncedSearch = useDebouncedValue(searchText, 350)
  const pushedSearch = useRef(query.search ?? '')
  useEffect(() => {
    // Only when the URL changes from outside (back/forward, links) — not our own debounced push.
    const fromUrl = query.search ?? ''
    if (fromUrl === pushedSearch.current) return
    pushedSearch.current = fromUrl
    setSearchText(fromUrl)
  }, [query.search])
  useEffect(() => {
    const next = debouncedSearch.trim()
    if (next === (query.search ?? '')) return
    pushedSearch.current = next
    update({ search: next || null }, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  /** Merge changes into the URL; filter changes reset to page 1. */
  function update(changes: Record<string, string | number | null | undefined>, resetPage = false) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === undefined || v === '') next.delete(k)
      else next.set(k, String(v))
    }
    if (resetPage) next.delete('page')
    setParams(next, { replace: true })
  }

  const setOpen = (id: number | null) => {
    const next = new URLSearchParams(params)
    if (id === null) next.delete('open')
    else next.set('open', String(id))
    setParams(next)
  }

  const toggleSort = (col: SortBy) => {
    if (query.sort_by === col) update({ sort_order: query.sort_order === 'asc' ? 'desc' : 'asc' })
    else update({ sort_by: col, sort_order: col === 'created_at' || col === 'fraud_probability' ? 'desc' : 'asc' })
  }
  const sortDir = (col: SortBy) => (query.sort_by === col ? query.sort_order : false)

  const activeFilters = FILTER_KEYS.filter((k) => query[k] !== undefined).length
  const clearFilters = () => {
    const next = new URLSearchParams(params)
    FILTER_KEYS.forEach((k) => next.delete(k))
    next.delete('page')
    setSearchText('')
    setParams(next, { replace: true })
  }

  const data = list.data
  const dateError =
    query.date_from && query.date_to && query.date_from > query.date_to ? '“From” must be on or before “To”' : undefined

  // If the page is beyond the last page (e.g. after filtering), jump to the last page.
  useEffect(() => {
    if (data && data.pages > 0 && query.page > data.pages) update({ page: data.pages })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.pages, query.page])

  return (
    <div className="space-y-6 animate-fade-in">
      <SectionHeader
        as="h1"
        eyebrow="Records"
        title="Transaction History"
        icon={ReceiptText}
        description="Every prediction recorded by this instance: manual checks, real dataset samples, CSV batches and simulated replays."
        actions={
          <>
            <SourceTag source="live" />
            <Button variant="secondary" size="sm" leftIcon={RefreshCw} onClick={list.refetch} loading={list.loading && !!data}>
              Refresh
            </Button>
          </>
        }
      />

      <Card padding="sm" as="section" aria-label="Filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
          <Field label="Search" hint="Reference, batch id or #id" className="sm:col-span-2 lg:col-span-4 xl:col-span-1">
            <Input
              type="search"
              leftIcon={Search}
              placeholder="TXN-…, BATCH-… or 42"
              value={searchText}
              maxLength={64}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </Field>
          <Field label="Prediction">
            <Select
              placeholder="All predictions"
              value={query.prediction ?? ''}
              onChange={(e) => update({ prediction: e.target.value }, true)}
              options={[
                { value: 'FRAUD', label: 'Fraud' },
                { value: 'LEGITIMATE', label: 'Legitimate' },
              ]}
            />
          </Field>
          <Field label="Risk level">
            <Select
              placeholder="All risk levels"
              value={query.risk_level ?? ''}
              onChange={(e) => update({ risk_level: e.target.value }, true)}
              options={RISK_LEVELS.map((r) => ({ value: r, label: RISK_META[r].label }))}
            />
          </Field>
          <Field label="Source">
            <Select
              placeholder="All sources"
              value={query.source ?? ''}
              onChange={(e) => update({ source: e.target.value }, true)}
              options={TRANSACTION_SOURCES.map((s) => ({ value: s, label: TRANSACTION_SOURCE_META[s].label }))}
            />
          </Field>
          <Field label="Review status">
            <Select
              placeholder="All review states"
              value={query.review_status ?? ''}
              onChange={(e) => update({ review_status: e.target.value }, true)}
              options={REVIEW_STATUSES.map((s) => ({ value: s, label: REVIEW_META[s].label }))}
            />
          </Field>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,12rem)_1fr] sm:items-end">
          <Field label="From (UTC date)" error={dateError}>
            <Input type="date" value={query.date_from ?? ''} onChange={(e) => update({ date_from: e.target.value }, true)} />
          </Field>
          <Field label="To (UTC date)">
            <Input type="date" value={query.date_to ?? ''} onChange={(e) => update({ date_to: e.target.value }, true)} />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <p className="text-xs text-fg-subtle" aria-live="polite">
              {data ? `${formatInteger(data.total)} matching transaction${data.total === 1 ? '' : 's'}` : ' '}
            </p>
            <Button variant="ghost" size="sm" leftIcon={FilterX} onClick={clearFilters} disabled={activeFilters === 0}>
              Clear filters{activeFilters ? ` (${activeFilters})` : ''}
            </Button>
          </div>
        </div>
      </Card>

      {list.error && !data ? (
        <Card>
          <ErrorState
            title="Couldn't load transactions"
            message={list.error.detail}
            onRetry={list.refetch}
            retrying={list.loading}
          />
        </Card>
      ) : list.initialLoading ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-12 animate-shimmer rounded-lg bg-surface-2" />
          ))}
          <span className="sr-only">Loading transactions…</span>
        </div>
      ) : data && data.total === 0 ? (
        <Card variant="outline">
          {activeFilters > 0 ? (
            <EmptyState
              icon={SearchX}
              title="No transactions match these filters"
              description="Try a different search term or clear the filters."
              action={
                <Button variant="secondary" leftIcon={FilterX} onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="No transactions recorded yet"
              description="Predictions appear here after you analyse a transaction, upload a CSV batch or run the stream simulator."
              action={
                <Link
                  to="/detect"
                  className="inline-flex h-10 items-center rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-500"
                >
                  Go to Fraud Detection
                </Link>
              }
            />
          )}
        </Card>
      ) : data ? (
        <div className="space-y-4" aria-busy={list.loading || undefined}>
          {list.error ? (
            <p role="alert" className="text-sm text-danger-400">
              Refresh failed: {list.error.detail}
            </p>
          ) : null}
          <Table
            caption="Recorded transactions. Select a row to see all details."
            stickyHeader
            containerClassName={list.loading ? 'opacity-70 transition-opacity' : 'transition-opacity'}
          >
            <THead>
              <tr>
                <TH sortable sortDirection={sortDir('id')} onSort={() => toggleSort('id')}>
                  Reference
                </TH>
                <TH
                  align="right"
                  sortable
                  sortDirection={sortDir('transaction_amount')}
                  onSort={() => toggleSort('transaction_amount')}
                >
                  Amount
                </TH>
                <TH>Prediction</TH>
                <TH sortable sortDirection={sortDir('fraud_probability')} onSort={() => toggleSort('fraud_probability')}>
                  Fraud probability
                </TH>
                <TH sortable sortDirection={sortDir('created_at')} onSort={() => toggleSort('created_at')}>
                  Date / time
                </TH>
                <TH>Risk</TH>
                <TH>Source</TH>
                <TH>Review</TH>
              </tr>
            </THead>
            <TBody>
              {data.items.map((t) => (
                <TR
                  key={t.id}
                  interactive
                  selected={openId === t.id}
                  flagged={t.prediction === 'FRAUD'}
                  onClick={() => setOpen(t.id)}
                >
                  <TD>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setOpen(t.id)
                      }}
                      className="block text-left"
                      aria-label={`Open details of ${t.transaction_reference}`}
                    >
                      <span className="block font-mono text-[13px] text-primary-300 hover:underline">
                        {t.transaction_reference}
                      </span>
                      <span className="num block text-xs text-fg-subtle">#{t.id}</span>
                    </button>
                  </TD>
                  <TD numeric>{formatMoney(t.transaction_amount)}</TD>
                  <TD>
                    <PredictionBadge prediction={t.prediction} size="sm" />
                  </TD>
                  <TD>
                    <ProbabilityCell probability={t.fraud_probability} threshold={t.threshold} />
                  </TD>
                  <TD muted className="text-xs whitespace-nowrap">
                    {formatDateTime(t.created_at)}
                  </TD>
                  <TD>
                    <RiskBadge level={t.risk_level} size="sm" />
                  </TD>
                  <TD>
                    <TransactionSourceBadge source={t.source} />
                  </TD>
                  <TD>
                    <ReviewStatusBadge status={t.review_status} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="flex flex-col-reverse items-center justify-between gap-3 sm:flex-row">
            <label className="flex items-center gap-2 text-xs text-fg-subtle">
              Rows per page
              <Select
                selectSize="sm"
                className="w-20"
                value={String(query.page_size)}
                onChange={(e) => update({ page_size: e.target.value }, true)}
                options={PAGE_SIZES.map((s) => ({ value: String(s), label: String(s) }))}
              />
            </label>
            <Pagination
              className="sm:flex-1 sm:justify-end sm:gap-6"
              page={data.page}
              pages={data.pages}
              total={data.total}
              pageSize={data.page_size}
              onPageChange={(p) => update({ page: p })}
              disabled={list.loading}
            />
          </div>
        </div>
      ) : null}

      <TransactionDetailDrawer
        key={openId ?? 'closed'}
        id={openId}
        onClose={() => setOpen(null)}
        onUpdated={(updated) =>
          list.setData((prev) =>
            prev
              ? { ...prev, items: prev.items.map((i) => (i.id === updated.id ? { ...updated, features: null } : i)) }
              : prev!,
          )
        }
      />
    </div>
  )
}
