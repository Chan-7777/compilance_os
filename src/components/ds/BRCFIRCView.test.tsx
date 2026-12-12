import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest'
import { useState } from 'react'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setViewport, resetViewport } from '@/test/viewport'

// The pilot view takes its data by props. If anything in its tree imports the
// database client or the API module, these factories throw and the file fails
// to load (D-13, T-02-13).
vi.mock('@/lib/supabase', () => {
  throw new Error('the BRC view must not import the database client')
})
vi.mock('@/lib/api', () => {
  throw new Error('the BRC view must not import the API module')
})

import { NBSP, NO_VALUE, PENDING } from '@/lib/glyphs'
import { MERIDIAN } from './demo-data'
import { BRCFIRCView, type BRCFIRCViewProps } from './BRCFIRCView'
import { BRCDemoPage } from './BRCDemoPage'
import { ReadOnlyContext } from './read-only-context'
import {
  REALISATION_NOTE,
  RESTRICTED_NOTE,
  shipmentOptionLabel,
  type BRCRecord,
  type BRCShipment,
} from './brc-view-model'

const merRecords = MERIDIAN.brc.records as unknown as BRCRecord[]
const merShipments = MERIDIAN.brc.shipments as unknown as BRCShipment[]

function makeProps(over: Partial<BRCFIRCViewProps> = {}): BRCFIRCViewProps {
  return {
    status: 'ready',
    records: merRecords,
    shipments: merShipments,
    shipmentsStatus: 'ready',
    asOf: MERIDIAN.brc.asOf,
    onRetryLoad: vi.fn(),
    onSave: vi.fn(async () => true),
    onDelete: vi.fn(async () => true),
    ...over,
  }
}

const NINE = [
  'Type', 'Invoice no', 'Invoice date', 'Invoice amount', 'Realise by',
  'Bank / AD code', 'Realised amount', 'Status', 'Actions',
]

const nb = (s: string) => s.replace(/ /g, NBSP)

afterEach(() => {
  resetViewport()
})

function table() {
  return screen.getByRole('table', { name: 'BRC / FIRC records' })
}

function rowFor(invoiceNo: string): HTMLTableRowElement {
  const row = within(table()).getByText(invoiceNo).closest('tr')
  expect(row, `row for ${invoiceNo}`).not.toBeNull()
  return row as HTMLTableRowElement
}

function statCell(label: string): HTMLElement {
  const cell = Array.from(document.querySelectorAll<HTMLElement>('.ds-stats__cell')).find(
    c => c.firstElementChild?.textContent === label,
  )
  expect(cell, `stat cell ${label}`).toBeDefined()
  return cell as HTMLElement
}

describe('BRCFIRCView read path at 1280px', () => {
  it('has one h1, the description and one primary action in the header', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps()} />)
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('BRC / FIRC')
    const description = 'Record each BRC or FIRC and see what is still waiting to be realised.'
    expect(screen.getByText(description)).toBeInTheDocument()
    expect(description.length).toBeLessThanOrEqual(90)
    const header = container.querySelector('.ds-page-header') as HTMLElement
    const primaries = header.querySelectorAll('button[data-variant="primary"]')
    expect(primaries).toHaveLength(1)
    expect(primaries[0]).toHaveAccessibleName('Add BRC / FIRC record')
    expect(primaries[0].querySelector('svg')).not.toBeNull()
  })

  it('shows the four stat labels in order', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps()} />)
    const labels = Array.from(container.querySelectorAll('.ds-stats__cell')).map(
      c => (c.firstElementChild as HTMLElement).textContent,
    )
    expect(labels).toEqual(['Total invoiced', 'Fully realised', 'Pending / partial', 'Past realisation deadline'])
  })

  it('prints money per currency, EUR before USD, with INR in lakh and crore form', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const lines = Array.from(statCell('Total invoiced').querySelectorAll('[data-part="value"]')).map(e => e.textContent)
    expect(lines).toEqual(['EUR 27,650', `₹1.03${NBSP}Cr`, 'USD 67,700'])
    const realised = Array.from(statCell('Fully realised').querySelectorAll('[data-part="value"]')).map(e => e.textContent)
    expect(realised).toEqual([`₹1.03${NBSP}Cr`])
  })

  it('writes the stat sub-lines with an icon and a word for the deadline stat', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    expect(statCell('Total invoiced').querySelector('[data-part="sub"]')).toHaveTextContent('7 invoices')
    expect(statCell('Fully realised').querySelector('[data-part="sub"]')).toHaveTextContent('1 realised')
    expect(statCell('Pending / partial').querySelector('[data-part="sub"]')).toHaveTextContent('awaiting realisation')
    const sub = statCell('Past realisation deadline').querySelector('[data-part="sub"]') as HTMLElement
    expect(sub).toHaveTextContent('action required · 1 to confirm with your AD bank')
    expect(sub.querySelector('svg')).not.toBeNull()
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent('2')
  })

  it('uses a green check and the word none overdue when nothing is past due', () => {
    setViewport(1280)
    const onTrack = merRecords.filter(r => r.invoice_no === 'MTA/26-27/0041')
    render(<BRCFIRCView {...makeProps({ records: onTrack })} />)
    const sub = statCell('Past realisation deadline').querySelector('[data-part="sub"]') as HTMLElement
    expect(sub).toHaveTextContent('none overdue')
    expect(sub.querySelector('svg')).not.toBeNull()
    expect(statCell('Total invoiced').querySelector('[data-part="sub"]')).toHaveTextContent('1 invoice')
  })

  it('renders the ledger with the nine columns in order', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const headers = within(table()).getAllByRole('columnheader').map(h => h.textContent)
    expect(headers).toEqual(NINE)
    expect(within(table()).getAllByRole('row')).toHaveLength(1 + merRecords.length)
  })

  it('gives each Realise by cell zero or one deadline badge, and the Type cell a grey chip', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const rows = within(table()).getAllByRole('row').slice(1)
    for (const row of rows) {
      const cells = (row as HTMLTableRowElement).cells
      expect(cells[4].querySelectorAll('.ds-badge').length).toBeLessThanOrEqual(1)
      const chip = cells[0].querySelector('.ds-chip')
      expect(chip).not.toBeNull()
      expect(['BRC', 'FIRC']).toContain(chip?.textContent)
      expect(cells[0].querySelector('.ds-badge')).toBeNull()
    }
    const firc = rowFor('EXP/2026-27/MTA/000123456789')
    expect(firc.cells[0].querySelector('.ds-chip')).toHaveTextContent('FIRC')
  })

  it('chooses one deadline badge by state and none for realised rows or rows far out', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const badgeIn = (no: string) => rowFor(no).cells[4].querySelector('.ds-badge')
    expect(badgeIn('MTA/26-27/0012')).toBeNull()
    expect(badgeIn('MTA/26-27/0041')).toBeNull()
    expect(badgeIn('EXP/2026-27/MTA/000123456789')).toBeNull()
    expect(badgeIn('MTA/25-26/0388')).toHaveTextContent('5 days left')
    expect(badgeIn('MTA/25-26/0388')).toHaveAttribute('data-variant', 'warning')
    expect(badgeIn('MTA/25-26/0301')).toHaveTextContent('Confirm with your AD bank')
    expect(badgeIn('MTA/25-26/0301')).toHaveAttribute('data-variant', 'warning')
    expect(badgeIn('MTA/25-26/0204')).toHaveTextContent('Overdue · 107 days')
    expect(badgeIn('MTA/25-26/0204')).toHaveAttribute('data-variant', 'danger')
    expect(badgeIn('MTA/24-25/0117')).toHaveTextContent(
      'Overdue over 1 year: further exports only against full advance or irrevocable LC',
    )
    expect(badgeIn('MTA/24-25/0117')).toHaveAttribute('data-variant', 'danger')
  })

  it('keeps the two-date behaviour: each date non-breaking, wrapping only at "or"', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const cell = rowFor('MTA/25-26/0301').cells[4]
    expect(cell.textContent).toContain(`${nb('10 Nov 2026')} or ${nb('10 May 2027')}`)
    expect(cell.textContent).toContain('from your entered ship date')
    expect(within(table()).getByRole('columnheader', { name: 'Realise by' })).toHaveStyle({ minWidth: '110px' })
  })

  it('shows the basis line, with the AD bank note when the date came from the bank', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    expect(rowFor('MTA/26-27/0041').cells[4].textContent).toContain('from shipping bill')
    expect(rowFor('MTA/25-26/0388').cells[4].textContent).toContain('estimated from invoice date · confirmed by AD bank')
    expect(rowFor('MTA/25-26/0388').cells[4].textContent).toContain('4 Nov 2026')
  })

  it('prints dates as d Mon yyyy, amounts right-aligned, and the realised date under a realised amount', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const row = rowFor('MTA/26-27/0012')
    expect(row.cells[2]).toHaveTextContent('12 Jun 2026')
    expect(row.cells[3]).toHaveTextContent(`₹1,03,40,000`)
    expect(row.cells[3]).toHaveStyle({ textAlign: 'right' })
    expect(row.cells[6]).toHaveTextContent('₹1,03,40,000')
    expect(row.cells[6]).toHaveTextContent('20 Sep 2026')
    expect(row.cells[6]).toHaveStyle({ textAlign: 'right' })
    const pending = rowFor('MTA/26-27/0041')
    expect(pending.cells[6].textContent).toBe(NO_VALUE)
  })

  it('puts the bank over the AD code and prints a dash when neither exists', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const bank = rowFor('MTA/26-27/0041').cells[5]
    expect(bank.children).toHaveLength(2)
    expect(bank.children[0]).toHaveTextContent('HDFC Bank')
    expect(bank.children[1]).toHaveTextContent('0510001')
    expect(rowFor('MTA/25-26/0388').cells[5].textContent).toBe(NO_VALUE)
  })

  it('cuts a long invoice no with an ellipsis class and keeps the full value in the title', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const id = rowFor('EXP/2026-27/MTA/000123456789').cells[1].querySelector('.ds-id') as HTMLElement
    expect(id).not.toBeNull()
    expect(id).toHaveAttribute('title', 'EXP/2026-27/MTA/000123456789')
    expect(id.textContent).toBe('EXP/2026-27/MTA/000123456789')
  })

  it('shows Pending and Partial as amber and Realised as green, with no upper-casing', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps()} />)
    const status = (no: string) => rowFor(no).cells[7].querySelector('.ds-badge') as HTMLElement
    expect(status('MTA/26-27/0041')).toHaveTextContent('Pending')
    expect(status('MTA/26-27/0041')).toHaveAttribute('data-variant', 'warning')
    expect(status('EXP/2026-27/MTA/000123456789')).toHaveTextContent('Partial')
    expect(status('EXP/2026-27/MTA/000123456789')).toHaveAttribute('data-variant', 'warning')
    expect(status('MTA/26-27/0012')).toHaveTextContent('Realised')
    expect(status('MTA/26-27/0012')).toHaveAttribute('data-variant', 'success')
    for (const el of Array.from(container.querySelectorAll<HTMLElement>('*'))) {
      expect(el.style.textTransform).not.toBe('uppercase')
    }
  })

  it('uses teal only on buttons', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps()} />)
    const teal = Array.from(container.querySelectorAll<HTMLElement>('[style]')).filter(el =>
      /rgb\(15, 118, 110\)|#0F766E/i.test(el.getAttribute('style') ?? ''),
    )
    expect(teal.length).toBeGreaterThan(0)
    for (const el of teal) expect(el.closest('button'), el.outerHTML.slice(0, 80)).not.toBeNull()
  })

  it('gives each row a ghost Edit and Delete button', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const cell = rowFor('MTA/26-27/0041').cells[8]
    const buttons = within(cell).getAllByRole('button')
    expect(buttons.map(b => b.textContent)).toEqual(['Edit', 'Delete'])
    for (const b of buttons) expect(b).toHaveAttribute('data-variant', 'ghost')
  })

  it('shows the FEMA note as a grey info banner, with the over-one-year sentence when a row needs it', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const note = screen.getByText(`${REALISATION_NOTE} ${RESTRICTED_NOTE}`)
    expect(note).toBeInTheDocument()
    expect(note.parentElement).toHaveAttribute('role', 'status')
  })

  it('leaves the over-one-year sentence out when no row is in that state', () => {
    setViewport(1280)
    const calm = merRecords.filter(r => r.invoice_no === 'MTA/26-27/0041')
    render(<BRCFIRCView {...makeProps({ records: calm })} />)
    expect(screen.getByText(REALISATION_NOTE)).toBeInTheDocument()
    expect(screen.queryByText(/If proceeds stay unrealised/)).toBeNull()
  })
})

describe('BRCFIRCView read path at 390px', () => {
  it('shows one record card per record and no table', () => {
    setViewport(390)
    render(<BRCFIRCView {...makeProps()} />)
    expect(screen.queryByRole('table')).toBeNull()
    const list = screen.getByRole('list', { name: 'BRC / FIRC records' })
    const cards = within(list).getAllByRole('listitem')
    expect(cards).toHaveLength(merRecords.length)
    for (const card of cards) {
      const labels = Array.from(card.querySelectorAll('dt')).map(d => d.textContent)
      expect(labels).toEqual([
        'Type', 'Invoice date', 'Invoice amount', 'Realise by', 'Realised amount', 'Bank / AD code',
      ])
    }
  })

  it('puts the invoice no and the status badge on the top line of the card', () => {
    setViewport(390)
    render(<BRCFIRCView {...makeProps()} />)
    const card = screen.getByText('MTA/26-27/0012').closest('article') as HTMLElement
    expect(card.querySelector('.ds-id')).toHaveAttribute('title', 'MTA/26-27/0012')
    expect(card.querySelector('.ds-badge')).toHaveTextContent('Realised')
  })

  it('has no inline width that could force a sideways scroll', () => {
    setViewport(390)
    const { container } = render(<BRCFIRCView {...makeProps()} />)
    for (const el of Array.from(container.querySelectorAll<HTMLElement>('[style]'))) {
      expect(el.style.minWidth, el.outerHTML.slice(0, 80)).not.toMatch(/^(1[1-9]\d|[2-9]\d\d)px$/)
    }
  })
})

// ---- Write path (Task 2) ----------------------------------------------------

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => {
    resolve = r
  })
  return { promise, resolve }
}

const ADD = 'Add BRC / FIRC record'

function openAddButton() {
  return screen.getAllByRole('button', { name: ADD })[0]
}

function panel(title: string): HTMLElement {
  return screen.getByRole('heading', { level: 2, name: title }).closest('section') as HTMLElement
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Invoice date'), '01/08/2026')
  await user.type(screen.getByLabelText('Invoice amount'), '5000')
}

describe('BRCFIRCView add form', () => {
  it('opens a blank panel titled Add BRC / FIRC record above the table, with dd/mm/yyyy placeholders', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    expect(screen.queryByRole('heading', { level: 2, name: ADD })).toBeNull()
    await user.click(openAddButton())
    const form = panel(ADD)
    expect(form).toHaveClass('ds-form-panel')
    expect(form.compareDocumentPosition(table()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(form).getAllByPlaceholderText('dd/mm/yyyy')).toHaveLength(4)
    expect(screen.getByLabelText('Invoice date')).toHaveValue('')
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(null)
    expect(screen.queryByLabelText('Invoice no')).toBeNull()
  })

  it('has the live labels, unchanged', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    for (const label of [
      'Linked shipment', 'Document type', 'Document / BRC no', 'Invoice date', 'Invoice amount',
      'Invoice currency', 'Realised amount (INR)', 'Realisation date', 'Status', 'Bank name', 'AD code',
      'AD bank extension: new due date', 'Due date confirmed by AD bank', 'Notes',
    ]) {
      expect(screen.getByLabelText(label), label).toBeInTheDocument()
    }
    expect(screen.getByRole('option', { name: 'BRC (Bank Realisation Certificate)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'FIRC (Foreign Inward Remittance Certificate)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Fully realised' })).toBeInTheDocument()
  })

  it('saves the typed dates and amount once, with a null edit id, and closes when onSave resolves true', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    const [input, editId] = onSave.mock.calls[0] as unknown as [Record<string, unknown>, string | null]
    expect(input.invoice_date).toBe('2026-08-01')
    expect(input.invoice_amount).toBe(5000)
    expect(editId).toBeNull()
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: ADD })).toBeNull())
  })

  it('sends the payload the live tracker sends: trimmed text or null, INR default, ISO dates', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.type(screen.getByLabelText('Document / BRC no'), '  BRC-9  ')
    await user.type(screen.getByLabelText('Bank name'), '  HDFC Bank ')
    fireEvent.change(screen.getByLabelText('AD bank extension: new due date'), { target: { value: '2027-06-30' } })
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]).toEqual([
      {
        shipment_id: null,
        invoice_id: null,
        document_type: 'brc',
        document_no: 'BRC-9',
        invoice_date: '2026-08-01',
        invoice_amount: 5000,
        invoice_currency: 'USD',
        realized_amount: null,
        realized_currency: 'INR',
        realization_date: null,
        bank_name: 'HDFC Bank',
        ad_code: null,
        status: 'pending',
        notes: null,
        ad_extended_due_date: '2027-06-30',
        ad_confirmed_due_date: null,
      },
      null,
    ])
  })

  it('shows no required-field errors: a record may be saved before the bank has issued anything', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(screen.queryByText('Enter a date as dd/mm/yyyy.')).toBeNull()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect((onSave.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({
      invoice_date: null, invoice_amount: null,
    })
  })

  it('keeps one save in flight: a second click calls onSave no more, with Saving… and a busy button', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const pending = deferred<boolean>()
    const onSave = vi.fn(() => pending.promise)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    const save = screen.getByRole('button', { name: 'Save record' })
    await user.click(save)
    await user.click(save)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Save record' })).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('Saving…')).toBeInTheDocument()
    pending.resolve(true)
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: ADD })).toBeNull())
  })

  it('keeps the form and every typed value when onSave resolves false, and Retry saving repeats the same input', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => false)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.type(screen.getByLabelText('Bank name'), 'Axis Bank')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    const alert = await screen.findByText(/Couldn't save -/)
    expect(alert).toBeInTheDocument()
    expect(panel(ADD)).toBeInTheDocument()
    expect(screen.getByLabelText('Invoice date')).toHaveValue('01/08/2026')
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(5000)
    expect(screen.getByLabelText('Bank name')).toHaveValue('Axis Bank')
    await user.click(screen.getByRole('button', { name: 'Retry saving' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
    expect(onSave.mock.calls[1]).toEqual(onSave.mock.calls[0])
  })

  it('treats a rejected save like a failed one', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => {
      throw new Error('network')
    })
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(await screen.findByText(/Couldn't save -/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save record' })).not.toHaveAttribute('aria-busy')
  })

  it('closes with Discard changes and never calls onSave', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await user.type(screen.getByLabelText('Document / BRC no'), 'X')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(screen.queryByRole('heading', { level: 2, name: ADD })).toBeNull()
    expect(onSave).not.toHaveBeenCalled()
    await user.click(openAddButton())
    expect(screen.getByLabelText('Document / BRC no')).toHaveValue('')
  })
})

describe('BRCFIRCView edit form', () => {
  it('opens Edit BRC / FIRC record filled from the row with dates as dd/mm/yyyy, and saves with that row id', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Edit / }))
    expect(panel('Edit BRC / FIRC record')).toBeInTheDocument()
    expect(screen.getByLabelText('Invoice date')).toHaveValue('08/10/2026')
    // The typed invoice no is read-only text now, marked Not linked.
    expect(within(panel('Edit BRC / FIRC record')).getByText('MTA/26-27/0041')).toBeInTheDocument()
    expect(within(panel('Edit BRC / FIRC record')).getByText('Not linked')).toBeInTheDocument()
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(27650)
    expect(screen.getByLabelText('Invoice currency')).toHaveValue('EUR')
    expect(screen.getByLabelText('Bank name')).toHaveValue('HDFC Bank')
    expect(screen.getByLabelText('Linked shipment')).toHaveValue('shp-03')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    const [input, editId] = onSave.mock.calls[0] as unknown as [Record<string, unknown>, string | null]
    expect(editId).toBe('brc-01')
    expect(input.invoice_date).toBe('2026-10-08')
    expect(input.shipment_id).toBe('shp-03')
  })

  it('shows the realisation date and the AD bank dates as dd/mm/yyyy', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(within(rowFor('MTA/25-26/0388')).getByRole('button', { name: /^Edit / }))
    expect(screen.getByLabelText('Due date confirmed by AD bank')).toHaveValue('04/11/2026')
    expect(screen.getByLabelText('AD bank extension: new due date')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    await user.click(within(rowFor('MTA/26-27/0012')).getByRole('button', { name: /^Edit / }))
    expect(screen.getByLabelText('Realisation date')).toHaveValue('20/09/2026')
    expect(screen.getByLabelText('Status')).toHaveValue('realized')
  })

  it('switches to another row without keeping the first row values', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Edit / }))
    await user.click(within(rowFor('MTA/24-25/0117')).getByRole('button', { name: /^Edit / }))
    expect(screen.getByLabelText('Invoice date')).toHaveValue('24/01/2025')
    expect(within(panel('Edit BRC / FIRC record')).getByText('MTA/24-25/0117')).toBeInTheDocument()
    expect(within(panel('Edit BRC / FIRC record')).queryByText('MTA/26-27/0041')).toBeNull()
  })
})

describe('BRCFIRCView linked shipment', () => {
  it('lists No shipment then each shipment as its option label', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    const options = within(screen.getByLabelText('Linked shipment')).getAllByRole('option').map(o => o.textContent)
    expect(options).toEqual(['No shipment', ...merShipments.map(shipmentOptionLabel)])
  })

  it('fills only an empty invoice amount and moves the currency with it', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-05')
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(18000)
    expect(screen.getByLabelText('Invoice currency')).toHaveValue('GBP')
  })

  it('keeps a typed amount and its own currency', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    await user.type(screen.getByLabelText('Invoice amount'), '777')
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-05')
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(777)
    expect(screen.getByLabelText('Invoice currency')).toHaveValue('USD')
    expect(screen.getByLabelText('Linked shipment')).toHaveValue('shp-05')
  })

  it('keeps a linked shipment that is not in the list selected as Linked shipment (not in list)', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const orphan: BRCRecord = { ...merRecords[1], id: 'orphan', invoice_no: 'ORPH-1', shipment_id: 'gone' }
    render(<BRCFIRCView {...makeProps({ records: [orphan] })} />)
    await user.click(within(rowFor('ORPH-1')).getByRole('button', { name: /^Edit / }))
    expect(screen.getByLabelText('Linked shipment')).toHaveDisplayValue('Linked shipment (not in list)')
  })

  it('says so when the shipments could not be loaded, and still lets the record be saved without a link', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ shipments: [], shipmentsStatus: 'error', onSave })} />)
    await user.click(openAddButton())
    expect(screen.getByText('Could not load your shipments. You can still save without a link.')).toBeInTheDocument()
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('adds the form currency to the currency list when it is not one of the usual ones', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const inr: BRCRecord = { ...merRecords[2], id: 'inr-row', invoice_no: 'INR-1' }
    render(<BRCFIRCView {...makeProps({ records: [inr] })} />)
    await user.click(within(rowFor('INR-1')).getByRole('button', { name: /^Edit / }))
    const currency = screen.getByLabelText('Invoice currency')
    expect(currency).toHaveValue('INR')
    expect(within(currency).getAllByRole('option').map(o => o.textContent)).toEqual([
      'USD', 'EUR', 'GBP', 'AED', 'JPY', 'AUD', 'SGD', 'INR',
    ])
  })
})

// ---- Invoice picker (08-04, D-04) -------------------------------------------

const INV_A = { id: 'inv-a', number: 'INV-12', date: '2026-08-08', currency: 'EUR', total: 900 }
const INV_B = { id: 'inv-b', number: 'INV-13', date: '2026-08-20', currency: 'EUR', total: 100 }
const LABEL_A = 'INV-12 · 8 Aug 2026 · EUR'
const LABEL_B = 'INV-13 · 20 Aug 2026 · EUR'
/** Invoices by shipment: the picker must ask for the chosen shipment's own list only. */
const BY_SHIPMENT: Record<string, typeof INV_A[]> = { 'shp-05': [INV_A, INV_B], 'shp-02': [] }
const loaderFor = (table: Record<string, typeof INV_A[]> = BY_SHIPMENT) =>
  vi.fn(async (shipmentId: string) => table[shipmentId] ?? [])

describe('BRCFIRCView invoice picker (tracer)', () => {
  it('lists only the chosen shipment invoices, and saves the chosen one by id', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    const loadInvoices = loaderFor()
    render(<BRCFIRCView {...makeProps({ onSave, loadInvoices })} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-05')
    await waitFor(() => expect(loadInvoices).toHaveBeenCalledWith('shp-05'))
    expect(loadInvoices).toHaveBeenCalledTimes(1)
    const picker = screen.getByLabelText('Linked invoice')
    await waitFor(() => expect(within(picker).getAllByRole('option')).toHaveLength(3))
    expect(within(picker).getAllByRole('option').map(o => o.textContent)).toEqual(['No invoice chosen', LABEL_A, LABEL_B])
    await user.selectOptions(picker, 'inv-b')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect((onSave.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({
      shipment_id: 'shp-05', invoice_id: 'inv-b',
    })
  })

  it('clears the chosen invoice when the shipment changes', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps({ loadInvoices: loaderFor() })} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-05')
    await waitFor(() => expect(within(screen.getByLabelText('Linked invoice')).getAllByRole('option')).toHaveLength(3))
    await user.selectOptions(screen.getByLabelText('Linked invoice'), 'inv-a')
    expect(screen.getByLabelText('Linked invoice')).toHaveValue('inv-a')
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-02')
    expect(screen.getByLabelText('Linked invoice')).not.toHaveValue('inv-a')
  })

  it('shows a linked record by its invoice number in the list', () => {
    setViewport(1280)
    const linked: BRCRecord = {
      ...merRecords[1], id: 'lk', invoice_no: null, document_no: null, invoice_id: 'inv-a',
      invoice: { number: 'INV-LINKED-1', date: '2026-08-08', currency: 'EUR', total: 900 },
    }
    render(<BRCFIRCView {...makeProps({ records: [linked] })} />)
    expect(within(table()).getByText('INV-LINKED-1')).toBeInTheDocument()
  })
})

// A shipment with no stored value, so picking it prefills nothing and the amount rules show.
const BARE = { id: 'shp-bare', name: 'Bare shipment', date: '2026-08-01', shipping_bill_no: null, shipment_value: null, value_currency: null, date_source: 'entered' as const }
const BARE_TWO = { ...BARE, id: 'shp-two', name: 'Two invoices' }
const BARE_NONE = { ...BARE, id: 'shp-none', name: 'No invoices' }
const OTHER_INV = { id: 'inv-other', number: 'INV-OTHER', date: '2026-07-01', currency: 'USD', total: 1 }
const RULES: Record<string, typeof INV_A[]> = {
  'shp-bare': [INV_A],
  'shp-two': [INV_A, INV_B],
  'shp-none': [],
  'shp-elsewhere': [OTHER_INV],
}
const rulesProps = (over: Partial<BRCFIRCViewProps> = {}) =>
  makeProps({ shipments: [BARE, BARE_TWO, BARE_NONE], loadInvoices: loaderFor(RULES), ...over })

describe('BRCFIRCView invoice picker rules (08-04)', () => {
  it('selects the only invoice when the shipment is chosen, filling the date and currency but not the amount', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...rulesProps()} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-bare')
    await waitFor(() => expect(screen.getByLabelText('Linked invoice')).toHaveValue('inv-a'))
    expect(screen.getByLabelText('Invoice date')).toHaveValue('08/08/2026')
    expect(screen.getByLabelText('Invoice currency')).toHaveValue('EUR')
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(null)
  })

  it('selects nothing when the shipment has two or more invoices', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...rulesProps()} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-two')
    await waitFor(() => expect(within(screen.getByLabelText('Linked invoice')).getAllByRole('option')).toHaveLength(3))
    expect(screen.getByLabelText('Linked invoice')).toHaveValue('')
    expect(screen.getByLabelText('Invoice date')).toHaveValue('')
  })

  it('says so when the shipment has no invoices', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...rulesProps()} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-none')
    expect(await screen.findByText('No invoices on this shipment yet')).toBeInTheDocument()
    expect(screen.getByLabelText('Linked invoice')).toBeDisabled()
  })

  it('asks for the shipment first, with the picker disabled', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...rulesProps()} />)
    await user.click(openAddButton())
    expect(screen.getByText('Pick the shipment first')).toBeInTheDocument()
    expect(screen.getByLabelText('Linked invoice')).toBeDisabled()
  })

  it('says so when the invoices could not be loaded, and the record can still be saved without a link', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    const loadInvoices = vi.fn(async () => { throw new Error('boom') })
    render(<BRCFIRCView {...rulesProps({ loadInvoices, onSave })} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-bare')
    expect(await screen.findByText("Could not load this shipment's invoices. You can still save without a link.")).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('asks for the chosen shipment only, never another shipment (M14)', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const loadInvoices = loaderFor(RULES)
    render(<BRCFIRCView {...rulesProps({ loadInvoices })} />)
    await user.click(openAddButton())
    await user.selectOptions(screen.getByLabelText('Linked shipment'), 'shp-two')
    await waitFor(() => expect(within(screen.getByLabelText('Linked invoice')).getAllByRole('option')).toHaveLength(3))
    expect(loadInvoices.mock.calls).toEqual([['shp-two']])
    expect(within(screen.getByLabelText('Linked invoice')).queryByText(/INV-OTHER/)).toBeNull()
  })

  it('does not select an invoice by itself when an existing record is opened', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const rec: BRCRecord = { ...merRecords[1], id: 'old', invoice_no: 'OLD-1', shipment_id: 'shp-bare', invoice_id: null }
    render(<BRCFIRCView {...rulesProps({ records: [rec] })} />)
    await user.click(within(rowFor('OLD-1')).getByRole('button', { name: /^Edit / }))
    await waitFor(() => expect(within(screen.getByLabelText('Linked invoice')).getAllByRole('option')).toHaveLength(2))
    expect(screen.getByLabelText('Linked invoice')).toHaveValue('')
  })
})

describe('BRCFIRCView form without a typed invoice number (08-04)', () => {
  it('has no Invoice no field, and no required marks on the invoice date or amount', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...rulesProps()} />)
    await user.click(openAddButton())
    expect(screen.queryByLabelText('Invoice no')).toBeNull()
    expect(screen.getByLabelText('Invoice date')).not.toBeRequired()
    expect(screen.getByLabelText('Invoice amount')).not.toBeRequired()
  })

  it('shows an older typed invoice no read-only with Not linked, and never writes it back', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    const rec: BRCRecord = { ...merRecords[1], id: 'old', invoice_no: 'OLD-1', invoice_id: null }
    render(<BRCFIRCView {...rulesProps({ records: [rec], onSave })} />)
    await user.click(within(rowFor('OLD-1')).getByRole('button', { name: /^Edit / }))
    const form = panel('Edit BRC / FIRC record')
    expect(within(form).getByText('OLD-1')).toBeInTheDocument()
    expect(within(form).getByText('Not linked')).toBeInTheDocument()
    expect(within(form).queryByRole('textbox', { name: /Invoice no/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(Object.keys((onSave.mock.calls[0] as unknown as [Record<string, unknown>])[0])).not.toContain('invoice_no')
  })

  it('saves a record that has only a realisation date and a BRC/FIRC number, with no amount (null, not 0)', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...rulesProps({ onSave })} />)
    await user.click(openAddButton())
    await user.type(screen.getByLabelText('Document / BRC no'), 'BRC/9')
    await user.type(screen.getByLabelText('Realisation date'), '25/09/2026')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect((onSave.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({
      document_no: 'BRC/9', realization_date: '2026-09-25', invoice_date: null, invoice_amount: null, invoice_id: null,
    })
  })

  it('still refuses a typed amount of zero', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...rulesProps({ onSave })} />)
    await user.click(openAddButton())
    await user.type(screen.getByLabelText('Invoice amount'), '0')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(screen.getByText('Enter an amount above zero, or leave it empty.')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('BRCFIRCView row amount from the linked invoice (08-04, OQ4)', () => {
  const base: BRCRecord = { ...merRecords[1], id: 'amt', invoice_no: null, document_no: 'DOC-AMT', invoice_amount: null, invoice_currency: null }
  const linked = { number: 'INV-12', date: '2026-08-08', currency: 'EUR', total: 900 }

  it('shows the linked invoice total labelled as coming from that invoice', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ records: [{ ...base, invoice_id: 'i', invoice: linked }] })} />)
    const row = rowFor('INV-12')
    expect(within(row).getByText(/from invoice INV-12/)).toBeInTheDocument()
    expect(within(row).getByText(/900/)).toBeInTheDocument()
  })

  it('shows No data yet when the record has no amount and no invoice total', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ records: [{ ...base, invoice: null }] })} />)
    expect(within(rowFor('DOC-AMT')).getByText('No data yet')).toBeInTheDocument()
  })

  it('shows the record own amount, with no invoice label, when it has one', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ records: [{ ...base, invoice_amount: 5000, invoice_currency: 'USD', invoice: linked }] })} />)
    const row = rowFor('INV-12')
    expect(within(row).getByText(/5,000/)).toBeInTheDocument()
    expect(within(row).queryByText(/from invoice/)).toBeNull()
  })

  it('marks an older typed invoice no as Not linked in the list', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ records: [{ ...merRecords[1], id: 'leg', invoice_no: 'LEG-1', invoice_id: null, invoice: null }] })} />)
    expect(within(rowFor('LEG-1')).getByText('Not linked')).toBeInTheDocument()
  })
})

describe('BRCFIRCView form layout', () => {
  it('uses two columns on desktop', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    const grid = panel(ADD).querySelector('[data-part="fields"]') as HTMLElement
    expect(grid).toHaveAttribute('data-columns', '2')
  })

  it('is a one-column dialog sheet at 390px, and its footer sits in ds-dialog__footer (WR-12)', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    const dialog = screen.getByRole('dialog', { name: ADD })
    expect(dialog.closest('section.ds-form-panel')).toBeNull()
    expect(dialog.querySelector('[data-part="fields"]') as HTMLElement).toHaveAttribute('data-columns', '1')
    const footer = dialog.querySelector('.ds-dialog__footer') as HTMLElement
    expect(within(footer).getByRole('button', { name: 'Save record' })).toBeInTheDocument()
    expect(within(footer).getByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
  })

  it('puts no inline width or padding on the panel, so the phone sheet rule in ds.css can win', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    const form = panel(ADD)
    expect(form.style.width).toBe('')
    expect(form.style.padding).toBe('')
    expect(form.style.margin).toBe('')
  })
})

describe('BRCFIRCView write controls (DS-09 readiness)', () => {
  const scope = (readOnly: boolean) => ({ readOnly, pending: false, reason: readOnly ? 'View only - ask the owner' : null, noteId: null })

  it('greys Add, Edit and Delete inside a read-only scope', () => {
    setViewport(1280)
    render(
      <ReadOnlyContext.Provider value={scope(true)}>
        <BRCFIRCView {...makeProps()} />
      </ReadOnlyContext.Provider>,
    )
    expect(openAddButton()).toHaveAttribute('aria-disabled', 'true')
    for (const b of screen.getAllByRole('button', { name: /^Edit / })) expect(b).toHaveAttribute('aria-disabled', 'true')
    for (const b of screen.getAllByRole('button', { name: /^Delete / })) expect(b).toHaveAttribute('aria-disabled', 'true')
  })

  it('greys the empty-state add button too', () => {
    setViewport(1280)
    render(
      <ReadOnlyContext.Provider value={scope(true)}>
        <BRCFIRCView {...makeProps({ records: [] })} />
      </ReadOnlyContext.Provider>,
    )
    for (const b of screen.getAllByRole('button', { name: ADD })) expect(b).toHaveAttribute('aria-disabled', 'true')
  })

  it('greys Save record too', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    function Locking() {
      const [locked, setLocked] = useState(false)
      return (
        <ReadOnlyContext.Provider value={scope(locked)}>
          <button type="button" onClick={() => setLocked(true)}>lock the scope</button>
          <BRCFIRCView {...makeProps()} />
        </ReadOnlyContext.Provider>
      )
    }
    render(<Locking />)
    await user.click(openAddButton())
    expect(screen.getByRole('button', { name: 'Save record' })).not.toHaveAttribute('aria-disabled')
    await user.click(screen.getByRole('button', { name: 'lock the scope' }))
    expect(screen.getByRole('button', { name: 'Save record' })).toHaveAttribute('aria-disabled', 'true')
  })
})

// ---- States and delete (Task 3) -------------------------------------------

const NO_COMPANY = 'Sign in and complete your company profile to track bank realisation.'

describe('BRCFIRCView loading', () => {
  it('shows four en dashes, no zero or none overdue, a busy skeleton of five rows, and no table or empty state', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps({ status: 'loading', records: [] })} />)
    const values = Array.from(container.querySelectorAll('.ds-stats__cell [data-part="value"]')).map(e => e.textContent)
    expect(values).toEqual(['–', '–', '–', '–'])
    for (const sub of Array.from(container.querySelectorAll('[data-part="sub"]'))) expect(sub.textContent).toBe('')
    expect(container.textContent).not.toMatch(/₹0|none overdue/)
    const skeleton = container.querySelector('[data-variant="rows"][aria-busy="true"]') as HTMLElement
    expect(skeleton).not.toBeNull()
    expect(skeleton.querySelectorAll('.ds-skeleton')).toHaveLength(5)
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('No BRC / FIRC records yet')).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('shows skeleton cards at 390px', () => {
    setViewport(390)
    const { container } = render(<BRCFIRCView {...makeProps({ status: 'loading', records: [] })} />)
    const skeleton = container.querySelector('[data-variant="cards"][aria-busy="true"]') as HTMLElement
    expect(skeleton.querySelectorAll('[data-part="card"]')).toHaveLength(5)
  })

  it('keeps the FEMA note on screen while loading (the live tracker does), without the over-one-year sentence', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ status: 'loading', records: [] })} />)
    expect(screen.getByText(REALISATION_NOTE)).toBeInTheDocument()
  })

  it('waits only on the deadline stat while the shipments load', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ shipmentsStatus: 'loading' })} />)
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent('–')
    expect(statCell('Past realisation deadline').querySelector('[data-part="sub"]')?.textContent).toBe('')
    expect(statCell('Total invoiced').querySelector('[data-part="value"]')).toHaveTextContent('EUR 27,650')
    expect(statCell('Fully realised').querySelector('[data-part="value"]')).toHaveTextContent('₹1.03')
    expect(statCell('Pending / partial').querySelector('[data-part="value"]')).toHaveTextContent('6')
  })
})

describe('BRCFIRCView load failed', () => {
  it('shows only the header and the error with Retry loading, which calls onRetryLoad once', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onRetryLoad = vi.fn()
    const { container } = render(<BRCFIRCView {...makeProps({ status: 'error', records: [], onRetryLoad })} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your BRC / FIRC records.")
    expect(container.querySelector('.ds-stats')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.querySelector('[aria-busy="true"]')).toBeNull()
    expect(screen.queryByText('No BRC / FIRC records yet')).toBeNull()
    expect(container.textContent).not.toMatch(/₹0|none overdue|0 invoices/)
    expect(screen.queryByText(REALISATION_NOTE)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(onRetryLoad).toHaveBeenCalledTimes(1)
  })

  it('keeps the Add action in the header, and the form opens from it', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps({ status: 'error', records: [] })} />)
    await user.click(openAddButton())
    expect(panel(ADD)).toBeInTheDocument()
  })
})

describe('BRCFIRCView empty', () => {
  it('shows the empty state with a secondary button that opens the form, and keeps the one primary in the header', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const { container } = render(<BRCFIRCView {...makeProps({ records: [] })} />)
    expect(screen.getByRole('heading', { level: 2, name: 'No BRC / FIRC records yet' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Add a record for each shipment your bank has certified. The tracker then shows what is still waiting to be realised.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    const adds = screen.getAllByRole('button', { name: ADD })
    expect(adds.map(b => b.getAttribute('data-variant'))).toEqual(['primary', 'secondary'])
    expect((container.querySelector('.ds-page-header') as HTMLElement).contains(adds[0])).toBe(true)
    await user.click(adds[1])
    expect(panel(ADD)).toBeInTheDocument()
  })

  it('shows honest stats for zero records: a dash for amounts and 0 invoices only after the load', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ records: [] })} />)
    expect(statCell('Total invoiced').querySelector('[data-part="value"]')).toHaveTextContent('—')
    expect(statCell('Total invoiced').querySelector('[data-part="sub"]')).toHaveTextContent('0 invoices')
  })
})

describe('BRCFIRCView no company', () => {
  it('shows the sign-in note in an info banner, with no stats, table or add action', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps({ status: 'no-company', records: [] })} />)
    const note = screen.getByText(NO_COMPANY)
    expect(note.parentElement).toHaveAttribute('role', 'status')
    expect(container.querySelector('.ds-stats')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('button', { name: ADD })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })
})

describe('BRCFIRCView delete', () => {
  const OPEN = 'MTA/26-27/0041'

  async function askToDelete(user: ReturnType<typeof userEvent.setup>) {
    await user.click(within(rowFor(OPEN)).getByRole('button', { name: /^Delete / }))
  }

  it('opens a confirmation naming the invoice, with focus on Keep record', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await askToDelete(user)
    const dialog = screen.getByRole('dialog', { name: 'Delete this record?' })
    expect(dialog).toHaveTextContent(`This removes ${OPEN} from your BRC / FIRC list. It can't be undone.`)
    expect(within(dialog).getByRole('button', { name: 'Keep record' })).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'Delete record' })).toHaveAttribute('data-variant', 'danger')
    expect(within(dialog).getByRole('button', { name: 'Keep record' })).toHaveAttribute('data-variant', 'secondary')
  })

  it('Keep record closes it without calling onDelete', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onDelete = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    await askToDelete(user)
    await user.click(screen.getByRole('button', { name: 'Keep record' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('Escape also keeps the record', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onDelete = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    await askToDelete(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('Delete record calls onDelete once with the row id, is busy while pending, and ignores a second click', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const pending = deferred<boolean>()
    const onDelete = vi.fn(() => pending.promise)
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    await askToDelete(user)
    const confirm = screen.getByRole('button', { name: 'Delete record' })
    await user.click(confirm)
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledWith('brc-01')
    expect(screen.getByRole('button', { name: 'Delete record' })).toHaveAttribute('aria-busy', 'true')
    pending.resolve(true)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Could not delete this record. It is still saved; try again.')).toBeNull()
  })

  it('closes the dialog and shows the error banner when onDelete resolves false, leaving the row', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onDelete = vi.fn(async () => false)
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    await askToDelete(user)
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not delete this record. It is still saved; try again.')
    expect(rowFor(OPEN)).toBeInTheDocument()
    const strip = document.querySelector('.ds-stats') as HTMLElement
    expect(alert.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('treats a rejected delete like a failed one', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onDelete = vi.fn(async () => {
      throw new Error('network')
    })
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    await askToDelete(user)
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    expect(await screen.findByText('Could not delete this record. It is still saved; try again.')).toBeInTheDocument()
  })

  it('clears the error when another delete starts', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onDelete = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    await askToDelete(user)
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    expect(await screen.findByText('Could not delete this record. It is still saved; try again.')).toBeInTheDocument()
    await askToDelete(user)
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(screen.queryByText('Could not delete this record. It is still saved; try again.')).toBeNull())
  })

  it('uses the document no in the confirmation when a record has no invoice no, and a plain sentence when it has neither', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const noInvoice: BRCRecord = { ...merRecords[1], id: 'x1', invoice_no: null, document_no: 'DOC-77' }
    const nothing: BRCRecord = { ...merRecords[1], id: 'x2', invoice_no: null, document_no: null }
    render(<BRCFIRCView {...makeProps({ records: [noInvoice, nothing] })} />)
    const rows = within(table()).getAllByRole('row').slice(1)
    await user.click(within(rows[0] as HTMLElement).getByRole('button', { name: /^Delete / }))
    expect(screen.getByRole('dialog')).toHaveTextContent("This removes DOC-77 from your BRC / FIRC list. It can't be undone.")
    await user.click(screen.getByRole('button', { name: 'Keep record' }))
    await user.click(within(rows[1] as HTMLElement).getByRole('button', { name: /^Delete / }))
    expect(screen.getByRole('dialog')).toHaveTextContent("This removes this record from your BRC / FIRC list. It can't be undone.")
  })

  it('works from a phone card too', async () => {
    setViewport(390)
    const user = userEvent.setup()
    const onDelete = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onDelete })} />)
    const card = screen.getByText(OPEN).closest('article') as HTMLElement
    await user.click(within(card).getByRole('button', { name: /^Delete / }))
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    expect(onDelete).toHaveBeenCalledWith('brc-01')
  })
})

describe('BRCDemoPage', () => {
  it('renders the view with the Meridian records and a noindex meta in head', () => {
    setViewport(1280)
    const { unmount } = render(<BRCDemoPage />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(table()).getAllByRole('row')).toHaveLength(1 + merRecords.length)
    const metas = document.head.querySelectorAll('meta[name="robots"]')
    expect(metas).toHaveLength(1)
    expect(metas[0].getAttribute('content')).toBe('noindex, nofollow')
    unmount()
    expect(document.head.querySelectorAll('meta[name="robots"]')).toHaveLength(0)
  })

  it('has a labelled radio group Preview state with the eight options', () => {
    setViewport(1280)
    render(<BRCDemoPage />)
    const group = screen.getByRole('radiogroup', { name: 'Preview state' })
    const names = within(group).getAllByRole('radio').map(r => (r as HTMLInputElement).labels?.[0]?.textContent)
    expect(names).toEqual([
      'Ready', 'Loading', 'Empty', 'Load failed', 'No company', 'Shipments loading', 'Saves fail', 'Deletes fail',
    ])
    expect(within(group).getByRole('radio', { name: 'Ready' })).toBeChecked()
    // Preview chrome only: no heading element of its own.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
    await user.click(within(screen.getByRole('radiogroup', { name: 'Preview state' })).getByRole('radio', { name }))
  }

  it('Loading shows the loading state of the view', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'Loading')
    expect(screen.queryByRole('table')).toBeNull()
    expect(document.querySelectorAll('.ds-stats__cell [data-part="value"]')).toHaveLength(4)
    expect(document.body.textContent).not.toMatch(/₹0|none overdue/)
  })

  it('Empty shows the empty state, and Ready brings the Meridian rows back', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'Empty')
    expect(screen.getByRole('heading', { level: 2, name: 'No BRC / FIRC records yet' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    await choose(user, 'Ready')
    expect(within(table()).getAllByRole('row')).toHaveLength(1 + merRecords.length)
  })

  it('Load failed shows the error, and Retry loading goes back to Ready', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'Load failed')
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your BRC / FIRC records.")
    await user.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(screen.getByRole('radio', { name: 'Ready' })).toBeChecked()
    expect(within(table()).getAllByRole('row')).toHaveLength(1 + merRecords.length)
  })

  it('No company shows the sign-in note', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'No company')
    expect(screen.getByText('Sign in and complete your company profile to track bank realisation.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('Shipments loading makes only the deadline stat wait', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'Shipments loading')
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent('–')
    expect(statCell('Total invoiced').querySelector('[data-part="value"]')).not.toHaveTextContent('–')
  })

  it('a simulated save adds the record to the table', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await user.click(openAddButton())
    await user.type(screen.getByLabelText('Document / BRC no'), 'NEW-DEMO-1')
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(await within(table()).findByText('NEW-DEMO-1', {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: ADD })).toBeNull()
  })

  it('Saves fail makes the simulated save fail and keep the form', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'Saves fail')
    await user.click(openAddButton())
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(await screen.findByText(/Couldn't save -/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.getByLabelText('Invoice amount')).toHaveValue(5000)
  })

  it('Deletes fail makes the simulated delete fail and keep the row', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await choose(user, 'Deletes fail')
    await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Delete / }))
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    expect(
      await screen.findByText('Could not delete this record. It is still saved; try again.', {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(rowFor('MTA/26-27/0041')).toBeInTheDocument()
  })

  it('a simulated delete removes the row', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCDemoPage />)
    await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Delete / }))
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(within(table()).queryByText('MTA/26-27/0041')).toBeNull(), { timeout: 3000 })
  })
})

// ---- Ledger fit and shipments wait (plan 02.1-08 task 1: limitations a and c, WR-03) ----

describe('BRCFIRCView ledger fit (limitation a)', () => {
  it('pins the Actions column to the right edge so Delete is never clipped', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const th = within(table()).getByRole('columnheader', { name: 'Actions' })
    expect(th.style.position).toBe('sticky')
    expect(th.style.right).toMatch(/^0(px)?$/)
    for (const row of within(table()).getAllByRole('row').slice(1)) {
      const cell = (row as HTMLTableRowElement).cells[8]
      expect(cell.style.position).toBe('sticky')
      expect(cell.style.right).toMatch(/^0(px)?$/)
    }
  })

  it('cuts the Invoice no at 120px with the full value in the title', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const id = rowFor('EXP/2026-27/MTA/000123456789').cells[1].querySelector('.ds-id') as HTMLElement
    expect(id.style.maxWidth).toBe('120px')
    expect(id).toHaveAttribute('title', 'EXP/2026-27/MTA/000123456789')
  })

  it('lets the Realise by cell wrap (no nowrap), so it can break at "or"', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    for (const row of within(table()).getAllByRole('row').slice(1)) {
      expect((row as HTMLTableRowElement).cells[4].style.whiteSpace).not.toBe('nowrap')
    }
  })
})

describe('BRCFIRCView phone card labels (limitation c)', () => {
  it('keeps every label on one line', () => {
    setViewport(390)
    render(<BRCFIRCView {...makeProps()} />)
    const card = screen.getByText('MTA/26-27/0012').closest('article') as HTMLElement
    for (const dt of Array.from(card.querySelectorAll('dt'))) {
      expect(dt).toHaveStyle({ whiteSpace: 'nowrap', flexShrink: '0' })
    }
  })
})

describe('BRCFIRCView waits for shipments before stating a deadline (WR-03)', () => {
  const realiseCells = () =>
    within(table()).getAllByRole('row').slice(1).map(r => (r as HTMLTableRowElement).cells[4])

  it('shows only the pending dash and no badge in Realise by while shipments load', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ shipments: [], shipmentsStatus: 'loading' })} />)
    for (const cell of realiseCells()) {
      expect(cell.textContent).toBe(PENDING)
      expect(cell.querySelector('.ds-badge')).toBeNull()
    }
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent(PENDING)
  })

  it('does the same on a phone card', () => {
    setViewport(390)
    render(<BRCFIRCView {...makeProps({ shipments: [], shipmentsStatus: 'loading' })} />)
    const card = screen.getByText('MTA/26-27/0041').closest('article') as HTMLElement
    const dd = Array.from(card.querySelectorAll('dt')).find(d => d.textContent === 'Realise by')
      ?.nextElementSibling as HTMLElement
    expect(dd.textContent).toBe(PENDING)
    expect(dd.querySelector('.ds-badge')).toBeNull()
  })

  it('does not print the over-one-year sentence from a guessed date while shipments load', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ shipments: [], shipmentsStatus: 'loading' })} />)
    expect(screen.getByText(REALISATION_NOTE)).toBeInTheDocument()
    expect(screen.queryByText(/If proceeds stay unrealised/)).toBeNull()
  })

  it('on a failed shipments load, warns, shows the invoice-date estimate with no badge, and keeps the stat waiting', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ shipments: [], shipmentsStatus: 'error' })} />)
    const warning = screen.getByText(
      "Couldn't load your shipments. Realise by dates below are worked out from invoice dates and show no status until shipments load.",
    )
    expect(warning.parentElement).toHaveAttribute('role', 'status')
    expect(warning.compareDocumentPosition(table()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const cell of realiseCells()) {
      expect(cell.querySelector('.ds-badge')).toBeNull()
      expect(cell.textContent).not.toBe(PENDING)
    }
    expect(rowFor('MTA/26-27/0041').cells[4].textContent).toContain('estimated from invoice date')
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent(PENDING)
    expect(screen.queryByText(/If proceeds stay unrealised/)).toBeNull()
  })

  it('ignores a stale shipment list when the load failed, so no date is worked out from it', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ shipmentsStatus: 'error' })} />)
    expect(rowFor('MTA/26-27/0041').cells[4].textContent).toContain('estimated from invoice date')
    expect(rowFor('MTA/26-27/0041').cells[4].textContent).not.toContain('from shipping bill')
  })

  it('shows no warning, and today\'s dates and badges, once shipments are ready', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    expect(screen.queryByText(/Couldn't load your shipments/)).toBeNull()
    expect(rowFor('MTA/25-26/0388').cells[4].querySelector('.ds-badge')).toHaveTextContent('5 days left')
  })

  it('shows no shipments warning when there are no records to date', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps({ records: [], shipments: [], shipmentsStatus: 'error' })} />)
    expect(screen.queryByText(/Couldn't load your shipments/)).toBeNull()
  })
})

// ---- Form and dialog behaviour (plan 02.1-08 task 2: WR-04, WR-09, WR-10, WR-12, IN-03, IN-10, IN-11) ----

const DATE_ERROR = 'Enter a date as dd/mm/yyyy.'
const editButton = (no: string) => within(rowFor(no)).getByRole('button', { name: /^Edit / })

describe('BRCFIRCView date validity gate (WR-04, T-02.1-16)', () => {
  it('blocks Save on an impossible date, focuses that field, shows the format error, and saves once it is fixed', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    const confirmed = screen.getByLabelText('Due date confirmed by AD bank')
    await user.type(confirmed, '31/02/2026')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(confirmed).toHaveFocus()
    expect(screen.getByText(DATE_ERROR)).toBeInTheDocument()
    await user.clear(confirmed)
    await user.type(confirmed, '30/11/2026')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect((onSave.mock.calls[0] as unknown as [Record<string, unknown>])[0].ad_confirmed_due_date).toBe('2026-11-30')
  })

  it('blocks Save on a half-typed date, marks every such field, and focuses the first in form order', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.type(screen.getByLabelText('AD bank extension: new due date'), '31/1')
    await user.type(screen.getByLabelText('Realisation date'), '12/0')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Realisation date')).toHaveFocus()
    expect(screen.getAllByText(DATE_ERROR)).toHaveLength(2)
  })

  it('does not block a form whose date fields are empty or complete', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.type(screen.getByLabelText('Realisation date'), '20/09/2026')
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })
})

describe('BRCFIRCView focus return (WR-09)', () => {
  it('returns focus to the Edit button that opened the panel after Discard', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    const edit = editButton('MTA/26-27/0041')
    await user.click(edit)
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(edit).toHaveFocus()
  })

  it('returns focus to the Add button after a successful Add save', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    const add = openAddButton()
    await user.click(add)
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: ADD })).toBeNull())
    expect(add).toHaveFocus()
  })

  it('returns focus to the opener after Escape on the phone sheet', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    const add = openAddButton()
    await user.click(add)
    expect(screen.getByRole('dialog', { name: ADD })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(add).toHaveFocus()
  })

  it('sends focus to the Add button when the opener has gone, and closes the panel (IN-11)', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    function Live() {
      const [records, setRecords] = useState(merRecords)
      return (
        <BRCFIRCView
          {...makeProps({
            records,
            onDelete: async id => {
              setRecords(rs => rs.filter(r => r.id !== id))
              return true
            },
          })}
        />
      )
    }
    render(<Live />)
    await user.click(editButton('MTA/26-27/0041'))
    expect(panel('Edit BRC / FIRC record')).toBeInTheDocument()
    await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Delete / }))
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 2, name: 'Edit BRC / FIRC record' })).toBeNull())
    expect(within(table()).queryByText('MTA/26-27/0041')).toBeNull()
    expect(openAddButton()).toHaveFocus()
  })

  it('keeps the panel open when deleting a different record than the one being edited', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(editButton('MTA/26-27/0041'))
    await user.click(within(rowFor('MTA/24-25/0117')).getByRole('button', { name: /^Delete / }))
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(panel('Edit BRC / FIRC record')).toBeInTheDocument()
  })

  it('keeps the panel open when the delete of the edited record fails', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps({ onDelete: vi.fn(async () => false) })} />)
    await user.click(editButton('MTA/26-27/0041'))
    await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Delete / }))
    await user.click(screen.getByRole('button', { name: 'Delete record' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(panel('Edit BRC / FIRC record')).toBeInTheDocument()
  })
})

describe('BRCFIRCView row action names (WR-10)', () => {
  it('names Edit and Delete after the record, and no two rows share a name', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const names: string[] = []
    for (const r of merRecords) {
      const label = r.invoice_no || r.document_no
      const row = rowFor(label as string)
      const buttons = within(row).getAllByRole('button')
      expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual([`Edit ${label}`, `Delete ${label}`])
      names.push(...buttons.map(b => b.getAttribute('aria-label') as string))
    }
    expect(new Set(names).size).toBe(names.length)
  })

  it('falls back to "record" when a row has neither an invoice no nor a document no', () => {
    setViewport(1280)
    const nothing: BRCRecord = { ...merRecords[1], id: 'x2', invoice_no: null, document_no: null }
    render(<BRCFIRCView {...makeProps({ records: [nothing] })} />)
    expect(screen.getByRole('button', { name: 'Edit record' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete record' })).toBeInTheDocument()
  })

  it('names the phone card actions the same way', () => {
    setViewport(390)
    render(<BRCFIRCView {...makeProps()} />)
    expect(screen.getByRole('button', { name: 'Edit MTA/26-27/0041' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete MTA/26-27/0041' })).toBeInTheDocument()
  })
})

describe('BRCFIRCView phone form is a dialog (WR-12)', () => {
  it('opens Add as a modal dialog holding the fields and a footer with Save, Discard and the save status', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps({ onSave: vi.fn(async () => false) })} />)
    await user.click(openAddButton())
    const dialog = screen.getByRole('dialog', { name: ADD })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(within(dialog).getByLabelText('Invoice date')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Bank name')).toBeInTheDocument()
    const footer = dialog.querySelector('.ds-dialog__footer') as HTMLElement
    expect(within(footer).getByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
    await fillRequired(user)
    await user.click(within(footer).getByRole('button', { name: 'Save record' }))
    expect(await within(footer).findByText(/Couldn't save -/)).toBeInTheDocument()
    expect(within(footer).getByRole('button', { name: 'Retry saving' })).toBeInTheDocument()
  })

  it('opens Edit as a dialog titled Edit BRC / FIRC record, filled from the row', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(screen.getByRole('button', { name: 'Edit MTA/26-27/0041' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit BRC / FIRC record' })
    expect(within(dialog).getByText('MTA/26-27/0041')).toBeInTheDocument()
  })

  it('keeps Tab inside the sheet, so the page behind is not reachable', async () => {
    setViewport(390)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    const dialog = screen.getByRole('dialog', { name: ADD })
    screen.getByRole('button', { name: 'Save record' }).focus()
    await user.tab()
    expect(dialog.contains(document.activeElement)).toBe(true)
    await user.tab({ shift: true })
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(screen.getByRole('button', { name: 'Save record' })).toHaveFocus()
  })

  it('Escape closes the sheet and never calls onSave', async () => {
    setViewport(390)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('Escape does nothing while a save is in flight', async () => {
    setViewport(390)
    const user = userEvent.setup()
    const pending = deferred<boolean>()
    render(<BRCFIRCView {...makeProps({ onSave: vi.fn(() => pending.promise) })} />)
    await user.click(openAddButton())
    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: ADD })).toBeInTheDocument()
    pending.resolve(true)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('leaves the desktop panel inline, with no dialog', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(panel(ADD)).toHaveClass('ds-form-panel')
  })
})

describe('BRCFIRCView logs a thrown save or delete (IN-10)', () => {
  it('logs the error from a throwing onSave and shows the failed state', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const boom = new Error('network down')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(<BRCFIRCView {...makeProps({ onSave: vi.fn(async () => { throw boom }) })} />)
      await user.click(openAddButton())
      await fillRequired(user)
      await user.click(screen.getByRole('button', { name: 'Save record' }))
      expect(await screen.findByText(/Couldn't save -/)).toBeInTheDocument()
      expect(spy.mock.calls.some(args => args.includes(boom))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('logs the error from a throwing onDelete and shows the delete error banner', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const boom = new Error('network down')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(<BRCFIRCView {...makeProps({ onDelete: vi.fn(async () => { throw boom }) })} />)
      await user.click(within(rowFor('MTA/26-27/0041')).getByRole('button', { name: /^Delete / }))
      await user.click(screen.getByRole('button', { name: 'Delete record' }))
      expect(await screen.findByText('Could not delete this record. It is still saved; try again.')).toBeInTheDocument()
      expect(spy.mock.calls.some(args => args.includes(boom))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })
})

describe('BRCFIRCView source hygiene (IN-03)', () => {
  it('holds no literal no-break space; the constant comes from glyphs', () => {
    const source = readFileSync(resolve(__dirname, 'BRCFIRCView.tsx'), 'utf8')
    expect(source.includes(NBSP)).toBe(false)
    expect(source).toMatch(/NBSP[\s\S]*from '@\/lib\/glyphs'/)
  })
})

// ---- WR-02: the view resolves one local "today" per render (plan 02.1-09) --------
describe('BRCFIRCView uses the local calendar day for every deadline (WR-02)', () => {
  const original = process.env.TZ

  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata'
  })

  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const dueOn = (id: string, invoiceNo: string, day: string): BRCRecord => ({
    ...merRecords[3],
    id,
    invoice_no: invoiceNo,
    shipment_id: null,
    ad_confirmed_due_date: day,
  })

  const clockAt = (y: number, m: number, d: number, h: number, min: number) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(y, m, d, h, min))
  }

  const realiseBadge = (invoiceNo: string) => rowFor(invoiceNo).cells[4].querySelector('.ds-badge')

  it('reads "Due today" at 01:30 IST on the due date, not "1 day left"', () => {
    setViewport(1280)
    clockAt(2026, 9, 31, 1, 30)
    render(<BRCFIRCView {...makeProps({ asOf: undefined, records: [dueOn('d1', 'DUE-0', '2026-10-31')], shipments: [] })} />)
    expect(realiseBadge('DUE-0')).toHaveTextContent('Due today')
    expect(realiseBadge('DUE-0')).not.toHaveTextContent('1 day left')
  })

  it('shows the same day in the table badge and the deadline stat', () => {
    setViewport(1280)
    clockAt(2026, 9, 31, 1, 30)
    render(
      <BRCFIRCView
        {...makeProps({
          asOf: undefined,
          shipments: [],
          records: [dueOn('d1', 'DUE-0', '2026-10-31'), dueOn('d2', 'DUE-PAST', '2026-10-30')],
        })}
      />,
    )
    expect(realiseBadge('DUE-0')).toHaveTextContent('Due today')
    expect(realiseBadge('DUE-PAST')).toHaveTextContent('Overdue · 1 day')
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent('1')
  })

  it('moves the table and the stat to the new day together when the clock passes midnight between renders', () => {
    setViewport(1280)
    clockAt(2026, 9, 30, 23, 30)
    const props = makeProps({ asOf: undefined, shipments: [], records: [dueOn('d1', 'DUE-MIDNIGHT', '2026-10-30')] })
    const { rerender } = render(<BRCFIRCView {...props} />)
    expect(realiseBadge('DUE-MIDNIGHT')).toHaveTextContent('Due today')
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent('0')

    vi.setSystemTime(new Date(2026, 9, 31, 0, 30))
    rerender(<BRCFIRCView {...props} />)
    expect(realiseBadge('DUE-MIDNIGHT')).toHaveTextContent('Overdue · 1 day')
    expect(statCell('Past realisation deadline').querySelector('[data-part="value"]')).toHaveTextContent('1')
  })

  it('keeps using the fixed asOf of the demo page', () => {
    setViewport(1280)
    clockAt(2030, 0, 1, 12, 0)
    render(<BRCFIRCView {...makeProps()} />)
    expect(realiseBadge('MTA/25-26/0388')).toHaveTextContent('5 days left')
  })
})

// ---- CR-01, IN-05, IN-06, IN-12 on the live screen (plan 02.1-09) ---------------
describe('BRCFIRCView realisation rule, stat label, shipment dates and amount check (CR-01, IN-05, IN-06, IN-12)', () => {
  it('shows the Meridian EUR invoice of 8 Oct 2026 as due 8 Jul 2027 (nine months), not 8 Oct 2027', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const cell = rowFor('MTA/26-27/0041').cells[4]
    expect(cell.textContent).toContain('8 Jul 2027')
    expect(cell.textContent).not.toContain('8 Oct 2027')
  })

  it('labels the second stat Fully realised and has no stat called Realised', () => {
    setViewport(1280)
    const { container } = render(<BRCFIRCView {...makeProps()} />)
    const labels = Array.from(container.querySelectorAll('.ds-stats__cell')).map(c => (c.firstElementChild as HTMLElement).textContent)
    expect(labels).toContain('Fully realised')
    expect(labels).not.toContain('Realised')
  })

  it('prints the linked-shipment options as 8 Oct 2026, with no ISO date', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    render(<BRCFIRCView {...makeProps()} />)
    await user.click(openAddButton())
    const options = within(screen.getByLabelText('Linked shipment')).getAllByRole('option').map(o => o.textContent as string)
    expect(options).toContain('Antwerp alloy bars · 8 Oct 2026 · SB 7311290')
    for (const o of options) expect(o).not.toMatch(/\d{4}-\d{2}-\d{2}/)
  })

  it.each(['0', '-5'])('refuses an invoice amount of %s with "Enter an amount above zero, or leave it empty." and does not save', async amount => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn(async () => true)
    render(<BRCFIRCView {...makeProps({ onSave })} />)
    await user.click(openAddButton())
    await user.type(screen.getByLabelText('Invoice date'), '01/08/2026')
    await user.type(screen.getByLabelText('Invoice amount'), amount)
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(screen.getByText('Enter an amount above zero, or leave it empty.')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })
})
