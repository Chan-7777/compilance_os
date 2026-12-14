import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { RecoveriesPanel } from './RecoveriesPanel'
import { FAILED, LOADING, ready } from './loadable'
import type { Loadable } from './loadable'
import type { IgstClaimRow, ShipmentRow } from './records'
import type { BRCRecord } from '@/components/ds/brc-view-model'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'
import { formatMoney } from '@/lib/money'
import { NOT_COVERED_NOTE } from '@/lib/rodtep-claims'
import { IGST_STATUS_LABEL } from '@/lib/igst-figures'
import type { ShipmentLineFigures } from '@/lib/api'

// Money display (CLAUDE.md rule 7): every case here states what the exporter reads.
// Dates are worked out from src/lib/brc.ts: 15 and 9 months from the shipment date
// inside the 14 Nov 2025 to 4 Jun 2026 window, 9 months outside it.

const TODAY = '2028-01-01'

beforeEach(() => {
  // The RoDTEP filing estimate counts from "now"; pin it so the wording is stable.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
})
afterEach(() => vi.useRealTimers())

function row(over: Partial<ShipmentRow> = {}): ShipmentRow {
  return {
    id: 'ship-a', name: 'Order A', date: '2026-07-28', date_source: 'shipping_bill', gate_status: null,
    shipping_bill_no: 'SB-1', hs_code: '73043111', shipment_value: 1000, value_currency: 'USD',
    rodtep_rate: 0.45, rodtep_match_type: 'exact', rodtep_claimed: false, rodtep_claim_status: 'unclaimed',
    ...over,
  }
}

function brc(over: Partial<BRCRecord> = {}): BRCRecord {
  return {
    id: 'brc-1', shipment_id: 'ship-a', document_type: 'brc', document_no: 'BRC-1', invoice_no: 'INV-1',
    invoice_date: '2026-07-20', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
    realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending',
    notes: null, ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-08-01T00:00:00Z',
    ...over,
  }
}

function igst(over: Partial<IgstClaimRow> = {}): IgstClaimRow {
  return {
    id: 'ig-1', shipment_id: 'ship-a', shipping_bill_no: 'SB-1', shipping_bill_date: '2026-07-28', port_code: null,
    hs_code: null, invoice_value: 100000, igst_paid: 18000, arn_no: null, refund_status: 'filed', refund_amount: null,
    credited_date: null, notes: null, created_at: '2026-08-01T00:00:00Z', ...over,
  }
}

function invoice(): InvoiceDocument {
  return invoiceDocumentFromRows(
    { id: 'inv-1', kind: 'commercial', status: 'issued', currency: 'EUR', invoice_number: 'INV-0012' } as never,
    [{ line_no: 1, description: 'Pipe', hs_code: '73043111', quantity: 1, uom: 'PCS', unit_price: 250, amount: 250 }],
  )
}

interface Sources {
  row: Loadable<ShipmentRow | null>
  figures: Loadable<ShipmentLineFigures | null>
  invoices: Loadable<InvoiceDocument[]>
  igst: Loadable<IgstClaimRow[]>
  brc: Loadable<BRCRecord[]>
}

function sources(over: Partial<Sources> = {}): Sources {
  return {
    row: ready(row()), figures: ready(null), invoices: ready([]), igst: ready([]), brc: ready([]), ...over,
  }
}

function setup(over: Partial<Sources> = {}, onRetry = vi.fn()) {
  const view = render(<RecoveriesPanel records={sources(over)} onRetry={onRetry} today={TODAY} />)
  const text = () => (view.container.textContent ?? '').replace(/\u00a0/g, ' ')
  const rows = (kind: string) => Array.from(view.container.querySelectorAll<HTMLElement>(`[data-recovery="${kind}"]`))
  return { ...view, text, rows, onRetry }
}

describe('RecoveriesPanel structure', () => {
  it('an h2 Recoveries over RoDTEP, IGST refund and Buyer payment in that order', () => {
    const { container } = setup()
    expect(screen.getByRole('heading', { level: 2, name: 'Recoveries' })).toBeInTheDocument()
    const order = Array.from(container.querySelectorAll('[data-recovery]')).map((e) => e.getAttribute('data-recovery'))
    expect(order.indexOf('rodtep')).toBeLessThan(order.indexOf('igst'))
    expect(order.indexOf('igst')).toBeLessThan(order.indexOf('buyer'))
  })
})

describe('loading, failed and missing never read as zero (T-04-18)', () => {
  it('every source loading: each amount is the en dash and no digit appears', () => {
    const { text, rows } = setup({ row: LOADING, figures: LOADING, invoices: LOADING, igst: LOADING, brc: LOADING })
    expect(text()).not.toMatch(/\d/)
    expect(text()).not.toMatch(/Rs|₹/)
    expect(rows('rodtep')[0].textContent).toContain('–')
    expect(rows('igst')[0].textContent).toContain('–')
    expect(rows('buyer')[0].textContent).toContain('–')
  })

  it('IGST failed: its row says Couldn\'t load and Retry loading asks for igst; the others still render', () => {
    const { rows, onRetry } = setup({ igst: FAILED })
    const igstRow = rows('igst')[0]
    expect(igstRow.textContent).toContain("Couldn't load.")
    fireEvent.click(within(igstRow).getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledWith('igst')
    expect(rows('rodtep')[0].textContent).toContain(formatMoney(378, 'INR'))
    expect(rows('buyer')[0].textContent).not.toContain("Couldn't load.")
  })

  it('RoDTEP failed on the line figures asks for figures; Buyer payment is unaffected', () => {
    const { rows, onRetry } = setup({ figures: FAILED })
    fireEvent.click(within(rows('rodtep')[0]).getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledWith('figures')
    expect(rows('buyer')[0].textContent).not.toContain("Couldn't load.")
  })

  it('Buyer payment failed on BRC asks for brc only', () => {
    const { rows, onRetry } = setup({ brc: FAILED })
    fireEvent.click(within(rows('buyer')[0]).getByRole('button', { name: 'Retry loading' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(onRetry).toHaveBeenCalledWith('brc')
  })

  it('no shipping bill: RoDTEP reads No data yet, never Rs 0', () => {
    const { rows } = setup({ row: ready(row({ shipping_bill_no: null })) })
    expect(rows('rodtep')[0].textContent).toContain('No data yet')
    expect(rows('rodtep')[0].textContent).not.toMatch(/0/)
  })

  it('no IGST claim: one IGST row that reads No data yet', () => {
    const { rows } = setup()
    expect(rows('igst')).toHaveLength(1)
    expect(rows('igst')[0].textContent).toContain('No data yet')
  })
})

describe('RoDTEP (Q6)', () => {
  it('a claim shows the INR amount, its source, its status and the labelled estimate with its title', () => {
    const { rows } = setup()
    const r = rows('rodtep')[0]
    const t = (r.textContent ?? '').replace(/\u00a0/g, ' ')
    expect(t).toContain(formatMoney(378, 'INR'))
    expect(t).toContain('Source: Shipping bill SB-1')
    expect(t).toContain('Unclaimed')
    expect(t).toContain('file by ~28 Jul 2027 (est. from shipment date)')
    expect(r.querySelector('[title*="one year from the shipment date"]')).not.toBeNull()
  })

  it.each(['filed', 'credited'] as const)('a %s claim shows no filing date and no window note', (status) => {
    for (const date of ['2026-07-28', '2027-02-01']) {
      const { rows, unmount } = setup({ row: ready(row({ date, rodtep_claim_status: status })) })
      expect(rows('rodtep')[0].textContent).not.toContain('file by')
      expect(rows('rodtep')[0].textContent).not.toContain(NOT_COVERED_NOTE)
      unmount()
    }
  })

  it('after the notified window it shows the not-covered note instead of a date', () => {
    const { rows } = setup({ row: ready(row({ date: '2027-02-01' })) })
    expect(rows('rodtep')[0].textContent).toContain(NOT_COVERED_NOTE)
    expect(rows('rodtep')[0].textContent).not.toContain('file by')
  })
})

describe('IGST refund (Q7)', () => {
  it('a claim shows IGST paid, the status word, No data yet as its deadline, and its source', () => {
    const { rows } = setup({ igst: ready([igst()]) })
    const t = rows('igst')[0].textContent ?? ''
    expect(t).toContain('IGST paid')
    expect(t).toContain(formatMoney(18000, 'INR'))
    expect(t).toContain(IGST_STATUS_LABEL.filed)
    expect(t).toContain('No data yet')
    expect(t).toContain('Source: Shipping bill SB-1')
  })

  it('two claims make two rows: a credited one says Refund amount and Credited with its date', () => {
    const credited = igst({
      id: 'ig-2', refund_status: 'credited', refund_amount: 17000, credited_date: '2026-10-05',
      created_at: '2026-09-01T00:00:00Z',
    })
    const { rows } = setup({ igst: ready([igst(), credited]) })
    expect(rows('igst')).toHaveLength(2)
    const t = rows('igst').map((r) => r.textContent ?? '').join('|')
    expect(t).toContain('IGST paid')
    expect(t).toContain('Refund amount')
    expect(t).toContain(formatMoney(17000, 'INR'))
    expect(t).toContain('Credited 5 Oct 2026')
  })
})

describe('IGST refund: an auto row (Phase 8, D-03)', () => {
  const auto = (over: Partial<IgstClaimRow> = {}) =>
    igst({ id: 'ig-auto', auto_created: true, invoice_value: null, igst_paid: null, arn_no: null, ...over })

  it('reads Not filed yet and No data yet: no Filed badge, no rupee figure', () => {
    const { rows } = setup({ igst: ready([auto()]) })
    const t = rows('igst')[0].textContent ?? ''
    expect(t).toContain('Not filed yet')
    expect(t).toContain('No data yet')
    expect(t).not.toMatch(/Filed(?! yet)/)
    expect(t).not.toMatch(/Rs|₹/)
  })

  it('with an ARN typed it is an ordinary claim again', () => {
    const { rows } = setup({ igst: ready([auto({ arn_no: 'AA270123456789A', igst_paid: 18000 })]) })
    const t = rows('igst')[0].textContent ?? ''
    expect(t).not.toContain('Not filed yet')
    expect(t).toContain(IGST_STATUS_LABEL.filed)
    expect(t).toContain(formatMoney(18000, 'INR'))
  })
})

describe('Buyer payment (Q4, Q5, D4)', () => {
  const windowRow = () => row({ date: '2026-01-10', date_source: 'shipping_bill' })

  it('inside the 14 Nov 2025 to 4 Jun 2026 window both dates show, the badge asks to confirm, and Overdue appears nowhere', () => {
    const { rows, text } = setup({ row: ready(windowRow()) })
    const t = (rows('buyer')[0].textContent ?? '').replace(/\u00a0/g, ' ')
    expect(t).toContain('15 months: 10 Apr 2027')
    expect(t).toContain('9 months: 10 Oct 2026')
    expect(t).toContain('Confirm with your AD bank')
    expect(text()).not.toMatch(/Overdue/i)
  })

  it('the window stays free of Overdue with an AD-extended date alone', () => {
    const { text } = setup({
      row: ready(windowRow()),
      brc: ready([brc({ ad_extended_due_date: '2026-11-01', invoice_date: '2026-01-05' })]),
    })
    expect(text()).not.toMatch(/Overdue/i)
    expect(text()).toContain('Confirm with your AD bank')
  })

  it('outside the window an unrealised late shipment shows Due {date} and a danger Overdue badge', () => {
    const { rows } = setup({ row: ready(row({ date: '2026-07-01' })) })
    const r = rows('buyer')[0]
    expect((r.textContent ?? '').replace(/\u00a0/g, ' ')).toContain('Due 1 Apr 2027')
    const badge = Array.from(r.querySelectorAll<HTMLElement>('.ds-badge')).find((b) => /^Overdue/.test(b.textContent ?? ''))
    expect(badge).toBeDefined()
    expect(badge!.getAttribute('data-variant')).toBe('danger')
  })

  it('with no BRC record the invoice linked to the shipment gives Invoiced in its own currency and its number as the source', () => {
    const { rows } = setup({ invoices: ready([invoice()]) })
    const t = rows('buyer')[0].textContent ?? ''
    expect(t).toContain('Invoiced')
    expect(t).toContain(formatMoney(250, 'EUR'))
    expect(t).toContain('Source: Invoice INV-0012')
    expect(t).not.toContain('Realised')
  })

  it('USD realised on one line and EUR on another: each prints its own currency, nothing is summed or converted', () => {
    const { rows, text } = setup({
      brc: ready([
        brc({
          id: 'brc-usd', status: 'realized', invoice_amount: 5000, invoice_currency: 'USD',
          realized_amount: 4900, realized_currency: 'USD',
        }),
        brc({ id: 'brc-eur', document_no: 'BRC-2', invoice_no: 'INV-2', invoice_amount: 3000, invoice_currency: 'EUR' }),
      ]),
    })
    expect(rows('buyer')).toHaveLength(2)
    const usd = rows('buyer')[0].textContent ?? ''
    const eur = rows('buyer')[1].textContent ?? ''
    expect(usd).toContain('Invoiced')
    expect(usd).toContain(formatMoney(5000, 'USD'))
    expect(usd).toContain('Realised')
    expect(usd).toContain(formatMoney(4900, 'USD'))
    expect(eur).toContain(formatMoney(3000, 'EUR'))
    expect(eur).not.toContain('Realised')
    expect(text()).not.toMatch(/total|outstanding/i)
    // The only rupee figure on the panel is the RoDTEP entitlement; the foreign amounts stay as recorded.
    expect(usd + eur).not.toContain('₹')
  })
})
