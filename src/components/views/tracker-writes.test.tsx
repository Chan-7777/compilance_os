// IGST, BRC/FIRC and Licence save and delete used to ignore the write's
// error: a failed save closed the form (the typed record was lost) and a
// failed delete looked like nothing happened. A failed write now shows a
// role="alert" error and keeps the form open or the row in place.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'

const { results, writes, held, reads, payloads, eqs } = vi.hoisted(() => ({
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
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let key = table
    let returning = false
    const b: Record<string, unknown> = {}
    for (const m of ['in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.eq = (col: string, val: unknown) => { eqs.push({ key, col, val }); return b }
    b.select = () => { if (key !== table) returning = true; return b }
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
  for (const k of Object.keys(held)) delete held[k]
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  // The BRC / FIRC view reads the window width. vi.restoreAllMocks below also
  // wipes the matchMedia stub from the test setup, so each test sets its own.
  setViewport(1280)
})
afterEach(() => {
  vi.restoreAllMocks()
  resetViewport()
})

async function editAndSave(rowText: string, saveLabel: RegExp) {
  await screen.findByText(rowText)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.click(screen.getByRole('button', { name: saveLabel }))
}

async function deleteRow(rowText: string) {
  await screen.findByText(rowText)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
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
      company_id: 'co-1', shipment_id: null, document_type: 'brc', document_no: null, invoice_no: null,
      invoice_date: '2026-08-01', invoice_amount: 5000, invoice_currency: 'USD', realized_amount: null,
      realized_currency: 'INR', realization_date: null, bank_name: null, ad_code: null, status: 'pending',
      notes: null, ad_extended_due_date: null, ad_confirmed_due_date: null,
    })
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Add BRC / FIRC record' })).toBeNull())
    await waitFor(() => expect(readsOf('brc_firc_records')).toBe(2))
  })

  it('an edit updates that record by id, closes the form and reloads the list', async () => {
    results.brc_firc_records = ok([brcRow])
    render(<BRCFIRCTracker companyId="co-1" />)
    await editBrcAndSave('INV-222')
    await waitFor(() => expect(readsOf('brc_firc_records')).toBe(2))
    expect(eqs).toContainEqual({ key: 'brc_firc_records:update', col: 'id', val: 'r1' })
    expect(payloads.find(w => w.key === 'brc_firc_records:update')!.payload).toMatchObject({
      company_id: 'co-1', invoice_no: 'INV-222', invoice_date: '2026-08-01', invoice_amount: 5000,
    })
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
    expect(screen.getByLabelText('Invoice no')).toHaveValue('INV-222')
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

  describe('BRC', () => {
    fixedDay()

    it('a 0-row update keeps the form open and filled, with Retry saving', async () => {
      results.brc_firc_records = ok([brcRow])
      results['brc_firc_records:update'] = none
      render(<BRCFIRCTracker companyId="co-1" />)
      await editBrcAndSave('INV-222')
      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save")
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
// h2 so a page never carries two level-1 headings. BRC / FIRC is the exception
// (D-21): its page header is the h1 and the top bar leaves its title out.
describe('BRC / FIRC heading: the page header is the one h1 (D-21)', () => {
  it.each([['with a company', 'co-1'], ['without a company', null]])('%s has one h1 named "BRC / FIRC" and no "BRC / FIRC Tracker" h2', async (_n, id) => {
    render(<BRCFIRCTracker companyId={id} />)
    const h1s = await screen.findAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent(/^BRC \/ FIRC$/)
    expect(screen.queryByRole('heading', { level: 2, name: /BRC \/ FIRC Tracker/ })).toBeNull()
  })
})

describe('tracker headings: one h1 per page', () => {
  const pages: Array<[string, (id: string | null) => React.ReactElement, RegExp]> = [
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

// A tracker must not show a default as a fact: while its data loads every stat
// card reads "–" (never "₹0", "0" or "none overdue"), and a failed load says so
// with a Retry button.
function hold(key: string) {
  let release = () => {}
  held[key] = new Promise<void>(r => { release = r })
  return release
}
const readsOf = (table: string) => reads.filter(t => t === table).length
const statsOf = (firstLabel: string) => screen.getByText(firstLabel).parentElement!.parentElement!

describe('IGSTTracker loading and failed states', () => {
  it('shows "–" in all four stat cards while claims load, then the totals', async () => {
    results.igst_claims = ok([igstRow])
    const release = hold('igst_claims')
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('Total IGST Paid')
    expect(screen.queryByText(/₹0/)).toBeNull()
    expect(screen.getAllByText('–')).toHaveLength(4)
    release()
    expect((await screen.findAllByText('₹18,000')).length).toBeGreaterThan(0)
    expect(screen.queryByText('–')).toBeNull()
  })

  it('a failed load shows an alert with Retry, and Retry reads again and renders the rows once', async () => {
    results.igst_claims = failed
    render(<IGSTTracker companyId="co-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your IGST claims.")
    expect(screen.queryByText(/reload the page/i)).toBeNull()
    results.igst_claims = ok([igstRow])
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('SB-111')
    expect(readsOf('igst_claims')).toBe(2)
    expect(screen.getAllByText('SB-111')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Retry pressed again after a second failure reads again each time and ends as one clean load', async () => {
    results.igst_claims = failed
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(readsOf('igst_claims')).toBe(2))
    await screen.findByRole('alert')
    results.igst_claims = ok([igstRow])
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('SB-111')
    expect(readsOf('igst_claims')).toBe(3)
    expect(screen.getAllByText('SB-111')).toHaveLength(1)
    expect(screen.getAllByText('₹18,000').length).toBeGreaterThan(0)
  })

  it('the stats row uses the shared stats-4 class and the row actions the tap-44 class', async () => {
    results.igst_claims = ok([igstRow])
    render(<IGSTTracker companyId="co-1" />)
    await screen.findByText('SB-111')
    expect(statsOf('Total IGST Paid')).toHaveClass('stats-4')
    expect(screen.getByRole('button', { name: 'Edit' })).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('tap-44')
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
