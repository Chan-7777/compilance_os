// "Needs you today" (Phase 5, plan 05-02, HOME-01): one sentence and one button
// per row, in the order needsToday gives. Zero-token.
import { useState } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import type { NeedsAction, NeedsRow, NeedsSource } from './needs-today'

const FIRST = 8

const SOURCE_NAMES: Record<NeedsSource, string> = {
  shipments: 'your shipments',
  invoices: 'invoices',
  igst: 'IGST claims',
  brc: 'BRC records',
  aa: 'AA licences',
  epcg: 'EPCG licences',
  review: "your accountant's review",
}

interface Props {
  rows: NeedsRow[]
  pending: boolean
  failed: NeedsSource[]
  onRetry: () => void
  onAction: (action: NeedsAction) => void
}

export function NeedsToday({ rows, pending, failed, onRetry, onAction }: Props) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, FIRST)

  return (
    <section aria-labelledby="home-needs" style={{ marginBottom: ds.spacing.lg }}>
      <h2 id="home-needs" style={{ fontSize: ds.fontSize.heading, margin: `0 0 ${ds.spacing.sm}` }}>Needs you today</h2>
      {failed.length > 0 && (
        <Banner
          kind="error"
          text={`Couldn't load ${failed.map((s) => SOURCE_NAMES[s]).join(', ')}. This list may be missing items.`}
          onRetry={onRetry}
          retryLabel="Retry loading"
        />
      )}
      {/* A list that is still loading is neither partial rows nor "nothing". */}
      {pending ? (
        <div style={{ color: ds.colors.textMuted }}>–</div>
      ) : rows.length === 0 ? (
        failed.length === 0 && <div style={{ color: ds.colors.textMuted }}>Nothing needs you today.</div>
      ) : (
        <>
          <ul className="ds-home-needs">
            {shown.map((row) => (
              <li key={row.key} className="ds-home-need">
                <span>{row.sentence}</span>
                <Button variant="secondary" onClick={() => onAction(row.action)}>{row.action.label}</Button>
              </li>
            ))}
          </ul>
          {!all && rows.length > FIRST && (
            <Button variant="ghost" onClick={() => setAll(true)}>{`Show all ${rows.length}`}</Button>
          )}
        </>
      )}
    </section>
  )
}
