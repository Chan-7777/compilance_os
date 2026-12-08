// 06-08: the review strip on the three screens of the client view, and the
// exporter side reading no items when nobody reviewed anything.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { CLIENT, h, reset, seed, shipmentRow } from './test-supabase'

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./test-supabase')).supabase }))

import { ReviewPanel } from '@/components/review/ReviewPanel'
import { ClientView } from './ClientView'

const base = `/ca-dashboard/${CLIENT}`
const show = (path: string) => render(<ClientView path={path} onNavigatePath={() => {}} myRole="owner" myCompanyId="f1" />)

beforeEach(() => {
  reset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); sessionStorage.clear() })

function rows() {
  h.rows.invoices = [
    { id: 'linked', status: 'issued', invoice_number: 'INV-1', shipment_id: shipmentRow.id, company_id: CLIENT },
    { id: 'loose', status: 'issued', invoice_number: 'INV-2', shipment_id: null, company_id: CLIENT },
  ]
  h.rows.checklist_progress = [{ id: 'c1', country_code: 'EU', checked_items: [], product: 'steel' }]
}

describe('review in the client view', () => {
  it('shows the shipment items on the shipment page, and writes nothing', async () => {
    seed(); rows()
    show(`${base}/shipments/${shipmentRow.id}`)
    expect(await screen.findByText('Review: invoice INV-1 waits for your sign-off.')).toBeTruthy()
    expect(screen.getByText('Review: RoDTEP claim SB-1 waits for your sign-off.')).toBeTruthy()
    expect(screen.queryByText('Review: invoice INV-2 waits for your sign-off.')).toBeNull()
    expect(h.writes).toEqual([])
    expect(h.rpcs).not.toContain('ca_sign_off')
  })

  it('reviews unlinked invoices on Invoices and countries on Checklist', async () => {
    seed(); rows()
    show(`${base}/invoices`)
    expect(await screen.findByText('Review: invoice INV-2 waits for your sign-off.')).toBeTruthy()
    expect(screen.queryByText('Review: invoice INV-1 waits for your sign-off.')).toBeNull()
    cleanup()
    show(`${base}/checklist`)
    expect(await screen.findByText('Review: checklist for EU waits for your sign-off.')).toBeTruthy()
  })

  it.each([
    ['igst-tracker', 'igst_claims', 'IGST claim'],
    ['brc-firc', 'brc_firc_records', 'BRC'],
  ])('reviews unlinked records on %s', async (path, table, name) => {
    seed()
    const row = { company_id: CLIENT, shipping_bill_date: '2026-11-02', invoice_date: '2026-11-02', invoice_amount: 1, invoice_currency: 'USD', invoice_value: 1, igst_paid: 1, status: 'pending', refund_status: 'filed', document_type: 'brc' }
    h.rows[table] = [
      { ...row, id: 'linked', shipment_id: shipmentRow.id, shipping_bill_no: 'L-1', document_no: 'L-1' },
      { ...row, id: 'loose', shipment_id: null, shipping_bill_no: 'U-1', document_no: 'U-1' },
    ]
    show(`${base}/${path}`)
    expect(await screen.findByText(`Review: ${name} U-1 waits for your sign-off.`)).toBeTruthy()
    expect(screen.queryByText(`Review: ${name} L-1 waits for your sign-off.`)).toBeNull()
  })

  it('says review waits for wider access under the old scope', async () => {
    seed(1); rows()
    show(`${base}/shipments/${shipmentRow.id}`)
    expect(await screen.findByText('Review starts when Acme Exports approves wider access.')).toBeTruthy()
    expect(h.tables).not.toContain('ca_signoffs')
  })
})

describe('exporter side', () => {
  it('reads no items and shows nothing without review data', async () => {
    const { container } = render(<ReviewPanel companyId={CLIENT} side="exporter" pick={() => true} />)
    await vi.waitFor(() => expect(h.tables).toContain('ca_comments'))
    await new Promise(r => setTimeout(r, 0))
    expect(h.tables).toEqual(['ca_signoffs', 'ca_comments'])
    expect(container.innerHTML).toBe('')
  })

  it('shows a signed item', async () => {
    rows()
    h.rows.ca_signoffs = [{
      id: 's', ca_company_id: 'f1', ca_display_name: 'Rao & Co', item_type: 'invoice', item_id: 'loose',
      status: 'signed', comment: null, signed_at: '2026-12-01T00:00:00Z', changed_at: null, changed_by_name: null,
    }]
    render(<ReviewPanel companyId={CLIENT} side="exporter" pick={i => i.type === 'invoice'} />)
    expect(await screen.findByText(/^Signed off by Rao & Co/)).toBeTruthy()
  })
})
