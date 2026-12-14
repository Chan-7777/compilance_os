import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, waitFor, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'

type Result = { data: unknown; error: unknown }
const h = vi.hoisted(() => ({
  results: {} as Record<string, Result | (() => Promise<Result>)>,
  filters: [] as { table: string; col: string; val: unknown }[],
  calls: [] as string[],
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      h.calls.push(table)
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'in', 'order']) b[m] = () => b
      b.eq = (col: string, val: unknown) => { h.filters.push({ table, col, val }); return b }
      b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
        const r = h.results[table]
        const p = typeof r === 'function' ? r() : Promise.resolve(r ?? { data: [], error: null })
        return p.then(ok, fail)
      }
      return b
    },
  },
}))
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return { ...actual, fetchShipmentLineFigures: vi.fn(async () => new Map()) }
})

import { ExporterHome } from './ExporterHome'

const row = (over: Record<string, unknown> = {}) => ({
  id: 's1', name: 'Steel coils', date: '2026-09-01', date_source: 'entered', shipping_bill_no: 'SB-1',
  hs_code: '72081000', shipment_value: 1_000_000, value_currency: 'INR', rodtep_rate: 2, rodtep_match_type: 'exact',
  rodtep_claimed: false, rodtep_claim_status: 'unclaimed', gate_status: 'pending', status: 'pending',
  sanctions_risk: null, ...over,
})

const onNavigate = vi.fn()
const props = (over: Record<string, unknown> = {}) => ({
  companyId: 'co-1', onOpenShipment: vi.fn(), onNavigate,
  shipments: [], riskResults: [], alerts: [], ...over,
}) as ComponentProps<typeof ExporterHome>

const money = () => screen.getByRole('region', { name: 'Money waiting' })
const cell = (label: string) => within(money()).getByText(label).parentElement as HTMLElement
const firstRun = () => screen.queryByRole('region', { name: 'Import your shipping bills' })
const showShipments = (...rows: unknown[]) => { h.results.shipments = { data: rows, error: null } }

beforeEach(() => {
  for (const k of Object.keys(h.results)) delete h.results[k]
  h.filters.length = 0; h.calls.length = 0
  onNavigate.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); sessionStorage.clear() })

const needs = () => screen.getByRole('region', { name: 'Needs you today' })
const gated = (n: number) =>
  Array.from({ length: n }, (_, i) => row({ id: `g${i}`, name: `Lot ${i}`, shipping_bill_no: null, gate_status: 'blocked', shipment_value: 100 - i }))

describe('Needs you today on the home', () => {
  it('lists rows in rank order with one button each, and opens what the row names', async () => {
    showShipments(...gated(1))
    h.results.invoices = { data: [{ id: 'i1', invoice_number: 'INV-7', shipment_id: null, status: 'issued' }], error: null }
    const onOpenShipment = vi.fn()
    render(<ExporterHome {...props({ onOpenShipment })} />)
    const open = await within(needs()).findByRole('button', { name: 'Open shipment' })
    expect(within(needs()).getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent)).toEqual([
      'Compliance check blocked on Lot 0.',
      'Invoice INV-7 is not linked to a shipment.',
    ])
    await userEvent.click(open)
    expect(onOpenShipment).toHaveBeenCalledWith('g0')
    await userEvent.click(within(needs()).getByRole('button', { name: 'Link invoice' }))
    expect(onNavigate).toHaveBeenCalledWith('invoices')
    expect(needs().textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  })

  it('says nothing needs you only when every source loaded', async () => {
    render(<ExporterHome {...props()} />)
    expect(await within(needs()).findByText('Nothing needs you today.')).toBeInTheDocument()
  })

  it('names a failed source and Retry re-reads only that one', async () => {
    h.results.aa_licenses = { data: null, error: { message: 'boom' } }
    render(<ExporterHome {...props()} />)
    const retry = await within(needs()).findByRole('button', { name: 'Retry loading' })
    expect(needs().textContent).toContain("Couldn't load AA licences. This list may be missing items.")
    expect(needs().textContent).not.toContain('Nothing needs you today.')
    h.calls.length = 0
    delete h.results.aa_licenses
    await userEvent.click(retry)
    expect(await within(needs()).findByText('Nothing needs you today.')).toBeInTheDocument()
    expect(h.calls).toEqual(['aa_licenses'])
  })

  it('shows 8 rows, then all', async () => {
    showShipments(...gated(10))
    render(<ExporterHome {...props()} />)
    const more = await within(needs()).findByRole('button', { name: 'Show all 10' })
    expect(within(needs()).getAllByRole('listitem')).toHaveLength(8)
    await userEvent.click(more)
    expect(within(needs()).getAllByRole('listitem')).toHaveLength(10)
  })
})

describe('Money waiting on the home', () => {
  it('shows the unclaimed RoDTEP total with its source, above the legacy Dashboard', async () => {
    showShipments(row())
    render(<ExporterHome {...props()} />)
    expect(await within(money()).findByText('₹20,000')).toBeInTheDocument()
    expect(within(cell('RoDTEP unclaimed')).getByText('Source: 1 shipping bill')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Compliance context' })).toBeInTheDocument()
    for (const t of ['shipments', 'invoices', 'igst_claims', 'brc_firc_records']) {
      expect(h.filters).toContainEqual({ table: t, col: 'company_id', val: 'co-1' })
    }
  })

  it('shows the en dash and no digit while loading', () => {
    h.results.shipments = () => new Promise<Result>(() => {})
    render(<ExporterHome {...props()} />)
    expect(cell('RoDTEP unclaimed').textContent).toBe('RoDTEP unclaimed–')
  })

  it('a failed shipments read says so and Retry re-reads', async () => {
    h.results.shipments = { data: null, error: { message: 'boom' } }
    render(<ExporterHome {...props()} />)
    const retry = await within(cell('RoDTEP unclaimed')).findByRole('button', { name: 'Retry loading' })
    expect(cell('RoDTEP unclaimed').textContent).toContain("Couldn't load.")
    showShipments(row())
    await userEvent.click(retry)
    expect(await within(money()).findByText('₹20,000')).toBeInTheDocument()
  })

  it('an empty source reads "No data yet", never zero', async () => {
    render(<ExporterHome {...props()} />)
    await waitFor(() => expect(within(money()).getAllByText('No data yet')).toHaveLength(3))
    expect(money().textContent).not.toContain('₹0')
  })

  it('IGST pending and one buyer cell per currency, with the note on the last', async () => {
    h.results.igst_claims = { data: [{ id: 'c1', refund_status: 'filed', igst_paid: 1500 }], error: null }
    const rec = (id: string, invoice_currency: string, invoice_amount: number) =>
      ({ id, shipment_id: null, status: 'pending', invoice_currency, invoice_amount, invoice_date: '2026-09-01' })
    h.results.brc_firc_records = { data: [rec('a', 'USD', 18000), rec('b', 'EUR', 42500)], error: null }
    render(<ExporterHome {...props()} />)
    expect(await within(money()).findByText('₹1,500')).toBeInTheDocument()
    expect(within(cell('IGST refund pending')).getByText('Source: 1 claim')).toBeInTheDocument()
    expect(await within(money()).findByText('EUR 42,500')).toBeInTheDocument()
    expect(within(money()).getByText('USD 18,000')).toBeInTheDocument()
    expect(within(money()).getByText('Source: 1 invoice. Currencies are never added together.')).toBeInTheDocument()
    expect(within(money()).getByText('Source: 1 invoice')).toBeInTheDocument()
  })

  it('says how many open bills are past the notified window (R2)', async () => {
    showShipments(row({ date: '2027-01-15' }))
    render(<ExporterHome {...props()} />)
    expect(await within(money()).findByText(/^1 not covered: Not covered: no notified rate after/)).toBeInTheDocument()
  })

  describe('indicative estimate (moved from the Dashboard, FIX-27)', () => {
    const estimate = { amountInr: 1_125_000, turnoverMidpointInr: 150_000_000, ratePct: 0.75, hsCode: '72081000' }

    it('is a labelled secondary line with its basis, not the headline', async () => {
      showShipments(row())
      render(<ExporterHome {...props({ rodtepEstimate: estimate })} />)
      await within(money()).findByText('₹20,000')
      const line = within(money()).getByText(/indicative/i)
      expect(line.textContent).toContain('₹15 Cr')
      expect(line.textContent).toContain('₹11.25 L')
      expect(line).toHaveTextContent('0.75%')
      expect(line).toHaveTextContent('72081000')
      expect(line).not.toHaveTextContent(/product category/i)
      expect(line.closest('[data-part="value"]')).toBeNull()
    })


    it('shows the schedule note, or nothing', () => {
      render(<ExporterHome {...props({ rodtepEstimateNote: 'No RoDTEP rate on file for HS 99999999.' })} />)
      expect(within(money()).getByText('No RoDTEP rate on file for HS 99999999.')).toBeInTheDocument()
      cleanup()
      render(<ExporterHome {...props()} />)
      expect(within(money()).queryByText(/indicative/i)).toBeNull()
    })
  })
})

describe('first run (HOME-04, D-03)', () => {
  it.each(['free', 'pro'])('shows with no shipping bill on the %s plan; Import opens RoDTEP Recovery', async (plan) => {
    showShipments(row({ shipping_bill_no: null }))
    render(<ExporterHome {...props({ companyProfile: { companyName: 'Acme', plan } })} />)
    await waitFor(() => expect(firstRun()).toBeInTheDocument())
    await userEvent.click(within(firstRun()!).getByRole('button', { name: 'Import shipping bills' }))
    expect(onNavigate).toHaveBeenCalledWith('rodtep')
  })

  it('is absent while loading, on failure and with a bill on file', async () => {
    h.results.shipments = { data: null, error: { message: 'boom' } }
    render(<ExporterHome {...props()} />)
    expect(firstRun()).toBeNull()
    await within(money()).findAllByRole('button', { name: 'Retry loading' })
    expect(firstRun()).toBeNull()
    cleanup()
    showShipments(row())
    render(<ExporterHome {...props()} />)
    await within(money()).findByText('₹20,000')
    expect(firstRun()).toBeNull()
  })

  it('Skip for now hides it for the session, per company', async () => {
    render(<ExporterHome {...props()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Skip for now' }))
    expect(firstRun()).toBeNull()
    cleanup()
    render(<ExporterHome {...props()} />)
    await waitFor(() => expect(within(money()).getAllByText('No data yet')).toHaveLength(3))
    expect(firstRun()).toBeNull()
    cleanup()
    render(<ExporterHome {...props({ companyId: 'co-2' })} />)
    await waitFor(() => expect(firstRun()).toBeInTheDocument())
  })
})

const stages = () => screen.getByRole('region', { name: 'Shipments by stage' })

describe('Shipments by stage on the home', () => {
  it('shows each shipment with its stage, blocker and one next action', async () => {
    showShipments(row({ gate_status: 'approved', shipping_bill_no: null }))
    render(<ExporterHome {...props()} />)
    const button = await within(stages()).findByRole('button', { name: 'Create invoice' })
    expect(stages()).toHaveTextContent('Docs')
    expect(stages()).toHaveTextContent('No invoice')
    await userEvent.click(button)
    expect(onNavigate).toHaveBeenCalledWith('invoices')
  })

  it('loading shows a dash, never "No shipments yet."', () => {
    h.results.shipments = () => new Promise(() => {})
    render(<ExporterHome {...props()} />)
    expect(within(stages()).getByText('–')).toBeInTheDocument()
    expect(stages()).not.toHaveTextContent('No shipments yet.')
  })

  it('a failed read says so with Retry loading, not an empty account', async () => {
    h.results.shipments = { data: null, error: { message: 'boom' } }
    render(<ExporterHome {...props()} />)
    const retry = await within(stages()).findByRole('button', { name: 'Retry loading' })
    expect(stages()).toHaveTextContent("Couldn't load your shipments.")
    expect(stages()).not.toHaveTextContent('No shipments yet.')
    showShipments()
    await userEvent.click(retry)
    expect(await within(stages()).findByText('No shipments yet.')).toBeInTheDocument()
  })

  it('failed invoices never read as "No invoice"', async () => {
    showShipments(row({ gate_status: 'approved', shipping_bill_no: null }))
    h.results.invoices = { data: null, error: { message: 'boom' } }
    render(<ExporterHome {...props()} />)
    expect(await within(stages()).findByText(/Some stages may be missing/)).toBeInTheDocument()
    expect(stages()).not.toHaveTextContent('No invoice')
  })

  it('shows 10 rows and opens the Shipments list for the rest', async () => {
    showShipments(...gated(11))
    render(<ExporterHome {...props()} />)
    await userEvent.click(await within(stages()).findByRole('button', { name: 'Open Shipments' }))
    expect(onNavigate).toHaveBeenCalledWith('shipments')
    expect(within(stages()).getAllByRole('button', { name: 'Open shipment' })).toHaveLength(10)
  })
})

describe('section order (HOME-05)', () => {
  it('puts compliance context last, below the money and the next actions', () => {
    render(<ExporterHome {...props({ shipments: [{ id: 's1', name: 'Coils', product: 'steel', country: 'EU', status: 'pending' }] })} />)
    const names = ['Money waiting', 'Needs you today', 'Shipments by stage', 'Compliance context']
    const sections = names.map((name) => screen.getByRole('region', { name }))
    for (let i = 1; i < sections.length; i++) {
      expect(sections[i - 1].compareDocumentPosition(sections[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
    expect(within(sections[3]).getByText('Compliance risk')).toBeInTheDocument()
  })
})

describe('closed shipments on the home (Phase 9, D-14)', () => {
  it('are hidden until the Closed toggle, which shows only them', async () => {
    showShipments(row({ id: 'o', name: 'Open lot' }), row({ id: 'c', name: 'Shut lot', edpms_closed_on: '2026-12-01' }))
    render(<ExporterHome {...props()} />)
    await within(stages()).findAllByText('Open lot')
    expect(within(stages()).queryByText('Shut lot')).toBeNull()
    fireEvent.click(within(stages()).getByRole('button', { name: 'Closed' }))
    expect(within(stages()).getAllByText('Shut lot').length).toBeGreaterThan(0)
    expect(within(stages()).queryByText('Open lot')).toBeNull()
  })
})
