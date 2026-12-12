// ============================================================================
// ShipmentToolShell (Phase 8, plan 08-05, D-05 to D-08)
//
// The one "pick a shipment first" frame around a tool body. A tool starts from a real shipment
// and its invoices, never from a typed number or a default:
//   - no shipments            -> "Add a shipment first", no form
//   - none picked, or an id the user cannot read -> only the picker (T-08-15: the id is matched
//     against the RLS-scoped list and looked up nowhere else)
//   - a value with several options (invoices, HS lines, buyer countries) -> the person chooses;
//     the tool body is not drawn until they do
//   - a value with no option  -> the reason ("No invoice yet"), no body
// `fixedShipmentId` is for a tool embedded in a shipment page: the page already knows the
// shipment, so there is no picker (Pitfall 9).
// ============================================================================

import { useEffect, useState, type ReactNode } from 'react'
import { useInRouterContext, useSearchParams } from 'react-router'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField } from '@/components/ds/Field'
import { StateLoading } from '@/components/ds/Skeleton'
import { ShipmentPicker, useToolShipments, type ToolShipment } from '@/components/views/ShipmentPicker'
import { loadInvoicesFor, RECORD_LOAD_ERROR } from '@/components/shipment/records'
import { FAILED, LOADING, ready, type Loadable } from '@/components/shipment/loadable'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import { formatMoney } from '@/lib/money'
import {
  deriveToolInput, withChoices, type ToolChoices, type ToolInput, type ToolNeed,
} from '@/lib/shipment-tool-input'

export interface ToolContext {
  shipment: ToolShipment
  invoices: InvoiceDocument[]
}

export interface ShipmentToolShellProps {
  companyId: string | null
  /** The values this tool asks for; each is ready, a choice or missing before the body is drawn. */
  needs: readonly ToolNeed[]
  /** Embedded use: open on this shipment with no picker. */
  fixedShipmentId?: string
  /** Where "Add a shipment first" goes. Without it the empty state has no button. */
  onGoShipments?: () => void
  /** Standalone use only: the picker lists just the shipments this keeps (the EU page: open shipments to the EU). */
  filter?: (shipment: ToolShipment) => boolean
  /** Said when shipments exist but the filter keeps none ("No shipment to the EU yet"). */
  noMatchText?: string
  /** Needs that may be missing: with no option the body is still drawn (the person types it). Several options still make them choose. */
  optional?: readonly ToolNeed[]
  /** The tool needs the shipment's product and destination: a shipment without them draws no body. */
  needsFacts?: boolean
  children: (input: ToolInput, ctx: ToolContext) => ReactNode
}

const LIST_FAILED = "Couldn't load your shipments."
const PICK_FIRST = 'Pick a shipment to start'

const CHOICE_LABEL: Record<ToolNeed, string> = { amount: 'Invoice', hs: 'HS code', buyerCountry: 'Buyer country' }

type BodyProps = ShipmentToolShellProps & {
  /** The id the address or the picker names; null for none. */
  pickedId: string | null
  onPick: (id: string | null) => void
}

export function ShipmentToolShell(props: ShipmentToolShellProps) {
  // The router is there in the app; a bare render (a test, an embed with no router) keeps the pick in state.
  return useInRouterContext() ? <Routed {...props} /> : <Local {...props} />
}

function Routed(props: ShipmentToolShellProps) {
  const [params, setParams] = useSearchParams()
  return (
    <Body
      {...props}
      pickedId={params.get('shipment')}
      onPick={(id) => setParams((prev) => {
        const next = new URLSearchParams(prev)
        if (id) next.set('shipment', id)
        else next.delete('shipment')
        return next
      }, { replace: true })}
    />
  )
}

function Local(props: ShipmentToolShellProps) {
  const [id, setId] = useState<string | null>(null)
  return <Body {...props} pickedId={id} onPick={setId} />
}

function Body({ companyId, needs, fixedShipmentId, onGoShipments, filter, noMatchText, needsFacts, optional = [], children, pickedId, onPick }: BodyProps) {
  const list = useToolShipments(companyId)
  const fixed = fixedShipmentId !== undefined
  const wantedId = fixed ? fixedShipmentId : pickedId
  // The filter narrows what a person can pick; a tool embedded in a shipment page keeps its own shipment.
  const offered = filter && !fixed ? list.shipments.filter(filter) : list.shipments
  // Only ever the user's own list: an id outside it (or one the filter removed) is "not found", never looked up.
  const selected = wantedId ? offered.find((s) => s.id === wantedId) ?? null : null
  const selectedId = selected?.id ?? null

  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{ key: string; result: Loadable<InvoiceDocument[]> } | null>(null)
  const key = selectedId ? `${selectedId}#${attempt}` : null
  useEffect(() => {
    if (!key || !selectedId) return
    let live = true
    loadInvoicesFor(selectedId).then(
      (data) => { if (live) setLoaded({ key, result: ready(data) }) },
      () => { if (live) setLoaded({ key, result: FAILED }) },
    )
    return () => { live = false }
  }, [key, selectedId])
  const invoices: Loadable<InvoiceDocument[]> = key && loaded?.key === key ? loaded.result : LOADING

  // What the person chose, for one shipment only: another shipment starts with no choice.
  const [choice, setChoice] = useState<{ shipmentId: string; picks: ToolChoices } | null>(null)
  const picks: ToolChoices = choice && choice.shipmentId === selectedId ? choice.picks : {}

  if (list.loading) return <StateLoading />
  if (list.loadFailed) return <Banner kind="error" text={LIST_FAILED} />
  if (list.shipments.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title="Add a shipment first"
        description="This tool starts from one of your shipments and its invoices, so there is nothing to type in."
        actionLabel={onGoShipments ? 'Shipments' : undefined}
        onAction={onGoShipments}
      />
    )
  }

  if (offered.length === 0 && !fixed) {
    return (
      <EmptyState
        headingLevel={3}
        title={noMatchText ?? 'No shipment fits this tool yet'}
        description="Add one on the Shipments page and it will show up here."
        actionLabel={onGoShipments ? 'Shipments' : undefined}
        onAction={onGoShipments}
      />
    )
  }

  const picker = fixed ? null : (
    <ShipmentPicker
      id="tool-shipment"
      label="Shipment"
      noneLabel="Pick a shipment"
      value={selectedId ?? ''}
      shipments={offered}
      loadFailed={false}
      onChange={(s) => { setChoice(null); onPick(s?.id ?? null) }}
    />
  )

  let content: ReactNode
  if (!selected) {
    content = <Note>{fixed ? 'This shipment is not in your list.' : PICK_FIRST}</Note>
  } else if (needsFacts && (!selected.product || !selected.country)) {
    content = <Note>This shipment has no product or destination yet. Add them on the shipment page.</Note>
  } else if (invoices.state === 'loading') {
    content = <StateLoading />
  } else if (invoices.state === 'failed') {
    content = (
      <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, fontSize: ds.fontSize.body, color: ds.colors.text }}>
        <span>{RECORD_LOAD_ERROR.invoices}</span>
        <Button variant="ghost" size="sm" onClick={() => setAttempt((n) => n + 1)}>Retry loading</Button>
      </div>
    )
  } else {
    const input = withChoices(deriveToolInput(selected, invoices.data, needs), picks)
    // A missing optional value does not stop the tool: it is drawn and the person types that value.
    const blockedBy = needs.filter((n) => input[n]?.state === 'none' && !optional.includes(n))
    const mustChoose = needs.some((n) => input[n]?.state === 'choose')
    if (blockedBy.length === 0 && !mustChoose) {
      content = children(input, { shipment: selected, invoices: invoices.data })
    } else if (blockedBy.length > 0) {
      content = (
        <>
          {blockedBy.map((n) => {
            const v = input[n]
            return v?.state === 'none' ? <Note key={n}>{v.reason}</Note> : null
          })}
        </>
      )
    } else {
      content = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md, maxWidth: '480px' }}>
          <Note>This shipment has more than one. Choose which to use.</Note>
          {needs.map((n) => {
            const v = input[n]
            if (v?.state !== 'choose') return null
            const options = n === 'amount'
              ? input.choices.amount.map((o) => ({ value: o.invoiceId, label: `${o.source} · ${formatMoney(o.amount, o.currency)}` }))
              : (v.options as string[]).map((o) => ({ value: o, label: o }))
            return (
              <SelectField
                key={n}
                id={`tool-choice-${n}`}
                label={CHOICE_LABEL[n]}
                value={picks[n] ?? ''}
                onChange={(e) => selectedId && setChoice({ shipmentId: selectedId, picks: { ...picks, [n]: e.target.value } })}
              >
                <option value="">Choose one</option>
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </SelectField>
            )
          })}
        </div>
      )
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      {picker && <div style={{ maxWidth: '480px' }}>{picker}</div>}
      {content}
    </div>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p style={{ margin: 0, fontSize: ds.fontSize.body, lineHeight: ds.lineHeight.body, color: ds.colors.textMuted }}>
      {children}
    </p>
  )
}
