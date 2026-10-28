// IGST, BRC/FIRC and Licence save and delete used to ignore the write's
// error: a failed save closed the form (the typed record was lost) and a
// failed delete looked like nothing happened. A failed write now shows a
// role="alert" error and keeps the form open or the row in place.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { results, writes } = vi.hoisted(() => ({
  // Keyed "table" for reads and "table:insert|update|delete" for writes.
  results: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as string[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let key = table
    let returning = false
    const b: Record<string, unknown> = {}
    for (const m of ['eq', 'in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.select = () => { if (key !== table) returning = true; return b }
    for (const op of ['insert', 'update', 'delete']) {
      b[op] = () => { key = `${table}:${op}`; writes.push(key); return b }
    }
    // Like PostgREST: a write returns rows only when .select() is chained;
    // by default that is the one row it touched.
    const fallback = () => ({ data: key === table ? [] : returning ? [{ id: 'x' }] : null, error: null })
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve(results[key] ?? fallback()).then(ok, fail)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(table),
      auth: { getUser: () => Promise.resolve({ data: { user: null }, error: null }) },
    },
  }
})

vi.mock('@/lib/api', () => ({
  fetchShipmentLineFigures: () => Promise.resolve(new Map()),
}))

import { IGSTTracker } from './IGSTTracker'
import { BRCFIRCTracker } from './BRCFIRCTracker'
import { LicenseTracker } from './LicenseTracker'

const failed = { data: null, error: { message: 'permission denied' } }
const ok = (rows: unknown[]) => ({ data: rows, error: null })

const igstRow = {
  id: 'c1', shipping_bill_no: 'SB-111', shipping_bill_date: '2026-08-01', port_code: 'INNSA1',
  hs_code: '72081000', invoice_value: 100000, igst_paid: 18000, arn_no: null,
  refund_status: 'filed', refund_amount: null, credited_date: null, notes: null, created_at: '2026-08-01',
}
const brcRow = {
  id: 'r1', document_type: 'BRC', document_no: 'BRC-222', invoice_no: 'INV-222', invoice_date: '2026-08-01',
  invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null, realized_currency: 'INR',
  realization_date: null, bank_name: null, ad_code: null, status: 'pending', notes: null, created_at: '2026-08-01',
}
const aaRow = {
  id: 'a1', license_no: 'AA-333', issue_date: '2026-01-01', validity_date: '2027-01-01', hs_codes: null,
  import_obligation: null, export_obligation: null, import_fulfilled: 0, export_fulfilled: 0,
  status: 'active', notes: null, created_at: '2026-01-01',
}
const epcgRow = {
  id: 'e1', license_no: 'EPCG-444', issue_date: '2026-01-01', validity_date: '2032-01-01', duty_saved: 10000,
  export_obligation: 60000, export_fulfilled: 0, obligation_period_years: 6, status: 'active', notes: null,
  created_at: '2026-01-01',
}

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  writes.length = 0
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => vi.restoreAllMocks())

async function editAndSave(rowText: string, saveLabel: RegExp) {
  await screen.findByText(rowText)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.click(screen.getByRole('button', { name: saveLabel }))
}

async function deleteRow(rowText: string) {
  await screen.findByText(rowText)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
}

describe('IGSTTracker writes', () => {
  it('a failed save shows an error and keeps the form open', async () => {
    results.igst_claims = ok([igstRow])
    results['igst_claims:update'] = failed
    render(<IGSTTracker companyId="co-1" />)
    await editAndSave('SB-111', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    expect(screen.getByText('Edit Claim')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()
  })

  it('a successful save still closes the form', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await editAndSave('SB-111', /save changes/i)
    await waitFor(() => expect(screen.queryByText('Edit Claim')).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failed delete shows an error and keeps the row', async () => {
    results.igst_claims = ok([igstRow])
    results['igst_claims:delete'] = failed
    render(<IGSTTracker companyId="co-1" />)
    await deleteRow('SB-111')
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not delete/i)
    expect(screen.getByText('SB-111')).toBeInTheDocument()
  })
})

describe('BRCFIRCTracker writes', () => {
  it('a failed save shows an error and keeps the form open', async () => {
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:update'] = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    await editAndSave('INV-222', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    expect(screen.getByText('Edit Record')).toBeInTheDocument()
  })

  it('a failed delete shows an error and keeps the row', async () => {
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:delete'] = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    await deleteRow('INV-222')
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not delete/i)
    expect(screen.getByText('INV-222')).toBeInTheDocument()
  })
})

describe('LicenseTracker writes', () => {
  it('a failed AA save shows an error and keeps the form open', async () => {
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:update'] = failed
    render(<LicenseTracker companyId="co-1" />)
    await editAndSave('AA-333', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()
  })

  it('a failed AA delete shows an error and keeps the row', async () => {
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:delete'] = failed
    render(<LicenseTracker companyId="co-1" />)
    await deleteRow('AA-333')
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not delete/i)
    expect(screen.getByText('AA-333')).toBeInTheDocument()
  })

  it('a failed EPCG save shows an error and keeps the form open', async () => {
    results.epcg_licenses = ok([epcgRow])
    results['epcg_licenses:update'] = failed
    render(<LicenseTracker companyId="co-1" />)
    fireEvent.click(screen.getByRole('button', { name: /epcg licenses/i }))
    await editAndSave('EPCG-444', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled()
  })

  it('a failed EPCG delete shows an error and keeps the row', async () => {
    results.epcg_licenses = ok([epcgRow])
    results['epcg_licenses:delete'] = failed
    render(<LicenseTracker companyId="co-1" />)
    fireEvent.click(screen.getByRole('button', { name: /epcg licenses/i }))
    await deleteRow('EPCG-444')
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not delete/i)
    expect(screen.getByText('EPCG-444')).toBeInTheDocument()
  })
})

// An update or delete that RLS filters out is not an error: PostgREST
// answers 200 with no rows. Each write chains .select() and treats 0 rows
// as a failure.
describe('writes that touch no row', () => {
  const none = ok([])

  it('IGST: a 0-row update keeps the form open with an error', async () => {
    results.igst_claims = ok([igstRow])
    results['igst_claims:update'] = none
    render(<IGSTTracker companyId="co-1" />)
    await editAndSave('SB-111', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    expect(screen.getByText('Edit Claim')).toBeInTheDocument()
  })

  it('IGST: a 0-row delete shows an error and keeps the row', async () => {
    results.igst_claims = ok([igstRow])
    results['igst_claims:delete'] = none
    render(<IGSTTracker companyId="co-1" />)
    await deleteRow('SB-111')
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not delete/i)
    expect(screen.getByText('SB-111')).toBeInTheDocument()
  })

  it('BRC: a 0-row update keeps the form open with an error', async () => {
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:update'] = none
    render(<BRCFIRCTracker companyId="co-1" />)
    await editAndSave('INV-222', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    expect(screen.getByText('Edit Record')).toBeInTheDocument()
  })

  it('BRC: a 0-row delete shows an error and keeps the row', async () => {
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:delete'] = none
    render(<BRCFIRCTracker companyId="co-1" />)
    await deleteRow('INV-222')
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not delete/i)
  })

  it('AA: a 0-row update and a 0-row delete both show an error', async () => {
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:update'] = none
    results['aa_licenses:delete'] = none
    render(<LicenseTracker companyId="co-1" />)
    await editAndSave('AA-333', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/could not delete/i)).toBeInTheDocument()
  })

  it('EPCG: a 0-row update and a 0-row delete both show an error', async () => {
    results.epcg_licenses = ok([epcgRow])
    results['epcg_licenses:update'] = none
    results['epcg_licenses:delete'] = none
    render(<LicenseTracker companyId="co-1" />)
    fireEvent.click(screen.getByRole('button', { name: /epcg licenses/i }))
    await editAndSave('EPCG-444', /save changes/i)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save/i)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/could not delete/i)).toBeInTheDocument()
  })

  it('a delete that removes its row still succeeds without an error', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await deleteRow('SB-111')
    await waitFor(() => expect(writes).toContain('igst_claims:delete'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

// The top bar owns the page's only h1 (FIX-05). A tracker names itself with an
// h2 so a page never carries two level-1 headings.
describe('tracker headings: one h1 per page', () => {
  const pages: Array<[string, (id: string | null) => React.ReactElement, RegExp]> = [
    ['BRCFIRCTracker', id => <BRCFIRCTracker companyId={id} />, /BRC \/ FIRC Tracker/],
    ['IGSTTracker', id => <IGSTTracker companyId={id} />, /IGST Refund Tracker/],
    ['LicenseTracker', id => <LicenseTracker companyId={id} />, /License Tracker/],
  ]

  it.each(pages)('%s with a company has no h1 and one h2 with its name', async (_n, make, name) => {
    render(make('co-1'))
    expect(await screen.findByRole('heading', { level: 2, name })).toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0)
  })

  it.each(pages)('%s without a company has no h1 and one h2 with its name', (_n, make, name) => {
    render(make(null))
    expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0)
  })
})
