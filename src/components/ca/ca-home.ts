// What needs a client's accountant (06-09, CA-04). Pure: it composes the
// canonical functions and only counts. `today` comes from the caller.
import { homeBuyerLines, type HomeBuyerLine } from '@/components/home/home-money'
import type { HomeShipments } from '@/components/home/home-data'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import type { InvoiceDocument } from '@/lib/invoice-documents'
import { unclaimedRodtepInr } from '@/lib/rodtep-claims'
import { toSignOff, type ItemType, type ReviewData } from '@/lib/ca-review'
import type { ClientScreen } from '@/lib/routes'

export interface ClientInput {
  scope: number
  shipments: HomeShipments
  invoices: InvoiceDocument[]
  brc: BRCRecord[]
  review: ReviewData
}

/** Something to open in the client view: a shipment, or a screen when it has none. */
export interface AttentionItem {
  key: string
  label: string
  screen: ClientScreen
  shipmentId: string | null
}

type Shared<T> = T | 'not_shared'

export interface ClientAttention {
  shipmentCount: number
  failedChecks: AttentionItem[]
  toSignOff: Shared<AttentionItem[]>
  deadlines: Shared<AttentionItem[]>
  overdue: Shared<AttentionItem[]>
  nextDeadline: Shared<(AttentionItem & { days: number }) | null>
  unclaimedRodtepInr: number
  /** Shipping bills with no EDPMS closure recorded (D-16). Shipments are shared under every scope. */
  edpms: AttentionItem[]
}

export type AttentionFilter = 'sign_off' | 'failed' | 'deadlines' | 'overdue' | 'edpms'

const SCREEN: Record<ItemType, ClientScreen> = {
  invoice: 'invoices', igst: 'igst-tracker', brc: 'brc-firc', rodtep: 'rodtep', checklist: 'checklist',
}

function item(key: string, label: string, shipmentId: string | null, screen: ClientScreen): AttentionItem {
  return { key, label, screen: shipmentId ? 'shipments' : screen, shipmentId }
}

export function clientAttention(input: ClientInput, firmId: string, today: string): ClientAttention {
  const { rows, figures } = input.shipments
  const base = {
    shipmentCount: rows.length,
    failedChecks: rows.filter(r => r.gate_status === 'blocked').map(r => item(`gate:${r.id}`, r.name, r.id, 'shipments')),
    unclaimedRodtepInr: unclaimedRodtepInr(rows, figures).totalInr,
    edpms: rows.filter(r => !!r.shipping_bill_no?.trim() && !r.edpms_closed_on).map(r => item(`edpms:${r.id}`, r.name, r.id, 'shipments')),
  }
  if (input.scope < 2) {
    return { ...base, toSignOff: 'not_shared', deadlines: 'not_shared', overdue: 'not_shared', nextDeadline: 'not_shared' }
  }

  const buyer = homeBuyerLines(rows, input.invoices, input.brc, today).map((l: HomeBuyerLine, i) => ({
    status: l.state.status,
    days: l.state.daysToDue,
    item: item(`buyer:${i}`, l.label ?? 'Bank record', l.shipmentId, 'brc-firc'),
  }))
  const onTrack = buyer
    .filter(l => l.status === 'on_track' && l.days !== null)
    .sort((a, b) => a.days! - b.days!)

  return {
    ...base,
    toSignOff: toSignOff(input.review.items, input.review.review.signoffs, firmId)
      .map(r => item(`${r.type}:${r.id}`, r.label, r.shipmentId, SCREEN[r.type])),
    deadlines: onTrack.filter(l => l.days! <= 30).map(l => l.item),
    overdue: buyer.filter(l => l.status === 'overdue' || l.status === 'advance_or_lc_only').map(l => l.item),
    nextDeadline: onTrack.length ? { ...onTrack[0].item, days: onTrack[0].days! } : null,
  }
}

/** The items a filter shows for a client; none when the data is not shared. */
export function matching(client: ClientAttention, filter: AttentionFilter): AttentionItem[] {
  const list = { sign_off: client.toSignOff, failed: client.failedChecks, deadlines: client.deadlines, overdue: client.overdue, edpms: client.edpms }[filter]
  return list === 'not_shared' ? [] : list
}

/** Clients per filter. A client still loading or failed (null) counts only under All. */
export function filterCounts(clients: (ClientAttention | null)[]) {
  const count = (f: AttentionFilter) => clients.filter(c => c !== null && matching(c, f).length > 0).length
  return {
    all: clients.length,
    sign_off: count('sign_off'),
    failed: count('failed'),
    deadlines: count('deadlines'),
    overdue: count('overdue'),
    edpms: count('edpms'),
  }
}
