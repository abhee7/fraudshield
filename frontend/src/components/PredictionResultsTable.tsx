import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CircleCheck, CircleX } from 'lucide-react'
import { Pagination, PredictionBadge, RiskBadge, Table, TBody, TD, TH, THead, TR } from '@/components/ui'
import { ProbabilityCell, TransactionSourceBadge } from '@/components/TransactionBadges'
import { formatDateTime, formatMoney } from '@/lib/format'
import { labelText } from '@/lib/labels'
import type { PredictionResult } from '@/types/api'

export interface PredictionResultsTableProps {
  items: PredictionResult[]
  caption: string
  /** Show the true label + match columns (dataset samples, simulated, labelled batches). */
  showTruth?: boolean
  showSource?: boolean
  showTime?: boolean
  /** Client-side page size; 0 = no pagination. */
  pageSize?: number
}

/** Read-only table of PredictionResult rows; a row opens the transaction in Transaction History. */
export function PredictionResultsTable({
  items,
  caption,
  showTruth = false,
  showSource = false,
  showTime = true,
  pageSize = 0,
}: PredictionResultsTableProps) {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const pages = pageSize > 0 ? Math.max(1, Math.ceil(items.length / pageSize)) : 1
  const current = Math.min(page, pages)
  const visible = useMemo(
    () => (pageSize > 0 ? items.slice((current - 1) * pageSize, current * pageSize) : items),
    [items, pageSize, current],
  )
  const open = (id: number) => navigate(`/transactions?open=${id}`)

  return (
    <div className="space-y-3">
      <Table caption={caption} density="compact">
        <THead>
          <tr>
            <TH>Reference</TH>
            <TH align="right">Amount</TH>
            <TH>Prediction</TH>
            <TH>Fraud probability</TH>
            <TH>Risk</TH>
            {showTruth ? <TH>True label</TH> : null}
            {showSource ? <TH>Source</TH> : null}
            {showTime ? <TH>Date / time</TH> : null}
          </tr>
        </THead>
        <TBody>
          {visible.map((r) => {
            const known = r.actual_label === 0 || r.actual_label === 1
            const match = known && (r.actual_label === 1) === (r.prediction === 'FRAUD')
            return (
              <TR
                key={r.id}
                interactive
                flagged={r.prediction === 'FRAUD'}
                onClick={() => open(r.id)}
              >
                <TD mono>
                  <button
                    type="button"
                    className="text-left text-primary-300 hover:underline"
                    onClick={(e) => {
                      e.stopPropagation()
                      open(r.id)
                    }}
                    aria-label={`Open transaction ${r.transaction_reference}`}
                  >
                    {r.transaction_reference}
                  </button>
                </TD>
                <TD numeric>{formatMoney(r.transaction_amount)}</TD>
                <TD>
                  <PredictionBadge prediction={r.prediction} size="sm" />
                </TD>
                <TD>
                  <ProbabilityCell probability={r.fraud_probability} threshold={r.threshold} />
                </TD>
                <TD>
                  <RiskBadge level={r.risk_level} size="sm" />
                </TD>
                {showTruth ? (
                  <TD>
                    {known ? (
                      <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
                        {match ? (
                          <CircleCheck size={14} className="text-success-400" aria-hidden="true" />
                        ) : (
                          <CircleX size={14} className="text-danger-400" aria-hidden="true" />
                        )}
                        <span className="text-fg-muted">{labelText(r.actual_label)}</span>
                        <span className="sr-only">{match ? '(prediction correct)' : '(prediction wrong)'}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-fg-subtle">Unknown</span>
                    )}
                  </TD>
                ) : null}
                {showSource ? (
                  <TD>
                    <TransactionSourceBadge source={r.source} />
                  </TD>
                ) : null}
                {showTime ? (
                  <TD muted className="text-xs whitespace-nowrap">
                    {formatDateTime(r.created_at)}
                  </TD>
                ) : null}
              </TR>
            )
          })}
        </TBody>
      </Table>
      {pageSize > 0 && items.length > pageSize ? (
        <Pagination page={current} pages={pages} total={items.length} pageSize={pageSize} onPageChange={setPage} />
      ) : null}
    </div>
  )
}

export default PredictionResultsTable
