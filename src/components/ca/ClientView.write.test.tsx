// 06-07: data entry in the client view (D-04, D-05, D-06, R8).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { CLIENT, h, link, reset, seed, shipmentRow } from './test-supabase'

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./test-supabase')).supabase }))

import { ClientView } from './ClientView'

const NOT_ALLOWED = 'The client has not allowed you to enter data.'
const VIEWER = 'Only a firm owner or admin can enter data.'

const claim = {
  id: 'g1', company_id: CLIENT, shipping_bill_no: 'SB-1', shipping_bill_date: '2026-09-01', port_code: 'INNSA1',
  invoice_no: 'INV-1', igst_paid: 1000, refund_status: 'pending', created_at: '2026-09-01',
}
const brc = {
  id: 'b1', company_id: CLIENT, record_type: 'brc', invoice_no: 'INV-1', invoice_date: '2026-09-01',
  invoice_amount: 1000, invoice_currency: 'USD', status: 'pending',
}
const licence = {
  id: 'a1', company_id: CLIENT, license_no: 'AA-9', issue_date: '2026-01-01', validity_date: '2027-06-01',
  hs_codes: [], import_obligation: 100, import_fulfilled: 0, export_obligation: 200, export_fulfilled: 0,
  duty_saved: 50, status: 'active',
}

function open(sub: string, { canWrite = true, role = 'owner', scope = 2, billingOn = false } = {}) {
  seed(scope)
  h.links = [link({ can_write: canWrite, scope_version: scope })]
  h.rows.igst_claims = [claim]
  h.rows.brc_firc_records = [brc]
  h.rows.aa_licenses = [licence]
  h.rows.shipments = [{ ...shipmentRow, rodtep_rate: 1.5, rodtep_match_type: 'exact' }]
  render(<ClientView path={`/ca-dashboard/${CLIENT}/${sub}`} onNavigatePath={() => {}} myRole={role} billingOn={billingOn} />)
}

const edit: Record<string, RegExp> = {
  'igst-tracker': /^Edit SB SB-1$/, 'brc-firc': /^Edit INV-1/, 'license-tracker': /^Edit AA-9$/,
}
const isLocked = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('disabled')

beforeEach(() => { reset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(cleanup)

describe.each(Object.keys(edit))('%s in the client view', (sub) => {
  it('allows Edit for a granted owner and has no Delete', async () => {
    open(sub)
    const button = (await screen.findAllByRole('button', { name: edit[sub] }))[0]
    expect(isLocked(button)).toBe(false)
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull()
    expect(screen.queryByText(NOT_ALLOWED)).toBeNull()
  })
  it.each([
    [{ canWrite: false }, NOT_ALLOWED],
    [{ role: 'viewer' }, VIEWER],
  ])('greys Edit with the reason (%o)', async (over, sentence) => {
    open(sub, over)
    const button = (await screen.findAllByRole('button', { name: edit[sub] }))[0]
    expect(isLocked(button)).toBe(true)
    expect(screen.getByText(sentence)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull()
  })
})

describe('saving', () => {
  it('shows not saved when the update returns no row', async () => {
    open('igst-tracker')
    fireEvent.click((await screen.findAllByRole('button', { name: edit['igst-tracker'] }))[0])
    h.rows.igst_claims = []
    fireEvent.click(screen.getByRole('button', { name: 'Save claim' }))
    expect(await screen.findByText(/Not saved\. You may not have permission\./)).toBeTruthy()
    expect(h.writes).toEqual(['update igst_claims'])
  })
})

describe('RoDTEP', () => {
  it('sets the claim status through ca_set_rodtep_claim only', async () => {
    open('rodtep')
    const button = (await screen.findAllByRole('button', { name: 'Mark SB SB-1 as credited' }))[0]
    expect(isLocked(button)).toBe(false)
    fireEvent.click(button)
    await waitFor(() => expect(h.rpcs).toContain('ca_set_rodtep_claim'))
    expect(h.writes).toEqual([])
  })
  it('stays read only without the grant', async () => {
    open('rodtep', { canWrite: false })
    const button = (await screen.findAllByRole('button', { name: 'Mark SB SB-1 as credited' }))[0]
    expect(isLocked(button)).toBe(true)
  })
})

describe('everything else stays read only with the grant (D-05)', () => {
  it.each(['invoices', 'shipments', 'dashboard'])('%s', async (sub) => {
    open(sub === 'dashboard' ? '' : sub)
    expect(await screen.findByText('You are viewing as their accountant. Read only.')).toBeTruthy()
  })
})

describe('Entered by on rows (D-07)', () => {
  it.each([
    ['igst-tracker', 'g1'], ['brc-firc', 'b1'], ['license-tracker', 'a1'], ['rodtep', '11111111-1111-1111-1111-111111111111'],
  ])('%s', async (sub, rowId) => {
    h.rows.ca_change_log = [{
      id: 'c1', row_id: rowId, ca_display_name: 'Rao & Co', op: 'UPDATE', old: {}, new: {}, at: '2026-12-08T10:00:00',
    }]
    open(sub)
    expect((await screen.findAllByText('Entered by Rao & Co, 8 Dec 2026')).length).toBeGreaterThan(0)
  })
})

describe('Add shipment for the client (07-07)', () => {
  const add = () => screen.queryByRole('button', { name: 'Add shipment' })

  it('shows a permitted owner the button and its cost to the firm', async () => {
    open('shipments', { billingOn: true })
    await screen.findByText('Steel coils')
    expect(isLocked(add()!)).toBe(false)
    expect(screen.getByText('Costs your firm 10 credits')).toBeTruthy()
  })
  it('names no cost while nothing is charged', async () => {
    open('shipments')
    await screen.findByText('Steel coils')
    expect(screen.queryByText(/Costs your firm/)).toBeNull()
  })
  it.each([[{ canWrite: false }], [{ role: 'viewer' }], [{ scope: 1 }]])('is not shown (%o)', async over => {
    open('shipments', over)
    await screen.findByText('Steel coils')
    expect(add()).toBeNull()
  })
})

describe('stage entry in the client view (Phase 9, D-16)', () => {
  it('shows the EGM editor enabled with the grant', async () => {
    open(`shipments/${shipmentRow.id}`)
    fireEvent.click(await screen.findByRole('button', { name: /^Shipped/, expanded: false }))
    expect(screen.getByRole('button', { name: 'Save EGM' })).not.toHaveAttribute('aria-disabled', 'true')
  })
  it('shows no editor without the grant', async () => {
    open(`shipments/${shipmentRow.id}`, { canWrite: false })
    fireEvent.click(await screen.findByRole('button', { name: /^Shipped/, expanded: false }))
    expect(screen.queryByRole('button', { name: 'Save EGM' })).toBeNull()
  })
})
