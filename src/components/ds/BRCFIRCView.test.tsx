import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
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

import { NBSP, NO_VALUE } from '@/lib/glyphs'
import { MERIDIAN } from './demo-data'
import { BRCFIRCView, type BRCFIRCViewProps } from './BRCFIRCView'
import { BRCDemoPage } from './BRCDemoPage'
import { REALISATION_NOTE, RESTRICTED_NOTE, type BRCRecord, type BRCShipment } from './brc-view-model'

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
    expect(labels).toEqual(['Total invoiced', 'Realised', 'Pending / partial', 'Past realisation deadline'])
  })

  it('prints money per currency, EUR before USD, with INR in lakh and crore form', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    const lines = Array.from(statCell('Total invoiced').querySelectorAll('[data-part="value"]')).map(e => e.textContent)
    expect(lines).toEqual(['EUR 27,650', `₹1.03${NBSP}Cr`, 'USD 67,700'])
    const realised = Array.from(statCell('Realised').querySelectorAll('[data-part="value"]')).map(e => e.textContent)
    expect(realised).toEqual([`₹1.03${NBSP}Cr`])
  })

  it('writes the stat sub-lines with an icon and a word for the deadline stat', () => {
    setViewport(1280)
    render(<BRCFIRCView {...makeProps()} />)
    expect(statCell('Total invoiced').querySelector('[data-part="sub"]')).toHaveTextContent('7 invoices')
    expect(statCell('Realised').querySelector('[data-part="sub"]')).toHaveTextContent('1 realised')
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
})
