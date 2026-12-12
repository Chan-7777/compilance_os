import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'

// 04-09: the separate check screens open inside the Checks stage as tool panels,
// filled from the shipment, with the page's one h1 and shifted headings.

vi.mock('@/lib/api', () => ({
  fetchFTAAgreements: vi.fn(),
  fetchExportSchemes: vi.fn(),
  fetchBatchFTASavings: vi.fn(),
  fetchCountries: vi.fn(),
  fetchIndiaMFNRate: vi.fn(),
  fetchRodtepRateDetailed: vi.fn(),
  reviewExportContract: vi.fn(),
  analyzeLabelVision: vi.fn(),
  reviewDocuments: vi.fn(),
}))
vi.mock('@/lib/eu-documents', () => ({
  generateEUDRDueDiligenceStatement: vi.fn(),
  generateGSPStatement: vi.fn(),
  generateREXDeclaration: vi.fn(),
}))
// CBAMReadiness reads the company's shipments; the shipment tool shell reads the same list for the
// open shipment (its own row, snake_case as the table has it). Every other table is empty.
const SHIPMENT_ROW = {
  id: 'Ab12-Cd34', name: 'Steel pipes batch 7', date: '2026-07-15', date_source: 'entered', shipping_bill_no: null,
  hs_code: '73041900', shipment_value: null, value_currency: null, status: 'pending', product: 'steel',
  country: 'EU', buyer_name: 'Acme GmbH', buyer_id: null,
}
vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'not', 'order', 'limit']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown) =>
      Promise.resolve({ data: table === 'shipments' ? [SHIPMENT_ROW] : [], error: null }).then(ok)
    return b
  }
  return { supabase: { from: (table: string) => builder(table) } }
})
// The shell reads the open shipment's invoices; each test sets what they are.
const invoiceRead = vi.hoisted(() => ({ loadInvoicesFor: vi.fn() }))
vi.mock('./records', async () => ({
  ...(await vi.importActual<typeof import('./records')>('./records')),
  loadInvoicesFor: invoiceRead.loadInvoicesFor,
}))

import { fetchFTAAgreements, fetchExportSchemes, fetchBatchFTASavings, fetchCountries, fetchIndiaMFNRate, fetchRodtepRateDetailed } from '@/lib/api'
import { ChecksStage } from './ChecksStage'
import { DocumentsStage } from './DocumentsStage'
import { ready } from './loadable'
import { ShipmentPageContext } from './page-context'
import { EmbeddedScope } from '@/components/ds/embedded'
import { CBAMReadiness } from '@/components/views/CBAMReadiness'
import { LabelValidator } from '@/components/views/LabelValidator'
import { DocumentReview } from '@/components/views/DocumentReview'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import type { ShipmentTools } from './tools'
import { invoiceDocumentFromRows } from '@/lib/invoice-documents'
import type { CompanyProfile, Shipment } from '@/types'

const profile = { name: 'Acme', products: [] } as unknown as CompanyProfile
const eu = {
  id: 'Ab12-Cd34', name: 'Steel pipes batch 7', product: 'steel', country: 'EU', date: '2026-07-15',
  status: 'pending', riskScore: 20, hsCode: '73041900', gateStatus: 'pending',
} as unknown as Shipment

function toolsOf(over: Partial<ShipmentTools> = {}): ShipmentTools {
  return {
    gate: { result: undefined, loading: false, canRun: true, run: vi.fn() },
    landedCost: { result: undefined, loading: false, failed: false, calculate: vi.fn() },
    hsMismatch: { result: undefined, loading: false, failed: false, check: vi.fn() },
    filing: { result: undefined, loading: false, failed: false, generate: vi.fn() },
    treds: { result: undefined, loading: false, submit: vi.fn() },
    dealPack: { generate: vi.fn() },
    coo: { download: vi.fn() },
    lcTemplate: { downloading: false, download: vi.fn() },
    facts: undefined,
    ...over,
  }
}

// The page's own single h1 stands in for the shipment name.
function Page({ children }: { children: ReactNode }) {
  return (
    <PageShell>
      <PageHeader title="Steel pipes batch 7" />
      {children}
    </PageShell>
  )
}

const USD_INVOICE = invoiceDocumentFromRows(
  { id: 'i-12', kind: 'commercial', status: 'issued', invoice_number: 'INV-12', currency: 'USD', buyer_country: 'EU' },
  [{ invoice_id: 'i-12', line_no: 1, hs_code: '73041900', quantity: 1, unit_price: 45000, amount: 45000 }],
)

// What the shipment page provides: the company the embedded tools read the open shipment under.
const pageCtx = { lockedViews: new Set<never>(), onUpgrade: () => {}, companyId: 'co-1' }

const renderChecks = (s: Shipment, open: string[], tools: ShipmentTools = toolsOf()) =>
  render(
    <ShipmentPageContext.Provider value={pageCtx}>
      <Page>
        <ChecksStage
          shipment={s} companyProfile={profile} tools={tools} current={false}
          toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()}
        />
      </Page>
    </ShipmentPageContext.Provider>,
  )

const bodyOf = (id: string) => document.getElementById(`tool-${id}-body`) as HTMLElement
const levelsIn = (el: HTMLElement) =>
  within(el).queryAllByRole('heading').map((h) => Number(h.tagName.slice(1)))

beforeEach(() => {
  vi.mocked(fetchBatchFTASavings).mockReset()
  invoiceRead.loadInvoicesFor.mockReset()
  invoiceRead.loadInvoicesFor.mockResolvedValue([USD_INVOICE])
  vi.mocked(fetchFTAAgreements).mockResolvedValue({
    agreements: [{ country_code: 'EU', name: 'India-EU FTA', status: 'Under Negotiation', preferential_tariff: false, notes: 'n' }],
  })
  vi.mocked(fetchExportSchemes).mockResolvedValue({ schemes: [{ name: 'RoDTEP', description: 'Remission', status: 'Active' }] })
  vi.mocked(fetchCountries).mockResolvedValue({ countries: [{ code: 'EU', name: 'European Union', flag: '' }] })
  vi.mocked(fetchBatchFTASavings).mockResolvedValue({ results: [] })
  vi.mocked(fetchIndiaMFNRate).mockResolvedValue(null)
  vi.mocked(fetchRodtepRateDetailed).mockResolvedValue({ rate: 0.5, matchType: 'default', matchedHs: null })
})

describe('FTA eligibility inside Checks (04-09, D-05)', () => {
  it('lists the panel after the HS code check, with "Not checked yet" when no gate result exists', () => {
    renderChecks(eu, [])
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles.indexOf('FTA eligibility')).toBeGreaterThan(titles.indexOf('HS code check'))
    expect(screen.getByRole('button', { name: 'Open FTA eligibility' })).toBeInTheDocument()
    const panel = document.getElementById('tool-fta-eligibility') as HTMLElement
    expect(within(panel).getByText('Not checked yet')).toBeInTheDocument()
  })

  it("the result line is the gate's FTA eligibility line when the gate ran this visit", () => {
    const result = {
      shipment_id: 'x', gate_status: 'approved', blocking_reasons: [],
      hs_validation: { valid: true, description: 'ok' },
      fta_eligibility: { eligible: true, in_force: true, agreement: 'India-UAE CEPA', mfn_rate: 5, preferential_rate: 0 },
      coo_requirement: { required: false },
      rules_of_origin: { applicable: false, rule_text: 'n/a' },
      checklist_progress: { completed_items: 1, total_items: 1, completion_percentage: 100, critical_pending: 0 },
      checked_at: '2026-10-28T00:00:00Z',
    } as never
    renderChecks(eu, [], toolsOf({ gate: { result, loading: false, canRun: true, run: vi.fn() } }))
    const panel = document.getElementById('tool-fta-eligibility') as HTMLElement
    expect(within(panel).getByText(/India-UAE CEPA/)).toBeInTheDocument()
    expect(within(panel).queryByText('Not checked yet')).toBeNull()
  })

  it('opens the FTA screen for this destination and HS code: one h1, no heading above h4, none skipped', async () => {
    renderChecks(eu, ['fta-eligibility'])
    expect(await within(bodyOf('fta-eligibility')).findByRole('heading', { level: 4, name: 'Free trade agreements' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(bodyOf('fta-eligibility')).queryByRole('heading', { level: 1 })).toBeNull()
    const levels = levelsIn(bodyOf('fta-eligibility'))
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(4)
    // The screen was filled for the shipment: the RoDTEP rate lookup used its HS code, the table its destination.
    await waitFor(() => expect(fetchRodtepRateDetailed).toHaveBeenCalledWith('73041900'))
    expect(within(bodyOf('fta-eligibility')).getAllByText(/India-EU FTA/).length).toBeGreaterThan(0)
  })
})

describe('FTA eligibility inside Checks uses the shipment\'s invoice (08-06, Pitfall 9)', () => {
  const savedRow = (amount: number) => ({
    country: 'EU', agreement: 'MFN', mfn_rate: 5, preferential_rate: 0, mfn_duty: amount * 0.05, preferential_duty: 0,
    savings: amount * 0.05, rates_loaded: true, mfnSource: 'WTO ADB 2023', check_note: 'n',
  })

  it('computes on the invoice amount in the invoice currency, with no second shipment picker', async () => {
    vi.mocked(fetchBatchFTASavings).mockImplementation(async (_c, amount) => ({ results: [savedRow(amount)] }) as never)
    renderChecks(eu, ['fta-eligibility'])
    const body = bodyOf('fta-eligibility')
    expect(await within(body).findByText('From invoice INV-12')).toBeInTheDocument()
    expect(within(body).getByText('Shipment value (USD)')).toBeInTheDocument()
    expect(fetchBatchFTASavings).toHaveBeenCalledWith(['EU'], 45000, 'steel', '73041900')
    expect(within(body).queryByRole('combobox', { name: 'Shipment' })).toBeNull()
    expect(body.textContent).not.toContain('10,00,000')
    expect(body.textContent).not.toContain('₹')
  })

  it('with no issued invoice says "No invoice yet" and asks for no savings', async () => {
    invoiceRead.loadInvoicesFor.mockResolvedValue([])
    renderChecks(eu, ['fta-eligibility'])
    expect(await within(bodyOf('fta-eligibility')).findByText('No invoice yet')).toBeInTheDocument()
    expect(fetchBatchFTASavings).not.toHaveBeenCalled()
  })
})

describe('FTA source line on the shipment page (04-10)', () => {
  it("shows App's agreement-source line when the page context carries ftaMeta, as Trade Deals does", async () => {
    render(
      <ShipmentPageContext.Provider
        value={{ ...pageCtx, ftaMeta: { source: 'database', updatedAt: new Date().toISOString() } }}
      >
        <Page>
          <ChecksStage
            shipment={eu} companyProfile={profile} tools={toolsOf()} current={false}
            toolOpen={(id) => id === 'fta-eligibility'} onToggleTool={vi.fn()}
          />
        </Page>
      </ShipmentPageContext.Provider>,
    )
    expect(await within(bodyOf('fta-eligibility')).findByText(/Agreement status from your records/)).toBeInTheDocument()
    expect(within(bodyOf('fta-eligibility')).queryByText(/built-in table/)).toBeNull()
  })

  it('without ftaMeta in the context the screen reads its own source, as before', async () => {
    renderChecks(eu, ['fta-eligibility'])
    expect(await within(bodyOf('fta-eligibility')).findByText(/Agreement status from the built-in table/)).toBeInTheDocument()
  })
})

describe('Contract review inside Checks (04-09, D-05)', () => {
  it('lists the panel with "Not reviewed yet" and opens the form for this destination, no h1, headings at h4', () => {
    renderChecks(eu, ['contract-review'])
    const panel = document.getElementById('tool-contract-review') as HTMLElement
    expect(within(panel).getByText('Not reviewed yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close contract review' })).toBeInTheDocument()
    const body = bodyOf('contract-review')
    expect(within(body).getByRole('heading', { level: 4, name: 'Contract details' })).toBeInTheDocument()
    expect(within(body).queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    // The counterparty country is the shipment's destination, not a blank.
    expect(within(body).getByRole('textbox', { name: /counterparty country/i })).toHaveValue('European Union')
  })
})

describe('CBAM and EU rules inside Checks (04-09, D-05)', () => {
  it('an active-CBAM destination says so and opens the EU compliance content: no h1, headings from h4', () => {
    renderChecks(eu, ['cbam-eu'])
    const panel = document.getElementById('tool-cbam-eu') as HTMLElement
    expect(within(panel).getByText('This destination has active CBAM requirements.')).toBeInTheDocument()
    const body = bodyOf('cbam-eu')
    expect(within(body).queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(within(body).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Document drafting', 'Supply chain due diligence'])
    const levels = levelsIn(body)
    expect(levels.length).toBeGreaterThan(0)
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(4)
    expect(within(body).queryByText('CBAM and EU rules apply to EU destinations only.')).toBeNull()
  })

  it('a destination without active CBAM says so and draws no EU tools', () => {
    renderChecks({ ...eu, country: 'US' } as Shipment, ['cbam-eu'])
    const panel = document.getElementById('tool-cbam-eu') as HTMLElement
    expect(within(panel).getByText('No CBAM requirement for this destination.')).toBeInTheDocument()
    const body = bodyOf('cbam-eu')
    expect(within(body).getByText('CBAM and EU rules apply to EU destinations only.')).toBeInTheDocument()
    expect(within(body).queryByRole('tablist')).toBeNull()
    expect(within(body).queryByRole('button')).toBeNull()
  })

  it('CBAMReadiness empty states inside a scope use heading level 5', async () => {
    render(
      <EmbeddedScope>
        <CBAMReadiness product="steel" companyProfile={profile} companyId={null} />
      </EmbeddedScope>,
    )
    expect(await screen.findByRole('heading', { level: 5, name: 'Company profile needed' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 5, name: 'Supplier emissions data' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
  })
})

describe('Label check inside Checks (04-10, D-05)', () => {
  beforeEach(() => localStorage.clear())

  it('lists the panel after CBAM and EU rules with "Not checked yet" and no saved result', () => {
    renderChecks(eu, [])
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles.indexOf('Label check')).toBeGreaterThan(titles.indexOf('CBAM and EU rules'))
    expect(screen.getByRole('button', { name: 'Open label check' })).toBeInTheDocument()
    const panel = document.getElementById('tool-label-check') as HTMLElement
    expect(within(panel).getByText('Not checked yet')).toBeInTheDocument()
  })

  it("the result line is the score saved for this shipment, read from the screen's own storage key", () => {
    localStorage.setItem(
      `label_validation_${eu.id}`,
      JSON.stringify({ score: 80, status: 'warning', country: 'EU', product: 'steel', savedAt: '2026-12-01T00:00:00Z', failedRules: 2, totalRules: 10 }),
    )
    renderChecks(eu, [])
    const panel = document.getElementById('tool-label-check') as HTMLElement
    expect(within(panel).getByText('Label score 80%, saved in this browser')).toBeInTheDocument()
    expect(within(panel).queryByText('Not checked yet')).toBeNull()
  })

  it('a score saved for another shipment is not shown, and a damaged value reads as not checked', () => {
    localStorage.setItem('label_validation_other', JSON.stringify({ score: 100 }))
    localStorage.setItem(`label_validation_${eu.id}`, '{not json')
    renderChecks(eu, [])
    const panel = document.getElementById('tool-label-check') as HTMLElement
    expect(within(panel).getByText('Not checked yet')).toBeInTheDocument()
  })

  it('opens the label checker with no h1, headings from h4, and this shipment already chosen to link', () => {
    renderChecks(eu, ['label-check'])
    const body = bodyOf('label-check')
    expect(within(body).queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(Math.min(...levelsIn(body))).toBeGreaterThanOrEqual(4)
    expect(within(body).getByRole('heading', { level: 4, name: 'Link to shipment' })).toBeInTheDocument()
    expect(within(body).getByRole('combobox', { name: 'Shipment to link' })).toHaveValue(eu.id)
  })

  it('opened from the sidebar the checker starts with no shipment chosen, as before', () => {
    render(
      <LabelValidator
        selectedProduct="steel" selectedCountries={['EU']}
        shipments={[{ id: eu.id, name: eu.name, country: 'EU' }]}
      />,
    )
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Shipment to link' })).toHaveValue('')
  })
})

describe('Document review inside Documents (04-10, D-05)', () => {
  const renderDocs = (s: Shipment, open: string[]) =>
    render(
      <Page>
        <DocumentsStage
          shipment={s} companyProfile={profile} records={{ invoices: ready([]) } as never} tools={toolsOf()}
          toolOpen={(id) => open.includes(id)} onToggleTool={vi.fn()} onRetry={vi.fn()} onJumpToRecord={vi.fn()}
        />
      </Page>,
    )

  it('lists the invoice summary, the packaging line, Document review, Certificate of origin, Deal pack in that order', () => {
    renderDocs(eu, [])
    const invoice = screen.getByText('No invoice linked.')
    const packaging = screen.getByText('Packaging:')
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titles).toEqual(['Document review', 'Certificate of origin', 'Deal pack'])
    const review = screen.getByRole('heading', { level: 3, name: 'Document review' })
    expect(invoice.compareDocumentPosition(packaging) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(packaging.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open document review' })).toBeInTheDocument()
    const panel = document.getElementById('tool-document-review') as HTMLElement
    expect(within(panel).getByText('Not reviewed yet')).toBeInTheDocument()
  })

  it('opens the uploader with no h1 and headings from h4', () => {
    renderDocs(eu, ['document-review'])
    const body = bodyOf('document-review')
    expect(within(body).getByRole('heading', { level: 4, name: 'Upload documents' })).toBeInTheDocument()
    expect(within(body).queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(Math.min(...levelsIn(body))).toBeGreaterThanOrEqual(4)
  })

  it('opened from the sidebar the review screen keeps its own h1 and h2', () => {
    render(<DocumentReview companyProfile={profile} selectedProduct="steel" selectedCountries={['EU']} />)
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Upload documents' })).toBeInTheDocument()
  })
})
