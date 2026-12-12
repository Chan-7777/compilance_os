// IGST, BRC/FIRC and Licence save and delete used to ignore the write's
// error: a failed save closed the form (the typed record was lost) and a
// failed delete looked like nothing happened. A failed write now shows a
// role="alert" error and keeps the form open or the row in place.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'

const { results, writes, held, reads, payloads, eqs, selects } = vi.hoisted(() => ({
  // Keyed "table" for reads and "table:insert|update|delete" for writes.
  results: {} as Record<string, { data: unknown; error: unknown }>,
  writes: [] as string[],
  // A key listed here does not answer until its promise resolves, so a test
  // can look at the screen while a load is still in flight.
  held: {} as Record<string, Promise<void>>,
  // One entry per read of a table (not per write), to count loads and Retries.
  reads: [] as string[],
  // What each write was given, and the id filters chained after a write.
  payloads: [] as { key: string; payload: Record<string, unknown> }[],
  eqs: [] as { key: string; col: string; val: unknown }[],
  // The column list of each select, so a test can see what a screen asked for.
  selects: [] as { table: string; cols: unknown }[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let key = table
    let returning = false
    const b: Record<string, unknown> = {}
    for (const m of ['in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.eq = (col: string, val: unknown) => { eqs.push({ key, col, val }); return b }
    b.select = (cols?: unknown) => { selects.push({ table, cols }); if (key !== table) returning = true; return b }
    for (const op of ['insert', 'update', 'delete']) {
      b[op] = (payload?: Record<string, unknown>) => {
        key = `${table}:${op}`
        writes.push(key)
        payloads.push({ key, payload: payload ?? {} })
        return b
      }
    }
    // Like PostgREST: a write returns rows only when .select() is chained;
    // by default that is the one row it touched.
    const fallback = () => ({ data: key === table ? [] : returning ? [{ id: 'x' }] : null, error: null })
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
      if (key === table) reads.push(table)
      const gate = held[key] ?? Promise.resolve()
      return gate.then(() => results[key] ?? fallback()).then(ok, fail)
    }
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
  id: 'r1', shipment_id: null, document_type: 'brc', document_no: 'BRC-222', invoice_no: 'INV-222',
  invoice_date: '2026-08-01', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
  realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending',
  notes: null, ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-08-01',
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
  reads.length = 0
  payloads.length = 0
  eqs.length = 0
  selects.length = 0
  for (const k of Object.keys(held)) delete held[k]
  // No screen asks with the native dialog any more. The spy is a tripwire: it answers
  // "cancel", so a screen that still called it would fail its test, and the delete
  // tests assert it was never called.
  vi.spyOn(window, 'confirm').mockReturnValue(false)
  // The BRC / FIRC view reads the window width. vi.restoreAllMocks below also
  // wipes the matchMedia stub from the test setup, so each test sets its own.
  setViewport(1280)
})
afterEach(() => {
  // Unmount first, while the matchMedia stub still answers: a passive effect that runs
  // after restoreAllMocks wipes the stub would throw in useMobile.
  cleanup()
  vi.restoreAllMocks()
  resetViewport()
})

// AA & EPCG runs on the ds screen: its row actions carry the licence number, and a
// delete asks first in a dialog, and both forms are the ds FormPanel saving with 'Save licence'.
const SAVE_LICENCE = 'Save licence'
const openEpcgTab = () => fireEvent.click(screen.getByRole('tab', { name: 'EPCG licences' }))

async function editLicenceAndSave(licenseNo: string) {
  await screen.findByText(licenseNo)
  fireEvent.click(screen.getByRole('button', { name: `Edit ${licenseNo}` }))
  fireEvent.click(screen.getByRole('button', { name: SAVE_LICENCE }))
}

async function askToDeleteLicence(licenseNo: string, kind: 'AA' | 'EPCG') {
  await screen.findByText(licenseNo)
  fireEvent.click(screen.getByRole('button', { name: `Delete ${licenseNo}` }))
  return screen.findByRole('dialog', { name: `Delete this ${kind} licence?` })
}

async function deleteLicenceRow(licenseNo: string, kind: 'AA' | 'EPCG') {
  const dialog = await askToDeleteLicence(licenseNo, kind)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete licence' }))
}

// IGST Refunds runs on the ds screen: its row actions carry the bill's name, and a
// delete asks first in a dialog.
async function editIgstAndSave(billNo: string) {
  await screen.findByText(billNo)
  fireEvent.click(screen.getByRole('button', { name: `Edit SB ${billNo}` }))
  fireEvent.click(screen.getByRole('button', { name: 'Save claim' }))
}

async function askToDeleteIgst(billNo: string) {
  await screen.findByText(billNo)
  fireEvent.click(screen.getByRole('button', { name: `Delete SB ${billNo}` }))
  return screen.findByRole('dialog', { name: 'Delete this claim?' })
}

async function deleteIgstRow(billNo: string) {
  const dialog = await askToDeleteIgst(billNo)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete claim' }))
}

// BRC / FIRC runs on the ds view: its row actions carry the record's name, the
// form saves with "Save record", and a delete asks first in a dialog.
async function editBrcAndSave(rowText: string) {
  await screen.findByText(rowText)
  fireEvent.click(screen.getByRole('button', { name: `Edit ${rowText}` }))
  fireEvent.click(screen.getByRole('button', { name: 'Save record' }))
}

async function askToDeleteBrc(rowText: string) {
  await screen.findByText(rowText)
  fireEvent.click(screen.getByRole('button', { name: `Delete ${rowText}` }))
  return screen.findByRole('dialog', { name: 'Delete this record?' })
}

async function deleteBrcRow(rowText: string) {
  await askToDeleteBrc(rowText)
  fireEvent.click(screen.getByRole('button', { name: 'Delete record' }))
}

// "Today" is fixed so no deadline badge depends on the day the suite runs.
function fixedDay() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-09T09:00:00Z'))
  })
  afterEach(() => { vi.useRealTimers() })
}

describe('IGSTTracker writes', () => {
  it('a failed save keeps the form open with every typed value and offers Retry saving', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = ok([igstRow])
    results['igst_claims:update'] = failed
    render(<IGSTTracker companyId="co-1" />)
    await editIgstAndSave('SB-111')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit IGST claim' })).toBeInTheDocument()
    expect(screen.getByLabelText('Shipping bill no')).toHaveValue('SB-111')
    expect(screen.getByLabelText('IGST paid (₹)')).toHaveValue(18000)
    expect(screen.getByLabelText('Shipping bill date')).toHaveValue('01/08/2026')
    // The database's own words stay in the console (T-02.2-11).
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('Retry saving repeats the write and, once it works, closes the form and reloads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = ok([igstRow])
    results['igst_claims:update'] = failed
    render(<IGSTTracker companyId="co-1" />)
    await editIgstAndSave('SB-111')
    await screen.findByRole('alert')
    delete results['igst_claims:update']
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit IGST claim' })).toBeNull())
    expect(writes.filter(w => w === 'igst_claims:update')).toHaveLength(2)
    expect(readsOf('igst_claims')).toBe(2)
  })

  it('a successful edit updates that claim by id, closes the form and reloads the list', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await editIgstAndSave('SB-111')
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit IGST claim' })).toBeNull())
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
    expect(eqs).toContainEqual({ key: 'igst_claims:update', col: 'id', val: 'c1' })
    expect(payloads.find(w => w.key === 'igst_claims:update')!.payload).toMatchObject({
      company_id: 'co-1', shipment_id: null, shipping_bill_no: 'SB-111', shipping_bill_date: '2026-08-01',
      port_code: 'INNSA1', hs_code: '72081000', invoice_value: 100000, igst_paid: 18000, arn_no: null,
      refund_status: 'filed', refund_amount: null, credited_date: null, notes: null,
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failed delete shows the fixed message and keeps the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = ok([igstRow])
    results['igst_claims:delete'] = failed
    render(<IGSTTracker companyId="co-1" />)
    await deleteIgstRow('SB-111')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete this claim. It is still saved; try again.')
    expect(screen.getByText('SB-111')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('a delete asks first in the ds dialog, deletes by id, and reloads; window.confirm is never used', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    const dialog = await askToDeleteIgst('SB-111')
    expect(dialog).toHaveTextContent("This removes SB SB-111 from your IGST list. It can't be undone.")
    expect(writes).not.toContain('igst_claims:delete')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete claim' }))
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
    expect(eqs).toContainEqual({ key: 'igst_claims:delete', col: 'id', val: 'c1' })
    expect(window.confirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Keep claim writes nothing', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    const dialog = await askToDeleteIgst('SB-111')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep claim' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes).toHaveLength(0)
    expect(window.confirm).not.toHaveBeenCalled()
    expect(screen.getByText('SB-111')).toBeInTheDocument()
  })

  it('a double click on Delete claim deletes once', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    const dialog = await askToDeleteIgst('SB-111')
    const confirm = within(dialog).getByRole('button', { name: 'Delete claim' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
    expect(writes.filter(w => w === 'igst_claims:delete')).toHaveLength(1)
  })
})

// The IGST add / edit form is the ds FormPanel: dd/mm/yyyy date fields, sentence-case
// labels, 'Save claim' / 'Discard changes', and a failed save that keeps what was typed.
describe('IGST claim form', () => {
  // Opens the form once the claims have loaded, so no read answers after the test has ended.
  const addClaim = async (user: ReturnType<typeof userEvent.setup>) => {
    await waitFor(() => expect(statValue('Total IGST paid')).not.toBe('–'))
    await user.click(screen.getAllByRole('button', { name: 'Add IGST claim' })[0])
  }
  const panelHeading = (name: string) => screen.getByRole('heading', { level: 2, name })

  it('Add IGST claim opens the panel with focus on its heading and all twelve fields', async () => {
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    expect(panelHeading('Add IGST claim')).toHaveFocus()
    for (const label of [
      'Linked shipment', 'Shipping bill no', 'Shipping bill date', 'Port code', 'HS code', 'Invoice value (₹)',
      'IGST paid (₹)', 'ARN no (GST portal)', 'Status', 'Refund amount (₹)', 'Credited date', 'Notes',
    ]) {
      expect(screen.getByLabelText(label), label).toBeInTheDocument()
    }
    const status = screen.getByLabelText('Status') as HTMLSelectElement
    expect(Array.from(status.options).map(o => o.value)).toEqual([
      'filed', 'under_processing', 'sanctioned', 'credited', 'deficiency_memo',
    ])
    expect(status.value).toBe('filed')
  })

  it('a new claim inserts the typed values, dates as ISO, plus company_id, closes the form and reloads', async () => {
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await user.type(screen.getByLabelText('Shipping bill no'), '1234567')
    await user.type(screen.getByLabelText('Shipping bill date'), '10/08/2026')
    await user.type(screen.getByLabelText('Port code'), 'INMUN1')
    await user.type(screen.getByLabelText('HS code'), '72081000')
    await user.type(screen.getByLabelText('Invoice value (₹)'), '100000')
    await user.type(screen.getByLabelText('IGST paid (₹)'), '18000')
    await user.type(screen.getByLabelText('ARN no (GST portal)'), 'AA0000000000001')
    await user.selectOptions(screen.getByLabelText('Status'), 'credited')
    await user.type(screen.getByLabelText('Refund amount (₹)'), '17500')
    await user.type(screen.getByLabelText('Credited date'), '20/09/2026')
    await user.type(screen.getByLabelText('Notes'), 'checked')
    await user.click(screen.getByRole('button', { name: 'Save claim' }))
    await waitFor(() => expect(writes).toContain('igst_claims:insert'))
    expect(payloads.find(w => w.key === 'igst_claims:insert')!.payload).toEqual({
      company_id: 'co-1', shipment_id: null, shipping_bill_no: '1234567', shipping_bill_date: '2026-08-10',
      port_code: 'INMUN1', hs_code: '72081000', invoice_value: 100000, igst_paid: 18000, arn_no: 'AA0000000000001',
      refund_status: 'credited', refund_amount: 17500, credited_date: '2026-09-20', notes: 'checked',
      updated_at: expect.any(String),
    })
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Add IGST claim' })).toBeNull())
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
  })

  it('Edit SB opens the panel titled Edit IGST claim, filled with that claim, with focus on the heading', async () => {
    results.igst_claims = ok([{ ...igstRow, arn_no: 'AA1', refund_status: 'credited', refund_amount: 17500, credited_date: '2026-09-20', notes: 'n' }])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    fireEvent.click(screen.getByRole('button', { name: 'Edit SB SB-111' }))
    expect(panelHeading('Edit IGST claim')).toHaveFocus()
    expect(screen.getByLabelText('Shipping bill no')).toHaveValue('SB-111')
    expect(screen.getByLabelText('Shipping bill date')).toHaveValue('01/08/2026')
    expect(screen.getByLabelText('Port code')).toHaveValue('INNSA1')
    expect(screen.getByLabelText('HS code')).toHaveValue('72081000')
    expect(screen.getByLabelText('Invoice value (₹)')).toHaveValue(100000)
    expect(screen.getByLabelText('IGST paid (₹)')).toHaveValue(18000)
    expect(screen.getByLabelText('ARN no (GST portal)')).toHaveValue('AA1')
    expect(screen.getByLabelText('Status')).toHaveValue('credited')
    expect(screen.getByLabelText('Refund amount (₹)')).toHaveValue(17500)
    expect(screen.getByLabelText('Credited date')).toHaveValue('20/09/2026')
    expect(screen.getByLabelText('Notes')).toHaveValue('n')
  })

  it('a half-typed date blocks Save, shows the format error and writes nothing', async () => {
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await user.type(screen.getByLabelText('Shipping bill no'), '1234567')
    await user.type(screen.getByLabelText('IGST paid (₹)'), '18000')
    await user.type(screen.getByLabelText('Shipping bill date'), '10/08/20')
    await user.click(screen.getByRole('button', { name: 'Save claim' }))
    expect(await screen.findByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    expect(writes).toHaveLength(0)
    expect(screen.getByLabelText('Shipping bill date')).toHaveFocus()
  })

  it('missing required values show the fixed message in the form and write nothing', async () => {
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await user.click(screen.getByRole('button', { name: 'Save claim' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Shipping bill no, date and IGST paid are required.')
    expect(writes).toHaveLength(0)
    expect(panelHeading('Add IGST claim')).toBeInTheDocument()
  })

  it('Discard changes closes the panel without a write', async () => {
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await user.type(screen.getByLabelText('Shipping bill no'), '1234567')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.queryByRole('heading', { level: 2, name: 'Add IGST claim' })).toBeNull()
    expect(writes).toHaveLength(0)
  })

  it('a double click on Save claim writes once', async () => {
    const user = userEvent.setup()
    const release = hold('igst_claims:insert')
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    await user.type(screen.getByLabelText('Shipping bill no'), '1234567')
    await user.type(screen.getByLabelText('Shipping bill date'), '10/08/2026')
    await user.type(screen.getByLabelText('IGST paid (₹)'), '18000')
    const save = screen.getByRole('button', { name: 'Save claim' })
    fireEvent.click(save)
    fireEvent.click(save)
    release()
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
    expect(writes.filter(w => w === 'igst_claims:insert')).toHaveLength(1)
  })

  it('deleting the claim that is open in the form closes the form', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    fireEvent.click(screen.getByRole('button', { name: 'Edit SB SB-111' }))
    expect(panelHeading('Edit IGST claim')).toBeInTheDocument()
    await deleteIgstRow('SB-111')
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit IGST claim' })).toBeNull())
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
  })

  it('at 390px the form is a dialog named Add IGST claim', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<IGSTTracker companyId="co-1" />)
    await addClaim(user)
    expect(await screen.findByRole('dialog', { name: 'Add IGST claim' })).toBeInTheDocument()
    expect(screen.getByLabelText('Shipping bill no')).toBeInTheDocument()
  })
})

describe('BRCFIRCTracker writes', () => {
  fixedDay()

  it('a new record inserts the typed values plus company_id, closes the form and reloads the list', async () => {
    const user = userEvent.setup()
    render(<BRCFIRCTracker companyId="co-1" />)
    await user.click((await screen.findAllByRole('button', { name: 'Add BRC / FIRC record' }))[0])
    await user.type(screen.getByLabelText('Invoice date'), '01/08/2026')
    await user.type(screen.getByLabelText('Invoice amount'), '5000')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() => expect(writes).toContain('brc_firc_records:insert'))
    expect(payloads.find(w => w.key === 'brc_firc_records:insert')!.payload).toEqual({
      company_id: 'co-1', shipment_id: null, invoice_id: null, document_type: 'brc', document_no: null,
      invoice_date: '2026-08-01', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
      realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending',
      notes: null, ad_extended_due_date: null, ad_confirmed_due_date: null,
    })
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Add BRC / FIRC record' })).toBeNull())
    await waitFor(() => expect(readsOf('brc_firc_records')).toBe(2))
  })

  it('reads the linked invoice number, date, currency and line amounts with the list, and shows the number', async () => {
    results.brc_firc_records = ok([{
      ...brcRow, id: 'r9', invoice_no: null, document_no: null, invoice_id: 'inv-9',
      invoice: { invoice_number: 'INV-LINKED-9', invoice_date: '2026-08-01', currency: 'USD', invoice_line_items: [{ amount: 5000 }] },
    }])
    render(<BRCFIRCTracker companyId="co-1" />)
    expect(await screen.findByText('INV-LINKED-9')).toBeInTheDocument()
    const list = selects.find(s => s.table === 'brc_firc_records')!
    expect(String(list.cols)).toContain('invoice:invoices')
    expect(String(list.cols)).toMatch(/invoice_number/)
    expect(String(list.cols)).toMatch(/invoice_line_items/)
  })

  it('picks an invoice from the chosen shipment and saves its id', async () => {
    const user = userEvent.setup()
    results.shipments = ok([{
      id: 'shp-1', name: 'Shipment one', date: '2026-08-01', date_source: 'entered', shipping_bill_no: null,
      hs_code: null, shipment_value: null, value_currency: null,
    }])
    results.invoices = ok([{
      id: 'inv-1', kind: 'commercial', status: 'issued', invoice_number: 'INV-77', invoice_date: '2026-08-02',
      currency: 'USD', shipment_id: 'shp-1',
    }])
    results.invoice_line_items = ok([{ invoice_id: 'inv-1', line_no: 1, amount: 2500 }])
    render(<BRCFIRCTracker companyId="co-1" />)
    await user.click((await screen.findAllByRole('button', { name: 'Add BRC / FIRC record' }))[0])
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-1')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Linked invoice' }), 'inv-1')
    await user.type(screen.getByLabelText('Invoice date'), '02/08/2026')
    await user.type(screen.getByLabelText('Invoice amount'), '2500')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() => expect(writes).toContain('brc_firc_records:insert'))
    expect(payloads.find(w => w.key === 'brc_firc_records:insert')!.payload).toMatchObject({
      company_id: 'co-1', shipment_id: 'shp-1', invoice_id: 'inv-1',
    })
    expect(eqs).toContainEqual({ key: 'invoices', col: 'shipment_id', val: 'shp-1' })
  })

  it('an edit updates that record by id, closes the form and reloads the list', async () => {
    results.brc_firc_records = ok([brcRow])
    render(<BRCFIRCTracker companyId="co-1" />)
    await editBrcAndSave('INV-222')
    await waitFor(() => expect(readsOf('brc_firc_records')).toBe(2))
    expect(eqs).toContainEqual({ key: 'brc_firc_records:update', col: 'id', val: 'r1' })
    expect(payloads.find(w => w.key === 'brc_firc_records:update')!.payload).toMatchObject({
      company_id: 'co-1', invoice_date: '2026-08-01', invoice_amount: 5000,
    })
    // An older typed invoice no is read-only: an edit never writes it (D-04).
    expect(payloads.find(w => w.key === 'brc_firc_records:update')!.payload).not.toHaveProperty('invoice_no')
    expect(screen.queryByRole('heading', { level: 2, name: 'Edit BRC / FIRC record' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failed save keeps the form open with every typed value and offers Retry saving', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:update'] = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    await editBrcAndSave('INV-222')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit BRC / FIRC record' })).toBeInTheDocument()
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(5000)
    expect(within(screen.getByRole('heading', { level: 2, name: 'Edit BRC / FIRC record' }).closest('section') as HTMLElement).getByText('Not linked')).toBeInTheDocument()
    // The database's own words stay in the console (T-02.1-21).
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('Retry saving repeats the write and, once it works, closes the form', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:update'] = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    await editBrcAndSave('INV-222')
    await screen.findByRole('alert')
    delete results['brc_firc_records:update']
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit BRC / FIRC record' })).toBeNull())
    expect(writes.filter(w => w === 'brc_firc_records:update')).toHaveLength(2)
    expect(readsOf('brc_firc_records')).toBe(2)
  })

  it('a failed delete shows the fixed message and keeps the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.brc_firc_records = ok([brcRow])
    results['brc_firc_records:delete'] = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    await deleteBrcRow('INV-222')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete this record. It is still saved; try again.')
    expect(screen.getByText('INV-222')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('a delete asks first in the ds dialog, deletes by id, and reloads; window.confirm is never used', async () => {
    results.brc_firc_records = ok([brcRow])
    render(<BRCFIRCTracker companyId="co-1" />)
    const dialog = await askToDeleteBrc('INV-222')
    expect(dialog).toHaveTextContent("This removes INV-222 from your BRC / FIRC list. It can't be undone.")
    expect(writes).not.toContain('brc_firc_records:delete')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(readsOf('brc_firc_records')).toBe(2))
    expect(eqs).toContainEqual({ key: 'brc_firc_records:delete', col: 'id', val: 'r1' })
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('Keep record writes nothing', async () => {
    results.brc_firc_records = ok([brcRow])
    render(<BRCFIRCTracker companyId="co-1" />)
    const dialog = await askToDeleteBrc('INV-222')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep record' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes).toHaveLength(0)
    expect(window.confirm).not.toHaveBeenCalled()
    expect(screen.getByText('INV-222')).toBeInTheDocument()
  })
})

describe('LicenseTracker writes', () => {
  const DELETE_FAILED = 'Could not delete this licence. It is still saved; try again.'

  it('a failed AA save keeps the form open with every typed value and offers Retry saving', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:update'] = failed
    render(<LicenseTracker companyId="co-1" />)
    await editLicenceAndSave('AA-333')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit AA licence' })).toBeInTheDocument()
    expect(screen.getByLabelText('Licence no')).toHaveValue('AA-333')
    expect(screen.getByLabelText('Issue date')).toHaveValue('01/01/2026')
    expect(screen.getByLabelText('Validity date')).toHaveValue('01/01/2027')
    // The database's own words stay in the console (T-02.2-11).
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('Retry saving repeats the AA write and, once it works, closes the form and reloads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:update'] = failed
    render(<LicenseTracker companyId="co-1" />)
    await editLicenceAndSave('AA-333')
    await screen.findByRole('alert')
    delete results['aa_licenses:update']
    fireEvent.click(screen.getByRole('button', { name: 'Retry saving' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit AA licence' })).toBeNull())
    expect(writes.filter(w => w === 'aa_licenses:update')).toHaveLength(2)
    expect(readsOf('aa_licenses')).toBe(2)
  })

  it('a successful AA edit updates that licence by id with its payload, closes the form and reloads', async () => {
    results.aa_licenses = ok([aaRow])
    render(<LicenseTracker companyId="co-1" />)
    await editLicenceAndSave('AA-333')
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit AA licence' })).toBeNull())
    await waitFor(() => expect(readsOf('aa_licenses')).toBe(2))
    expect(eqs).toContainEqual({ key: 'aa_licenses:update', col: 'id', val: 'a1' })
    expect(payloads.find(w => w.key === 'aa_licenses:update')!.payload).toEqual({
      company_id: 'co-1', license_no: 'AA-333', issue_date: '2026-01-01', validity_date: '2027-01-01', hs_codes: null,
      import_obligation: null, export_obligation: null, import_fulfilled: 0, export_fulfilled: 0, status: 'active', notes: null,
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a failed AA delete shows the fixed message and keeps the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:delete'] = failed
    render(<LicenseTracker companyId="co-1" />)
    await deleteLicenceRow('AA-333', 'AA')
    expect(await screen.findByRole('alert')).toHaveTextContent(DELETE_FAILED)
    expect(screen.getByText('AA-333')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('a failed EPCG save keeps the form open with every typed value and offers Retry saving', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.epcg_licenses = ok([epcgRow])
    results['epcg_licenses:update'] = failed
    render(<LicenseTracker companyId="co-1" />)
    openEpcgTab()
    await editLicenceAndSave('EPCG-444')
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit EPCG licence' })).toBeInTheDocument()
    expect(screen.getByLabelText('Licence no')).toHaveValue('EPCG-444')
    expect(screen.getByLabelText('Duty saved (₹)')).toHaveValue(10000)
    expect(screen.getByLabelText('Validity / obligation end date')).toHaveValue('01/01/2032')
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it('a successful EPCG edit updates that licence by id with its payload, closes the form and reloads', async () => {
    results.epcg_licenses = ok([epcgRow])
    render(<LicenseTracker companyId="co-1" />)
    openEpcgTab()
    await editLicenceAndSave('EPCG-444')
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit EPCG licence' })).toBeNull())
    await waitFor(() => expect(readsOf('epcg_licenses')).toBe(2))
    expect(eqs).toContainEqual({ key: 'epcg_licenses:update', col: 'id', val: 'e1' })
    expect(payloads.find(w => w.key === 'epcg_licenses:update')!.payload).toEqual({
      company_id: 'co-1', license_no: 'EPCG-444', issue_date: '2026-01-01', validity_date: '2032-01-01', duty_saved: 10000,
      export_obligation: 60000, export_fulfilled: 0, obligation_period_years: 6, status: 'active', notes: null,
    })
  })

  it('a failed EPCG delete shows the fixed message and keeps the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.epcg_licenses = ok([epcgRow])
    results['epcg_licenses:delete'] = failed
    render(<LicenseTracker companyId="co-1" />)
    openEpcgTab()
    await deleteLicenceRow('EPCG-444', 'EPCG')
    expect(await screen.findByRole('alert')).toHaveTextContent(DELETE_FAILED)
    expect(screen.getByText('EPCG-444')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/permission denied/)
  })

  it.each([
    ['AA', 'aa_licenses', 'AA-333', 'a1', 'AA licences', () => aaRow],
    ['EPCG', 'epcg_licenses', 'EPCG-444', 'e1', 'EPCG licences', () => epcgRow],
  ] as const)('%s: a delete asks first in the ds dialog naming the licence, deletes by id and reloads; window.confirm is never used', async (kind, table, no, id, list, row) => {
    results[table] = ok([row()])
    render(<LicenseTracker companyId="co-1" />)
    if (kind === 'EPCG') openEpcgTab()
    const dialog = await askToDeleteLicence(no, kind)
    expect(dialog).toHaveTextContent(`This removes ${no} from your ${list}. It can't be undone.`)
    expect(writes).not.toContain(`${table}:delete`)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete licence' }))
    await waitFor(() => expect(readsOf(table)).toBe(2))
    expect(eqs).toContainEqual({ key: `${table}:delete`, col: 'id', val: id })
    expect(window.confirm).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['AA', 'aa_licenses', 'AA-333', () => aaRow],
    ['EPCG', 'epcg_licenses', 'EPCG-444', () => epcgRow],
  ] as const)('%s: Keep licence writes nothing', async (kind, table, no, row) => {
    results[table] = ok([row()])
    render(<LicenseTracker companyId="co-1" />)
    if (kind === 'EPCG') openEpcgTab()
    const dialog = await askToDeleteLicence(no, kind)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep licence' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes).toHaveLength(0)
    expect(window.confirm).not.toHaveBeenCalled()
    expect(screen.getByText(no)).toBeInTheDocument()
  })

  it('a double click on Delete licence deletes once', async () => {
    results.aa_licenses = ok([aaRow])
    render(<LicenseTracker companyId="co-1" />)
    const dialog = await askToDeleteLicence('AA-333', 'AA')
    const confirm = within(dialog).getByRole('button', { name: 'Delete licence' })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(readsOf('aa_licenses')).toBe(2))
    expect(writes.filter(w => w === 'aa_licenses:delete')).toHaveLength(1)
  })

  it('a delete removes the licence that was picked, not another one', async () => {
    results.aa_licenses = ok([aaRow, { ...aaRow, id: 'a2', license_no: 'AA-555' }])
    render(<LicenseTracker companyId="co-1" />)
    await deleteLicenceRow('AA-555', 'AA')
    await waitFor(() => expect(writes).toContain('aa_licenses:delete'))
    expect(eqs).toContainEqual({ key: 'aa_licenses:delete', col: 'id', val: 'a2' })
    expect(eqs).not.toContainEqual({ key: 'aa_licenses:delete', col: 'id', val: 'a1' })
  })
})

// The AA and EPCG add / edit forms are the ds FormPanel: dd/mm/yyyy date fields, sentence-case
// labels, 'Save licence' / 'Discard changes', and a failed save that keeps what was typed.
describe('AA licence form', () => {
  // Opens the form once the licences have loaded, so no read answers after the test has ended.
  const addLicence = async (user: ReturnType<typeof userEvent.setup>) => {
    await waitFor(() => expect(statValue('Active licences')).not.toBe('–'))
    await user.click(screen.getAllByRole('button', { name: 'Add AA licence' })[0])
  }
  const panelHeading = (name: string) => screen.getByRole('heading', { level: 2, name })

  it('a new licence inserts the typed values, dates as ISO, plus company_id, closes the form and reloads', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'AA/123')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Validity date'), '31/03/2027')
    await user.type(screen.getByLabelText('HS codes (comma-separated)'), '72081000, 72082000')
    await user.type(screen.getByLabelText('Import obligation (₹ CIF)'), '250000')
    await user.type(screen.getByLabelText('Export obligation (₹ FOB)'), '400000')
    await user.type(screen.getByLabelText('Import fulfilled (₹)'), '1000')
    await user.type(screen.getByLabelText('Export fulfilled (₹)'), '2000')
    await user.selectOptions(screen.getByLabelText('Status'), 'fulfilled')
    await user.type(screen.getByLabelText('Notes'), 'checked')
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    await waitFor(() => expect(writes).toContain('aa_licenses:insert'))
    expect(payloads.find(w => w.key === 'aa_licenses:insert')!.payload).toEqual({
      company_id: 'co-1', license_no: 'AA/123', issue_date: '2026-04-01', validity_date: '2027-03-31',
      hs_codes: ['72081000', '72082000'], import_obligation: 250000, export_obligation: 400000,
      import_fulfilled: 1000, export_fulfilled: 2000, status: 'fulfilled', notes: 'checked',
    })
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Add AA licence' })).toBeNull())
    await waitFor(() => expect(readsOf('aa_licenses')).toBe(2))
  })

  it('a half-typed date blocks Save, shows the format error and writes nothing', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'AA/123')
    await user.type(screen.getByLabelText('Validity date'), '31/03/2027')
    await user.type(screen.getByLabelText('Issue date'), '01/04/20')
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    expect(await screen.findByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    expect(writes).toHaveLength(0)
    expect(screen.getByLabelText('Issue date')).toHaveFocus()
  })

  it('missing required values show the fixed message in the form and write nothing', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Licence no, issue date and validity date are required.')
    expect(writes).toHaveLength(0)
    expect(panelHeading('Add AA licence')).toBeInTheDocument()
  })

  it('Discard changes closes the panel without a write', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'AA/123')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.queryByRole('heading', { level: 2, name: 'Add AA licence' })).toBeNull()
    expect(writes).toHaveLength(0)
  })

  it('a double click on Save licence writes once', async () => {
    const user = userEvent.setup()
    const release = hold('aa_licenses:insert')
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'AA/123')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Validity date'), '31/03/2027')
    const save = screen.getByRole('button', { name: 'Save licence' })
    fireEvent.click(save)
    fireEvent.click(save)
    release()
    await waitFor(() => expect(readsOf('aa_licenses')).toBe(2))
    expect(writes.filter(w => w === 'aa_licenses:insert')).toHaveLength(1)
  })

  it('deleting the licence that is open in the form closes the form', async () => {
    results.aa_licenses = ok([aaRow])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-333')
    fireEvent.click(screen.getByRole('button', { name: 'Edit AA-333' }))
    expect(panelHeading('Edit AA licence')).toBeInTheDocument()
    await deleteLicenceRow('AA-333', 'AA')
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit AA licence' })).toBeNull())
    await waitFor(() => expect(readsOf('aa_licenses')).toBe(2))
  })
})

describe('EPCG licence form', () => {
  const addLicence = async (user: ReturnType<typeof userEvent.setup>) => {
    openEpcgTab()
    await waitFor(() => expect(statValue('Active licences')).not.toBe('–'))
    await user.click(screen.getAllByRole('button', { name: 'Add EPCG licence' })[0])
  }
  const panelHeading = (name: string) => screen.getByRole('heading', { level: 2, name })

  it('a new licence inserts the typed values, the end date worked out from the issue date and the obligation period', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'EPCG/1')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Duty saved (₹)'), '100000')
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    await waitFor(() => expect(writes).toContain('epcg_licenses:insert'))
    expect(payloads.find(w => w.key === 'epcg_licenses:insert')!.payload).toEqual({
      company_id: 'co-1', license_no: 'EPCG/1', issue_date: '2026-04-01', validity_date: '2032-04-01',
      duty_saved: 100000, export_obligation: 600000, export_fulfilled: 0, obligation_period_years: 6,
      status: 'active', notes: null,
    })
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Add EPCG licence' })).toBeNull())
    await waitFor(() => expect(readsOf('epcg_licenses')).toBe(2))
  })

  it('a typed end date, export obligation, fulfilled amount, 12-year period and status are saved as typed', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'EPCG/2')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Validity / obligation end date'), '31/03/2030')
    await user.type(screen.getByLabelText('Duty saved (₹)'), '100000')
    await user.type(screen.getByLabelText('Export obligation (₹)'), '550000')
    await user.type(screen.getByLabelText('Export fulfilled to date (₹)'), '25000')
    await user.selectOptions(screen.getByLabelText('Obligation period (years)'), '12')
    await user.selectOptions(screen.getByLabelText('Status'), 'extended')
    await user.type(screen.getByLabelText('Notes'), 'checked')
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    await waitFor(() => expect(writes).toContain('epcg_licenses:insert'))
    expect(payloads.find(w => w.key === 'epcg_licenses:insert')!.payload).toEqual({
      company_id: 'co-1', license_no: 'EPCG/2', issue_date: '2026-04-01', validity_date: '2030-03-31',
      duty_saved: 100000, export_obligation: 550000, export_fulfilled: 25000, obligation_period_years: 12,
      status: 'extended', notes: 'checked',
    })
  })

  it('a 12-year period with no typed end date works the end date out from 12 years', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'EPCG/3')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Duty saved (₹)'), '100000')
    await user.selectOptions(screen.getByLabelText('Obligation period (years)'), '12')
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    await waitFor(() => expect(writes).toContain('epcg_licenses:insert'))
    expect(payloads.find(w => w.key === 'epcg_licenses:insert')!.payload).toMatchObject({
      validity_date: '2038-04-01', obligation_period_years: 12,
    })
  })

  it('a half-typed end date blocks Save, shows the format error and writes nothing', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'EPCG/1')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Duty saved (₹)'), '100000')
    await user.type(screen.getByLabelText('Validity / obligation end date'), '31/03/20')
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    expect(await screen.findByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    expect(writes).toHaveLength(0)
    expect(screen.getByLabelText('Validity / obligation end date')).toHaveFocus()
  })

  it('missing required values show the fixed message in the form and write nothing', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.click(screen.getByRole('button', { name: 'Save licence' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Licence no, issue date and duty saved are required.')
    expect(writes).toHaveLength(0)
    expect(panelHeading('Add EPCG licence')).toBeInTheDocument()
  })

  it('a double click on Save licence writes once', async () => {
    const user = userEvent.setup()
    const release = hold('epcg_licenses:insert')
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'EPCG/1')
    await user.type(screen.getByLabelText('Issue date'), '01/04/2026')
    await user.type(screen.getByLabelText('Duty saved (₹)'), '100000')
    const save = screen.getByRole('button', { name: 'Save licence' })
    fireEvent.click(save)
    fireEvent.click(save)
    release()
    await waitFor(() => expect(readsOf('epcg_licenses')).toBe(2))
    expect(writes.filter(w => w === 'epcg_licenses:insert')).toHaveLength(1)
  })

  it('Discard changes closes the panel without a write', async () => {
    const user = userEvent.setup()
    render(<LicenseTracker companyId="co-1" />)
    await addLicence(user)
    await user.type(screen.getByLabelText('Licence no'), 'EPCG/1')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.queryByRole('heading', { level: 2, name: 'Add EPCG licence' })).toBeNull()
    expect(writes).toHaveLength(0)
  })
})

// An update or delete that RLS filters out is not an error: PostgREST
// answers 200 with no rows. Each write chains .select() and treats 0 rows
// as a failure.
describe('writes that touch no row', () => {
  const none = ok([])

  it('IGST: a 0-row update keeps the form open and filled, with Retry saving', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = ok([igstRow])
    results['igst_claims:update'] = none
    render(<IGSTTracker companyId="co-1" />)
    await editIgstAndSave('SB-111')
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. You may not have permission.')
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit IGST claim' })).toBeInTheDocument()
    expect(screen.getByLabelText('IGST paid (₹)')).toHaveValue(18000)
    expect(readsOf('igst_claims')).toBe(1)
  })

  it('IGST: a 0-row delete shows the fixed message and keeps the row', async () => {
    results.igst_claims = ok([igstRow])
    results['igst_claims:delete'] = none
    render(<IGSTTracker companyId="co-1" />)
    await deleteIgstRow('SB-111')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete this claim. It is still saved; try again.')
    expect(screen.getByText('SB-111')).toBeInTheDocument()
    expect(readsOf('igst_claims')).toBe(1)
  })

  describe('BRC', () => {
    fixedDay()

    it('a 0-row update keeps the form open and filled, with Retry saving', async () => {
      results.brc_firc_records = ok([brcRow])
      results['brc_firc_records:update'] = none
      render(<BRCFIRCTracker companyId="co-1" />)
      await editBrcAndSave('INV-222')
      expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. You may not have permission.')
      expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 2, name: 'Edit BRC / FIRC record' })).toBeInTheDocument()
      expect(screen.getByLabelText('Invoice amount')).toHaveValue(5000)
      expect(readsOf('brc_firc_records')).toBe(1)
    })

    it('a 0-row delete shows the fixed message and keeps the row', async () => {
      results.brc_firc_records = ok([brcRow])
      results['brc_firc_records:delete'] = none
      render(<BRCFIRCTracker companyId="co-1" />)
      await deleteBrcRow('INV-222')
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete this record. It is still saved; try again.')
      expect(screen.getByText('INV-222')).toBeInTheDocument()
      expect(readsOf('brc_firc_records')).toBe(1)
    })
  })

  it('AA: a 0-row update keeps the form open with an error, a 0-row delete shows the fixed message and keeps the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results['aa_licenses:update'] = none
    results['aa_licenses:delete'] = none
    render(<LicenseTracker companyId="co-1" />)
    await editLicenceAndSave('AA-333')
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. You may not have permission.')
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit AA licence' })).toBeInTheDocument()
    expect(screen.getByLabelText('Licence no')).toHaveValue('AA-333')
    await deleteLicenceRow('AA-333', 'AA')
    expect(await screen.findByText('Could not delete this licence. It is still saved; try again.')).toBeInTheDocument()
    expect(screen.getByText('AA-333')).toBeInTheDocument()
    expect(readsOf('aa_licenses')).toBe(1)
  })

  it('EPCG: a 0-row update keeps the form open with an error, a 0-row delete shows the fixed message and keeps the row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.epcg_licenses = ok([epcgRow])
    results['epcg_licenses:update'] = none
    results['epcg_licenses:delete'] = none
    render(<LicenseTracker companyId="co-1" />)
    openEpcgTab()
    await editLicenceAndSave('EPCG-444')
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. You may not have permission.')
    expect(screen.getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Edit EPCG licence' })).toBeInTheDocument()
    expect(screen.getByLabelText('Duty saved (₹)')).toHaveValue(10000)
    await deleteLicenceRow('EPCG-444', 'EPCG')
    expect(await screen.findByText('Could not delete this licence. It is still saved; try again.')).toBeInTheDocument()
    expect(screen.getByText('EPCG-444')).toBeInTheDocument()
    expect(readsOf('epcg_licenses')).toBe(1)
  })

  it('a delete that removes its row still succeeds without an error', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await deleteIgstRow('SB-111')
    await waitFor(() => expect(writes).toContain('igst_claims:delete'))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

// A page never carries two level-1 headings. BRC / FIRC, IGST Refunds and AA & EPCG
// render the ds PageHeader (D-21): their page header is the one h1 and the top bar leaves
// its title out.
describe.each([
  ['BRC / FIRC', 'BRC \\/ FIRC', /BRC \/ FIRC Tracker/, (id: string | null) => <BRCFIRCTracker companyId={id} />],
  ['IGST Refunds', 'IGST Refunds', /IGST Refund Tracker/, (id: string | null) => <IGSTTracker companyId={id} />],
  ['AA & EPCG', 'AA & EPCG', /License Tracker/, (id: string | null) => <LicenseTracker companyId={id} />],
])('%s heading: the page header is the one h1 (D-21)', (title, pattern, oldTitle, make) => {
  it.each([['with a company', 'co-1'], ['without a company', null]])(`%s has one h1 named "${title}" and no old h2`, async (_n, id) => {
    render(make(id))
    const h1s = await screen.findAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent(new RegExp(`^${pattern}$`))
    expect(screen.queryByRole('heading', { level: 2, name: oldTitle })).toBeNull()
    // Let the load finish so no read answers after the test has ended.
    if (id) await screen.findByText(/^No (IGST claims|BRC \/ FIRC records|AA licences) yet$/)
  })
})

describe('IGST Refunds header (D-21, DS-05)', () => {
  const DESCRIPTION = 'Track each IGST refund from filing on the GST portal to credit in your bank.'

  it('shows the one-line description (90 characters or fewer) and one primary action, with a company', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    // Wait for the claims to load, so no read finishes after the test has ended.
    await screen.findByText('SB-111')
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
    expect(DESCRIPTION.length).toBeLessThanOrEqual(90)
    expect(screen.getAllByRole('button', { name: 'Add IGST claim' })).toHaveLength(1)
  })

  it('without a company shows the header and the sign-in note, and no action', () => {
    render(<IGSTTracker companyId={null} />)
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
    expect(screen.getByText('Sign in and complete your company profile to track IGST refunds.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add IGST claim' })).toBeNull()
    expect(reads).toHaveLength(0)
  })

  it('an empty list repeats the action as a secondary button next to the header one', async () => {
    results.igst_claims = ok([])
    render(<IGSTTracker companyId="co-1" />)
    expect(await screen.findByText('No IGST claims yet')).toBeInTheDocument()
    expect(screen.getByText('Add your shipping bills to track IGST refunds from the GST portal.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add IGST claim' })).toHaveLength(2)
  })
})

// A tracker must not show a default as a fact: while its data loads every stat
// card reads "–" (never "₹0", "0" or "none overdue"), and a failed load says so
// with a Retry button.
function hold(key: string) {
  let release = () => {}
  held[key] = new Promise<void>(r => { release = r })
  return release
}
const readsOf = (table: string) => reads.filter(t => t === table).length

const IGST_STATS = ['Total IGST paid', 'Pending refund', 'Sanctioned', 'Credited to bank']

describe('IGSTTracker loading and failed states', () => {
  it('shows the en dash in all four stats and the skeleton while claims load, never "₹0", then the totals', async () => {
    results.igst_claims = ok([igstRow])
    const release = hold('igst_claims')
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('Total IGST paid')
    for (const label of IGST_STATS) {
      expect(statValue(label), label).toBe('–')
      expect(statSub(label), label).toBe('')
    }
    expect(screen.queryByText(/₹0/)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('No IGST claims yet')).toBeNull()
    release()
    await screen.findByText('SB-111')
    expect(statValue('Total IGST paid')).toBe('₹18,000')
    expect(statSub('Total IGST paid')).toBe('1 bill')
    expect(statValue('Pending refund')).toBe('₹18,000')
    expect(statSub('Pending refund')).toBe('1 pending')
    expect(statValue('Sanctioned')).toBe('₹0')
    expect(statSub('Sanctioned')).toBe('0 orders')
    expect(statValue('Credited to bank')).toBe('₹0')
    expect(statSub('Credited to bank')).toBe('0 claims')
    expect(document.querySelectorAll('.ds-stats__cell [data-part="value"]')).toHaveLength(4)
    expect(screen.queryByText('–')).toBeNull()
  })

  it('reads the stat sub-lines in the singular at one bill, one order and one claim', async () => {
    results.igst_claims = ok([{ ...igstRow, refund_status: 'sanctioned' }])
    const first = render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    expect(statSub('Total IGST paid')).toBe('1 bill')
    expect(statSub('Pending refund')).toBe('1 pending')
    expect(statSub('Sanctioned')).toBe('1 order')
    expect(statSub('Credited to bank')).toBe('0 claims')
    first.unmount()

    results.igst_claims = ok([{ ...igstRow, refund_status: 'credited' }])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    expect(statSub('Total IGST paid')).toBe('1 bill')
    expect(statSub('Pending refund')).toBe('0 pending')
    expect(statSub('Sanctioned')).toBe('0 orders')
    expect(statSub('Credited to bank')).toBe('1 claim')
  })

  it('reads the stat sub-lines in the plural at two bills, two orders and two claims', async () => {
    results.igst_claims = ok([
      { ...igstRow, id: 'a', shipping_bill_no: 'SB-A', refund_status: 'sanctioned' },
      { ...igstRow, id: 'b', shipping_bill_no: 'SB-B', refund_status: 'sanctioned' },
    ])
    const first = render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-A')
    expect(statSub('Total IGST paid')).toBe('2 bills')
    expect(statSub('Pending refund')).toBe('2 pending')
    expect(statSub('Sanctioned')).toBe('2 orders')
    first.unmount()

    results.igst_claims = ok([
      { ...igstRow, id: 'a', shipping_bill_no: 'SB-A', refund_status: 'credited' },
      { ...igstRow, id: 'b', shipping_bill_no: 'SB-B', refund_status: 'credited' },
    ])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-A')
    expect(statSub('Total IGST paid')).toBe('2 bills')
    expect(statSub('Credited to bank')).toBe('2 claims')
  })

  it('reads the stat sub-lines at none as 0 bills, 0 pending, 0 orders, 0 claims', async () => {
    results.igst_claims = ok([])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('No IGST claims yet')
    expect(statSub('Total IGST paid')).toBe('0 bills')
    expect(statSub('Pending refund')).toBe('0 pending')
    expect(statSub('Sanctioned')).toBe('0 orders')
    expect(statSub('Credited to bank')).toBe('0 claims')
  })

  it('shows the totals in lakh and crore form, in neutral colour, and the full amount in the table', async () => {
    results.igst_claims = ok([
      { ...igstRow, id: 'a', shipping_bill_no: 'SB-A', igst_paid: 250000 },
      { ...igstRow, id: 'b', shipping_bill_no: 'SB-B', igst_paid: 12500000, refund_status: 'credited' },
      { ...igstRow, id: 'c', shipping_bill_no: 'SB-C', igst_paid: 40000, refund_status: 'sanctioned', refund_amount: 38000 },
    ])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-A')
    expect(statValue('Total IGST paid')).toBe('₹1.28 Cr')
    expect(statValue('Pending refund')).toBe('₹2.9 L')
    expect(statValue('Sanctioned')).toBe('₹38,000')
    expect(statValue('Credited to bank')).toBe('₹1.25 Cr')
    // Value text is neutral: every figure carries the one text colour, whatever it counts.
    const colours = IGST_STATS.map(label => (statCell(label).querySelector('[data-part="value"]') as HTMLElement).style.color)
    expect(new Set(colours).size).toBe(1)
    expect(within(screen.getByRole('table')).getByText('₹2,50,000')).toBeInTheDocument()
  })

  it('a failed load shows only the header and the error with Retry loading, logs the database error, and Retry reads again', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = failed
    render(<IGSTTracker companyId="co-1" />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your IGST claims.")
    expect(alert).not.toHaveTextContent(/permission denied/)
    expect(logged).toHaveBeenCalledWith('igst_claims load failed', failed.error)
    expect(screen.getByRole('heading', { level: 1, name: 'IGST Refunds' })).toBeInTheDocument()
    expect(screen.queryByText(/reload the page/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.querySelector('.ds-stats__cell')).toBeNull()
    expect(screen.queryByText('No IGST claims yet')).toBeNull()
    results.igst_claims = ok([igstRow])
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await screen.findByText('SB-111')
    expect(readsOf('igst_claims')).toBe(2)
    expect(screen.getAllByText('SB-111')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Retry pressed again after a second failure reads again each time and ends as one clean load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.igst_claims = failed
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
    await screen.findByRole('alert')
    results.igst_claims = ok([igstRow])
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await screen.findByText('SB-111')
    expect(readsOf('igst_claims')).toBe(3)
    expect(screen.getAllByText('SB-111')).toHaveLength(1)
    expect(statValue('Total IGST paid')).toBe('₹18,000')
  })

  it('ignores a response from an older load when a newer one has already answered', async () => {
    const older = { ...igstRow, id: 'old', shipping_bill_no: 'SB-OLD' }
    const newer = { ...igstRow, id: 'new', shipping_bill_no: 'SB-NEW' }
    results.igst_claims = ok([older])
    const release = hold('igst_claims')
    const view = render(<IGSTTracker companyId="co-1" />)
    await waitFor(() => expect(readsOf('igst_claims')).toBe(1))
    delete held.igst_claims
    results.igst_claims = ok([newer])
    view.rerender(<IGSTTracker companyId="co-2" />)
    await screen.findByText('SB-NEW')
    results.igst_claims = ok([older])
    release()
    await new Promise(r => setTimeout(r, 20))
    expect(screen.getByText('SB-NEW')).toBeInTheDocument()
    expect(screen.queryByText('SB-OLD')).toBeNull()
  })

  it('is the ds stat strip on a desktop, with ds row actions and no old stats-4 or tap-44 class', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    expect(document.querySelector('.ds-stats')).not.toBeNull()
    expect(document.querySelector('.stats-4')).toBeNull()
    expect(screen.getByRole('button', { name: 'Edit SB SB-111' })).not.toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: 'Delete SB SB-111' })).toBeInTheDocument()
  })

  it('at 390px shows one card per claim and no table, with the 2x2 ds stat strip and ds buttons', async () => {
    setViewport(390)
    results.igst_claims = ok([igstRow, { ...igstRow, id: 'c2', shipping_bill_no: 'SB-222' }])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    expect(screen.queryByRole('table')).toBeNull()
    const list = screen.getByRole('list', { name: 'IGST claims' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(2)
    expect(within(list).getByText('SB-222')).toBeInTheDocument()
    expect(document.querySelector('.ds-stats')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Edit SB SB-222' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete SB SB-222' })).toBeInTheDocument()
  })
})

// The container hands the database rows to the ledger as they are, so each column shows
// what it shows. Rows keep the query order: the restyle adds no client-side sort.
describe('IGSTTracker ledger', () => {
  const cellOf = (rowText: string, header: string) => {
    const table = screen.getByRole('table', { name: 'IGST claims' })
    const col = within(table).getAllByRole('columnheader').findIndex(h => h.textContent === header)
    expect(col, header).toBeGreaterThanOrEqual(0)
    const row = within(table).getByText(rowText).closest('tr')!
    return within(row).getAllByRole('cell')[col]
  }
  const show = async (...rows: Record<string, unknown>[]) => {
    results.igst_claims = ok(rows)
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText(String(rows[0].shipping_bill_no))
  }

  it('has the ten columns in order', async () => {
    await show(igstRow)
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map(h => h.textContent)).toEqual([
      'SB no', 'SB date', 'Port', 'HS code', 'Invoice value', 'IGST paid', 'ARN no', 'Status', 'Refund amount', 'Actions',
    ])
  })

  it('reads dates like 1 Aug 2026 and money like ₹1,00,000, with the full amount in table cells', async () => {
    await show({ ...igstRow, arn_no: 'AA0000000000001' })
    expect(cellOf('SB-111', 'SB date')).toHaveTextContent('1 Aug 2026')
    expect(cellOf('SB-111', 'Port')).toHaveTextContent('INNSA1')
    expect(cellOf('SB-111', 'HS code')).toHaveTextContent('72081000')
    expect(cellOf('SB-111', 'Invoice value')).toHaveTextContent('₹1,00,000')
    expect(cellOf('SB-111', 'IGST paid')).toHaveTextContent('₹18,000')
    expect(cellOf('SB-111', 'ARN no')).toHaveTextContent('AA0000000000001')
  })

  it('shows a dash for a missing port, HS code and ARN', async () => {
    await show({ ...igstRow, port_code: null, hs_code: null, arn_no: null })
    for (const h of ['Port', 'HS code', 'ARN no']) expect(cellOf('SB-111', h)).toHaveTextContent('—')
  })

  it.each([
    ['filed', 'Filed', null, '—'],
    ['under_processing', 'Processing', null, '—'],
    ['sanctioned', 'Sanctioned', null, '—'],
    ['deficiency_memo', 'Deficiency', null, '—'],
    ['credited', 'Credited', null, '₹18,000'],
    ['credited', 'Credited', 17500, '₹17,500'],
    ['filed', 'Filed', 17000, '₹17,000'],
  ])('status %s shows the badge %s and the refund cell for refund_amount %s reads %s', async (refund_status, label, refund_amount, refund) => {
    await show({ ...igstRow, refund_status, refund_amount })
    expect(cellOf('SB-111', 'Status')).toHaveTextContent(label)
    expect(cellOf('SB-111', 'Refund amount')).toHaveTextContent(refund)
  })

  it('keeps the order the query returned, newest or not', async () => {
    const rows = [
      { ...igstRow, id: 'a', shipping_bill_no: 'SB-A', shipping_bill_date: '2026-07-01' },
      { ...igstRow, id: 'b', shipping_bill_no: 'SB-B', shipping_bill_date: '2026-09-01' },
      { ...igstRow, id: 'c', shipping_bill_no: 'SB-C', shipping_bill_date: '2026-08-01' },
    ]
    await show(...rows)
    const body = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(body.map(r => within(r).getAllByRole('cell')[0].textContent)).toEqual(['SB-A', 'SB-B', 'SB-C'])
  })

  it('shows the tip as an info note with the 60 and 90 day sentence unchanged', async () => {
    await show(igstRow)
    const tip = screen.getByText(/Log your ARN number from the GST portal after filing\./)
    expect(tip).toHaveTextContent(
      'Log your ARN number from the GST portal after filing. Refunds typically credit within 60 days of the shipping bill date. If a Deficiency Memo is issued, correct and re-file within 90 days to avoid lapsing.',
    )
  })
})

// The BRC / FIRC stat strip is the ds one: each cell is a label plus value lines
// and a sub-line. A cell that waits shows the en dash and no sub-line.
const statCell = (label: string) => {
  const cell = Array.from(document.querySelectorAll<HTMLElement>('.ds-stats__cell')).find(
    c => c.firstElementChild?.textContent === label,
  )
  expect(cell, `stat cell ${label}`).toBeDefined()
  return cell as HTMLElement
}
const statValue = (label: string) => statCell(label).querySelector('[data-part="value"]')!.textContent
const statSub = (label: string) => statCell(label).querySelector('[data-part="sub"]')!.textContent

describe('BRCFIRCTracker loading and failed states', () => {
  fixedDay()

  it('shows the en dash in all four stat cells, never "₹0" or "none overdue", while records load', async () => {
    results.brc_firc_records = ok([brcRow])
    const release = hold('brc_firc_records')
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('Total invoiced')
    for (const label of ['Total invoiced', 'Fully realised', 'Pending / partial', 'Past realisation deadline']) {
      expect(statValue(label), label).toBe('–')
      expect(statSub(label), label).toBe('')
    }
    expect(screen.queryByText(/₹0/)).toBeNull()
    expect(screen.queryByText(/none overdue/)).toBeNull()
    release()
    await screen.findByText('INV-222')
    expect(statValue('Total invoiced')).toBe('USD 5,000')
    expect(statValue('Pending / partial')).toBe('1')
    expect(statSub('Past realisation deadline')).toBe('none overdue')
    expect(document.querySelectorAll('.ds-stats__cell [data-part="value"]')).toHaveLength(4)
    expect(screen.queryByText('–')).toBeNull()
  })

  it('the deadline card waits for the shipments, the other cards do not', async () => {
    results.brc_firc_records = ok([brcRow])
    const release = hold('shipments')
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-222')
    expect(screen.queryByText(/none overdue/)).toBeNull()
    expect(statValue('Past realisation deadline')).toBe('–')
    expect(statSub('Past realisation deadline')).toBe('')
    expect(statValue('Total invoiced')).toBe('USD 5,000')
    expect(statValue('Pending / partial')).toBe('1')
    release()
    await waitFor(() => expect(statSub('Past realisation deadline')).toBe('none overdue'))
  })

  it('a failed load shows only the error with Retry loading, logs the database error, and Retry reads again', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    results.brc_firc_records = failed
    render(<BRCFIRCTracker companyId="co-1" />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load your BRC / FIRC records.")
    expect(alert).not.toHaveTextContent(/permission denied/)
    expect(logged).toHaveBeenCalledWith('brc_firc_records load failed', failed.error)
    expect(screen.queryByText(/reload the page/i)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.querySelector('.ds-stats__cell')).toBeNull()
    expect(screen.queryByText(/no brc \/ firc records yet/i)).toBeNull()
    results.brc_firc_records = ok([brcRow])
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    await screen.findByText('INV-222')
    expect(readsOf('brc_firc_records')).toBe(2)
    expect(screen.getAllByText('INV-222')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores a response from an older load when a newer one has already answered', async () => {
    const older = { ...brcRow, id: 'old', invoice_no: 'INV-OLD' }
    const newer = { ...brcRow, id: 'new', invoice_no: 'INV-NEW' }
    // The first load (company co-1) is held; the second (co-2) answers at once.
    results.brc_firc_records = ok([older])
    const release = hold('brc_firc_records')
    const view = render(<BRCFIRCTracker companyId="co-1" />)
    await waitFor(() => expect(readsOf('brc_firc_records')).toBe(1))
    delete held.brc_firc_records
    results.brc_firc_records = ok([newer])
    view.rerender(<BRCFIRCTracker companyId="co-2" />)
    await screen.findByText('INV-NEW')
    // The older response arrives late, carrying the older rows.
    results.brc_firc_records = ok([older])
    release()
    await new Promise(r => setTimeout(r, 20))
    expect(screen.getByText('INV-NEW')).toBeInTheDocument()
    expect(screen.queryByText('INV-OLD')).toBeNull()
  })

  it('without a company it shows the sign-in note and reads nothing', () => {
    render(<BRCFIRCTracker companyId={null} />)
    expect(screen.getByText('Sign in and complete your company profile to track bank realisation.')).toBeInTheDocument()
    expect(reads).toHaveLength(0)
  })
})

// The container hands the database rows to the ds view as they are, so the
// ledger shows what each column shows. The view's own tests cover layout.
describe('BRCFIRCTracker ledger', () => {
  fixedDay()

  const cellOf = (rowText: string, header: string) => {
    const table = screen.getByRole('table', { name: 'BRC / FIRC records' })
    const col = within(table).getAllByRole('columnheader').findIndex(h => h.textContent === header)
    expect(col).toBeGreaterThanOrEqual(0)
    const row = within(table).getByText(rowText).closest('tr')!
    return within(row).getAllByRole('cell')[col]
  }
  const show = async (row: Record<string, unknown>) => {
    results.brc_firc_records = ok([row])
    render(<BRCFIRCTracker companyId="co-1" />)
    await screen.findByText('INV-222')
  }

  it('has the nine columns, with Bank and AD code together and the realised date under the amount', async () => {
    await show(brcRow)
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map(h => h.textContent)).toEqual([
      'Type', 'Invoice no', 'Invoice date', 'Invoice amount', 'Realise by',
      'Bank / AD code', 'Realised amount', 'Status', 'Actions',
    ])
  })

  it('shows the bank and the AD code in one cell', async () => {
    await show({ ...brcRow, bank_name: 'HDFC', ad_code: '0510005' })
    const cell = cellOf('INV-222', 'Bank / AD code')
    expect(within(cell).getByText('HDFC')).toBeInTheDocument()
    expect(within(cell).getByText('0510005')).toBeInTheDocument()
  })

  it('puts the realised date under the realised amount', async () => {
    await show({ ...brcRow, status: 'realized', realized_amount: 4000, realization_date: '2026-09-01' })
    const cell = cellOf('INV-222', 'Realised amount')
    expect(cell).toHaveTextContent('₹4,000')
    expect(cell).toHaveTextContent('1 Sep 2026')
    expect(cellOf('INV-222', 'Status')).toHaveTextContent('Realised')
  })

  it('shows a record saved as "overdue" as Pending (overdue is computed, never typed)', async () => {
    await show({ ...brcRow, status: 'overdue' })
    await waitFor(() => expect(cellOf('INV-222', 'Status')).toHaveTextContent('Pending'))
    await waitFor(() => expect(statValue('Pending / partial')).toBe('1'))
  })
})

// Linking shipments to a licence (08-03, D-16): one insert per pick, by id, and a write
// that touches no row is a failure, never a silent success.
describe('LicenseTracker linked shipments', () => {
  const shipmentRow = (id: string, name: string) => ({
    id, name, date: '2026-08-01', date_source: 'entered', shipping_bill_no: null, hs_code: null,
    shipment_value: 40000, value_currency: 'USD',
  })
  const LINK_FAILED = 'Could not link this shipment. Another licence may already have it; try again.'

  async function openLinkPanel(no: string) {
    await screen.findByText(no)
    await waitFor(() => expect(screen.getByRole('button', { name: `Link shipments for ${no}` })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: `Link shipments for ${no}` }))
    return screen.findByRole('region', { name: `Linked shipments for ${no}` })
  }

  it('AA: picking a shipment inserts one link with the company, the licence id and the shipment id, then reloads the links', async () => {
    results.aa_licenses = ok([aaRow])
    results.shipments = ok([shipmentRow('s1', 'Order one'), shipmentRow('s2', 'Order two')])
    render(<LicenseTracker companyId="co-1" />)
    const panel = await openLinkPanel('AA-333')
    fireEvent.change(within(panel).getByLabelText('Shipment to link'), { target: { value: 's2' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Link shipment' }))
    await waitFor(() => expect(writes).toContain('licence_shipments:insert'))
    expect(payloads.find(w => w.key === 'licence_shipments:insert')!.payload).toEqual({
      company_id: 'co-1', aa_license_id: 'a1', shipment_id: 's2',
    })
    await waitFor(() => expect(readsOf('licence_shipments')).toBe(2))
  })

  it('EPCG: picking a shipment inserts the link under the EPCG licence id, not the AA column', async () => {
    results.epcg_licenses = ok([epcgRow])
    results.shipments = ok([shipmentRow('s1', 'Order one')])
    render(<LicenseTracker companyId="co-1" />)
    openEpcgTab()
    const panel = await openLinkPanel('EPCG-444')
    fireEvent.change(within(panel).getByLabelText('Shipment to link'), { target: { value: 's1' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Link shipment' }))
    await waitFor(() => expect(writes).toContain('licence_shipments:insert'))
    expect(payloads.find(w => w.key === 'licence_shipments:insert')!.payload).toEqual({
      company_id: 'co-1', epcg_license_id: 'e1', shipment_id: 's1',
    })
  })

  it('Unlink deletes that one link by its id and reloads the links; the licence is untouched', async () => {
    results.aa_licenses = ok([aaRow])
    results.shipments = ok([shipmentRow('s1', 'Order one'), shipmentRow('s2', 'Order two')])
    results.licence_shipments = ok([
      { id: 'l1', aa_license_id: 'a1', epcg_license_id: null, shipment_id: 's1' },
      { id: 'l2', aa_license_id: 'a1', epcg_license_id: null, shipment_id: 's2' },
    ])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-333')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Manage linked shipments for AA-333' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Manage linked shipments for AA-333' }))
    const panel = await screen.findByRole('region', { name: 'Linked shipments for AA-333' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Unlink Order two' }))
    await waitFor(() => expect(writes).toContain('licence_shipments:delete'))
    expect(eqs).toContainEqual({ key: 'licence_shipments:delete', col: 'id', val: 'l2' })
    expect(eqs.filter(e => e.key === 'licence_shipments:delete')).toHaveLength(1)
    expect(writes.filter(w => w.startsWith('aa_licenses'))).toEqual([])
    await waitFor(() => expect(readsOf('licence_shipments')).toBe(2))
  })

  it('an unlink that touches no row says so and keeps the link', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results.shipments = ok([shipmentRow('s1', 'Order one')])
    results.licence_shipments = ok([{ id: 'l1', aa_license_id: 'a1', epcg_license_id: null, shipment_id: 's1' }])
    results['licence_shipments:delete'] = ok([])
    render(<LicenseTracker companyId="co-1" />)
    await screen.findByText('AA-333')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Manage linked shipments for AA-333' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Manage linked shipments for AA-333' }))
    const panel = await screen.findByRole('region', { name: 'Linked shipments for AA-333' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Unlink Order one' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not unlink this shipment. It is still linked; try again.')
    expect(within(panel).getByRole('button', { name: 'Unlink Order one' })).toBeInTheDocument()
  })

  it('a shipment already linked to a licence is not offered again', async () => {
    results.aa_licenses = ok([aaRow])
    results.shipments = ok([shipmentRow('s1', 'Order one'), shipmentRow('s2', 'Order two')])
    results.licence_shipments = ok([{ id: 'l1', aa_license_id: 'other', epcg_license_id: null, shipment_id: 's1' }])
    render(<LicenseTracker companyId="co-1" />)
    const panel = await openLinkPanel('AA-333')
    const options = within(panel).getAllByRole('option').map(o => o.textContent)
    expect(options.some(o => o?.includes('Order one'))).toBe(false)
    expect(options.some(o => o?.includes('Order two'))).toBe(true)
  })

  it('a link that touches no row shows the fixed message and keeps the panel', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results.shipments = ok([shipmentRow('s1', 'Order one')])
    results['licence_shipments:insert'] = ok([])
    render(<LicenseTracker companyId="co-1" />)
    const panel = await openLinkPanel('AA-333')
    fireEvent.change(within(panel).getByLabelText('Shipment to link'), { target: { value: 's1' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Link shipment' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. You may not have permission.')
    expect(screen.getByRole('region', { name: 'Linked shipments for AA-333' })).toBeInTheDocument()
  })

  it('a link the database rejects (for example the shipment is taken) shows the link message, not the database words', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    results.aa_licenses = ok([aaRow])
    results.shipments = ok([shipmentRow('s1', 'Order one')])
    results['licence_shipments:insert'] = { data: null, error: { code: '23505', message: 'duplicate key value' } }
    render(<LicenseTracker companyId="co-1" />)
    const panel = await openLinkPanel('AA-333')
    fireEvent.change(within(panel).getByLabelText('Shipment to link'), { target: { value: 's1' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Link shipment' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(LINK_FAILED)
    expect(document.body.textContent).not.toMatch(/duplicate key/)
  })
})
