// ============================================================================
// Shipments linked to an AA or EPCG licence (08-03, D-16): the "Linked exports"
// cell, the "as entered" note under an export bar, and the panel where shipments
// are linked and unlinked. The totals come from licence-exports.ts: per currency,
// never converted, a shipment with no value counted as missing.
// ============================================================================

import { useEffect, useRef, useState } from 'react'
import { ds } from '@theme/ds'
import { formatMoney } from '@/lib/money'
import { PENDING } from '@/lib/glyphs'
import { linkedExportTotals, linkedInrPct, type LicenceLink } from '@/lib/licence-exports'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { SelectField } from '@/components/ds/Field'
import { shipmentOptionLabel, type ShipmentOption } from './ShipmentPicker'

const MUTED = { color: ds.colors.textMuted, fontSize: ds.fontSize.caption } as const

export type LinksState = 'loading' | 'failed' | 'ready'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "Exported on linked shipments: USD 40,000 (1 shipment)", or the reason there is no figure. */
export function LinkedExportsCell({ state, linked, licenceNo, onManage }: {
  state: LinksState
  linked: ShipmentOption[]
  licenceNo: string
  onManage: () => void
}) {
  if (state === 'loading') return <span aria-label="Loading linked shipments">{PENDING}</span>
  // A failed load never reads as "nothing linked".
  if (state === 'failed') return <span style={MUTED}>Couldn't load linked shipments.</span>

  const { totals, missingAmount, shipmentCount } = linkedExportTotals(linked)
  const figures = totals.length ? totals.map(t => formatMoney(t.total, t.currency)).join(', ') : 'no value yet'
  const text = shipmentCount === 0
    ? 'No shipments linked yet'
    : `Exported on linked shipments: ${figures} (${plural(shipmentCount, 'shipment', 'shipments')})` +
      (missingAmount > 0 ? `, ${missingAmount} without a value` : '')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: ds.spacing.xs }}>
      <span style={{ fontSize: ds.fontSize.body }}>{text}</span>
      <Button
        variant="ghost"
        size="sm"
        write
        aria-label={shipmentCount === 0 ? `Link shipments for ${licenceNo}` : `Manage linked shipments for ${licenceNo}`}
        onClick={onManage}
      >
        {shipmentCount === 0 ? 'Link shipments' : 'Manage links'}
      </Button>
    </div>
  )
}

/**
 * Under an export bar: the bar is the typed rupee figure, and a linked percent is
 * added only when every linked shipment is in rupees (otherwise there is none).
 */
export function ExportBasisNote({ linked, obligation, ready }: {
  linked: ShipmentOption[]
  obligation: number | null
  ready: boolean
}) {
  const linkedPct = ready ? linkedInrPct(linked, obligation) : null
  return (
    <div style={{ ...MUTED, marginTop: ds.spacing.xs }}>
      <div>as entered</div>
      {linkedPct != null && <div>{linkedPct}% met by linked shipments</div>}
    </div>
  )
}

export function LicenceLinksPanel({ title, rows, available, loadFailed, busy, error, onLink, onUnlink, onClose }: {
  title: string
  rows: { link: LicenceLink; shipment: ShipmentOption | null }[]
  /** The company's shipments that are not linked to any licence yet. */
  available: ShipmentOption[]
  loadFailed: boolean
  busy: boolean
  error: string | null
  onLink: (shipmentId: string) => void
  onUnlink: (linkId: string) => void
  onClose: () => void
}) {
  const [pick, setPick] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])

  return (
    <section
      aria-labelledby="licence-links-title"
      style={{
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        padding: ds.spacing.md,
        marginBottom: ds.spacing.lg,
        background: ds.colors.surface,
      }}
    >
      <h2 id="licence-links-title" ref={heading} tabIndex={-1} style={{ fontSize: ds.fontSize.body, margin: 0, marginBottom: ds.spacing.sm }}>
        {title}
      </h2>
      <p style={{ ...MUTED, margin: 0, marginBottom: ds.spacing.md }}>
        Only the shipments you link here count toward this licence. A shipment counts toward one licence.
      </p>
      {error && <div style={{ marginBottom: ds.spacing.sm }}><Banner kind="error" text={error} /></div>}

      {rows.length === 0 ? (
        <p style={{ margin: 0, marginBottom: ds.spacing.md }}>No shipments linked yet.</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, marginBottom: ds.spacing.md, padding: 0 }}>
          {rows.map(({ link, shipment }) => {
            const name = shipment ? shipment.name : 'Shipment not in list'
            return (
              <li key={link.id} style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.md, flexWrap: 'wrap' }}>
                <span>
                  {shipment ? shipmentOptionLabel(shipment) : name}
                  {shipment && shipment.shipment_value != null
                    ? ` · ${formatMoney(Number(shipment.shipment_value), shipment.value_currency)}`
                    : ' · no value'}
                </span>
                <Button variant="ghost" size="sm" write disabled={busy} aria-label={`Unlink ${name}`} onClick={() => onUnlink(link.id)}>
                  Unlink
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      <div style={{ display: 'flex', alignItems: 'flex-end', gap: ds.spacing.md, flexWrap: 'wrap' }}>
        <div style={{ minWidth: '260px', flex: '1 1 260px' }}>
          <SelectField
            id="licence-link-pick"
            label="Shipment to link"
            value={pick}
            hint={loadFailed ? 'Could not load your shipments.' : available.length === 0 ? 'Every shipment is already linked to a licence.' : undefined}
            onChange={e => setPick(e.target.value)}
          >
            <option value="">Choose a shipment</option>
            {available.map(s => <option key={s.id} value={s.id}>{shipmentOptionLabel(s)}</option>)}
          </SelectField>
        </div>
        <Button
          variant="primary"
          write
          disabled={!pick || busy}
          onClick={() => { onLink(pick); setPick('') }}
        >
          Link shipment
        </Button>
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </div>
    </section>
  )
}
