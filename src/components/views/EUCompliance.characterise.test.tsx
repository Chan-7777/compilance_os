import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { EUCompliance } from './EUCompliance'
import { generateEUDRDueDiligenceStatement, generateGSPStatement, generateREXDeclaration } from '@/lib/eu-documents'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// 02.6-01 task 2: characterisation of EU Compliance on the UNCHANGED screen.
// Cases labelled "known gap (02.6-NN)" pin today's wording or markup; plan NN flips them.

vi.mock('@/lib/eu-documents', () => ({
  generateEUDRDueDiligenceStatement: vi.fn().mockResolvedValue(undefined),
  generateGSPStatement: vi.fn().mockResolvedValue(undefined),
  generateREXDeclaration: vi.fn().mockResolvedValue(undefined),
}))

const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile
const ship = (o: Partial<Shipment>): Shipment =>
  ({ id: 's1', name: 'MTA/EU/2620', product: 'Seamless pipes', country: 'EU', date: '2026-09-09', status: 'delivered', ...o }) as Shipment

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-06T06:30:00Z'))
})
afterEach(() => vi.useRealTimers())

function renderPage(opts: { shipments?: Shipment[]; product?: string; countries?: CountryCode[] } = {}) {
  return render(
    <EUCompliance
      companyProfile={profile}
      selectedProduct={opts.product ?? 'Steel pipes'}
      selectedCountries={opts.countries ?? ['EU']}
      shipments={opts.shipments ?? []}
    />,
  )
}
const openSupplyChain = () => fireEvent.click(screen.getByRole('tab', { name: /supply chain due diligence/i }))
const hsInputs = () => screen.getAllByPlaceholderText('e.g. 6109.10')

describe('EU Compliance characterisation: page branches', () => {
  it('non-EU market shows the add-market sentence, no tabs and no generate button', () => {
    renderPage({ countries: ['UAE'] })
    expect(screen.getByText(/Add the European Union as a target market in Settings to unlock EU-specific compliance tools and document drafting\./)).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('button', { name: /generate/i })).toBeNull()
    // known gap (02.6-04): the empty state title is EU Compliance today (becomes 'EU is not one of your markets')
    expect(screen.getByRole('heading', { name: /EU Compliance/i })).toBeTruthy()
  })

  it('EU market shows the subtitle and both tabs; the second tab shows supply chain content', () => {
    renderPage()
    expect(screen.getByText('EU supply chain compliance tools and commercial document drafting for Indian exporters')).toBeTruthy()
    expect(screen.getByRole('tab', { name: /document drafting/i })).toBeTruthy()
    openSupplyChain()
    expect(screen.getByText(/EU Deforestation Regulation \(EUDR\) check/)).toBeTruthy()
  })
})

describe('EU Compliance characterisation: EUDR scope and statement', () => {
  const OUT = 'Your current product is not in EUDR scope. No deforestation declaration required.'
  const inScope = (product: string) => {
    renderPage({ product })
    openSupplyChain()
    return screen.queryByText(OUT) === null
  }

  it.each([
    ['Cocoa powder', true],
    ['Steel pipes', false],
    ['Newspaper', true], // substring "paper"
    ['Coffee beans', true],
    ['Wooden crates', true], // substring "wood"
    ['Cotton shirts', false],
  ])('scope of %s is %s', (product, expected) => {
    expect(inScope(product)).toBe(expected)
  })

  it('in scope: warning sentence, four required items and six form fields', () => {
    renderPage({ product: 'Cocoa' })
    openSupplyChain()
    expect(screen.getByText(/Your product category falls under EUDR scope\. EU buyers will require a Due\s+Diligence Statement before accepting shipment from Jan 2025\./)).toBeTruthy()
    for (const item of ['Geo-coordinates of production area', 'Supply chain traceability records', 'Non-deforestation declaration', 'Third-party verification (recommended)']) {
      expect(screen.getByText(item)).toBeTruthy()
    }
    expect(screen.getAllByDisplayValue('Cocoa').length).toBeGreaterThan(0)
    expect(screen.getAllByDisplayValue('India').length).toBeGreaterThan(0)
    for (const ph of ['Your company name', 'e.g. 12.9716° N, 77.5946° E', 'e.g. FSC Chain of Custody, Internal traceability records', 'e.g. 5000 kg']) {
      expect(screen.getByPlaceholderText(ph)).toBeTruthy()
    }
    expect(screen.getByText('In scope')).toBeTruthy()
    // D-01: the sentence sits in one status Banner; h3 and a real list of four items
    expect(screen.getAllByRole('status').some(e => /falls under EUDR scope/.test(e.textContent ?? ''))).toBe(true)
    expect(screen.getByRole('heading', { level: 3, name: 'Required documents' })).toBeTruthy()
    expect(screen.getByText('Third-party verification (recommended)').closest('ul')?.querySelectorAll('li').length).toBe(4)
    for (const l of ['Product description', 'Exporter name', 'Country of production', 'Geo-coordinates (optional)', 'Traceability system', 'Quantity']) {
      expect(within(screen.getByRole('region', { name: /EUDR\) check/ })).getByLabelText(l)).toBeTruthy()
    }
  })

  it('out of scope: the sentence shows, no generate button, badge reads Not in Scope', () => {
    renderPage({ product: 'Steel pipes' })
    openSupplyChain()
    expect(screen.getByText(OUT)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /generate eudr statement/i })).toBeNull()
    expect(screen.getByText('Not in scope')).toBeTruthy()
  })

  it('a generator that throws shows the fixed message and logs the error', async () => {
    vi.mocked(generateEUDRDueDiligenceStatement).mockRejectedValueOnce(new Error('boom'))
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderPage({ product: 'Cocoa' })
    openSupplyChain()
    fireEvent.click(screen.getByRole('button', { name: /generate eudr statement/i }))
    expect((await screen.findByRole('alert')).textContent).toContain('Could not create the document. Try again.')
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('a deferred generator keeps the button busy until it settles', async () => {
    let done!: () => void
    vi.mocked(generateEUDRDueDiligenceStatement).mockReturnValueOnce(new Promise<void>(r => { done = r }) as never)
    renderPage({ product: 'Cocoa' })
    openSupplyChain()
    fireEvent.click(screen.getByRole('button', { name: /generate eudr statement/i }))
    const busy = await screen.findByRole('button', { name: /generating/i })
    expect(busy.getAttribute('aria-busy')).toBe('true')
    done()
    expect(await screen.findByRole('button', { name: /generate eudr statement/i })).toBeTruthy()
  })

  it('generate sends the typed fields and leaves the rest blank', () => {
    renderPage({ product: 'Cocoa' })
    openSupplyChain()
    fireEvent.change(screen.getByPlaceholderText('Your company name'), { target: { value: 'Acme Exports' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 5000 kg'), { target: { value: '5000 kg' } })
    fireEvent.click(screen.getByRole('button', { name: /generate eudr statement/i }))
    expect(generateEUDRDueDiligenceStatement).toHaveBeenCalledTimes(1)
    const arg = vi.mocked(generateEUDRDueDiligenceStatement).mock.calls[0][0]
    expect(arg).toMatchObject({
      productDescription: 'Cocoa',
      operatorName: 'Acme Exports',
      quantity: '5000 kg',
      countryOfProduction: 'India',
      commodityType: 'Cocoa',
    })
    expect(arg.declarationDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    // pinned as today's behaviour (owner item in BACKLOG): untouched fields stay blank
    renderPage({ product: 'Cocoa' })
    expect(arg.hsCode).toBe('')
    expect(arg.invoiceNumber).toBe('')
  })

  it('untouched exporter name stays blank in the payload', () => {
    renderPage({ product: 'Cocoa' })
    openSupplyChain()
    fireEvent.click(screen.getByRole('button', { name: /generate eudr statement/i }))
    expect(vi.mocked(generateEUDRDueDiligenceStatement).mock.calls[0][0].operatorName).toBe('')
  })
})

describe('EU Compliance characterisation: GSP and REX generation', () => {
  it('GSP generate sends buyer, profile, HS and defaults', () => {
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. ABC GmbH'), { target: { value: 'Nordhafen GmbH' } })
    fireEvent.change(screen.getAllByPlaceholderText('e.g. INV-2024-001')[0], { target: { value: 'INV-1' } })
    fireEvent.click(screen.getByRole('button', { name: /generate gsp statement/i }))
    expect(generateGSPStatement).toHaveBeenCalledTimes(1)
    expect(vi.mocked(generateGSPStatement).mock.calls[0][0]).toMatchObject({
      buyerName: 'Nordhafen GmbH',
      buyerCountry: 'EU',
      exporterName: 'Meridian Tubes & Alloys Pvt Ltd',
      exporterIEC: '0913045672',
      hsCode: '6109.10',
      invoiceNumber: 'INV-1',
      currency: 'USD',
      unit: 'pcs',
      mfnRate: null,
      gspRate: null,
      invoiceDate: '',
    })
  })

  it('REX generate sends the number, profile name and defaults', () => {
    renderPage()
    fireEvent.change(hsInputs()[1], { target: { value: '6109.10' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. IN/REX/12345'), { target: { value: 'IN/REX/999' } })
    fireEvent.click(screen.getByRole('button', { name: /generate rex declaration/i }))
    expect(generateREXDeclaration).toHaveBeenCalledTimes(1)
    expect(vi.mocked(generateREXDeclaration).mock.calls[0][0]).toMatchObject({
      rexNumber: 'IN/REX/999',
      exporterName: 'Meridian Tubes & Alloys Pvt Ltd',
      originCriteria: 'Wholly Obtained',
      hsCode: '6109.10',
      currency: 'USD',
    })
  })

  it('currency and origin criteria selects offer their options', () => {
    renderPage()
    const cur = within(screen.getByTestId('gsp-currency'))
    expect(cur.getAllByRole('option').map(o => o.textContent)).toEqual(['USD', 'EUR', 'INR'])
    const origin = screen.getByDisplayValue('Wholly Obtained') as HTMLSelectElement
    expect(Array.from(origin.options).map(o => o.value)).toEqual(['Wholly Obtained', 'Sufficient Processing', 'Specific Rule'])
  })
})

describe('EU Compliance characterisation: shipment GSP status labels', () => {
  const labelFor = (hs?: string) => {
    renderPage({ shipments: [ship({ hsCode: hs })] })
    return within(screen.getByTestId('eu-gsp-shipments'))
  }

  it('suspended', () => { expect(labelFor('73043111').getByText('Suspended (S-15a)')).toBeTruthy() })
  it('not a GSP product', () => { expect(labelFor('72081000').getByText('Not a GSP product')).toBeTruthy() })
  it('not suspended', () => { expect(labelFor('61091000').getByText('Not suspended: check Annex V')).toBeTruthy() })
  it('no HS code', () => { expect(labelFor(undefined).getByText('No HS code')).toBeTruthy() })

  it('unconfirmed from 2027', () => {
    vi.setSystemTime(new Date('2027-01-15T06:30:00Z'))
    expect(labelFor('61091000').getByText('Unconfirmed')).toBeTruthy()
  })

  it('name and HS sit in two elements; the long note is only a title attribute', () => {
    const panel = labelFor('73043111')
    expect(panel.getByText('MTA/EU/2620')).toBeTruthy()
    expect(panel.getByText('HS 73043111')).toBeTruthy()
    expect(panel.queryByText(/S-15a/, { selector: 'div[title] *:not(span)' })).toBeNull()
    const titled = document.querySelector('[data-testid="eu-gsp-shipments"] [title*="S-15a"]')
    expect(titled).not.toBeNull()
    expect(within(screen.getByTestId('eu-gsp-shipments')).queryByText(/Reg \(EU\) 2025\/1909.*suspended/i)).toBeNull()
  })
})

describe('EU Compliance characterisation: GSP note role', () => {
  it('a suspended code shows a role alert', () => {
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '7304.41' } })
    expect(screen.getAllByRole('alert').some(a => /suspended for India/.test(a.textContent ?? ''))).toBe(true)
  })

  it('at 2027-01-15 a code shows the unconfirmed note and no alert', () => {
    vi.setSystemTime(new Date('2027-01-15T06:30:00Z'))
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
    expect(screen.getAllByText(/From 1 Jan 2027 the new EU GSP regulation applies/).length).toBeGreaterThan(0)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a code under 2 digits shows no note', () => {
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '6' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByText(/Enter an HS code to check EU GSP status/)).toBeNull()
  })

  it('an available code shows no acknowledgement tick', () => {
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '6109.10' } })
    expect(screen.queryByLabelText('I have read this note')).toBeNull()
  })
})

describe('EU Compliance characterisation: CSDDD and forced labour', () => {
  const ITEMS = [
    'Human rights policy documented and published',
    'Environmental due diligence process in place',
    'Supplier code of conduct signed by tier-1 suppliers',
    'Grievance mechanism available for workers',
    'Climate transition plan aligned with 1.5°C pathway',
    'Supply chain mapping completed (tier-1 minimum)',
    'Annual sustainability report published',
    'Third-party audit conducted in last 2 years',
  ]
  const open = () => { renderPage(); openSupplyChain() }

  it('prints all eight items and the count text', () => {
    open()
    for (const t of ITEMS) expect(screen.getByText(t)).toBeTruthy()
    expect(screen.getByText('0/8')).toBeTruthy()
    expect(screen.getByText('0%')).toBeTruthy()
    ITEMS.slice(0, 3).forEach(t => fireEvent.click(screen.getByText(t)))
    expect(screen.getByText('3/8')).toBeTruthy()
    expect(screen.getByText('38%')).toBeTruthy()
    ITEMS.slice(3).forEach(t => fireEvent.click(screen.getByText(t)))
    expect(screen.getByText('8/8')).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
  })

  it('the items are checkboxes in a list, the bar is a named progressbar, headings carry badges', () => {
    open()
    const item = screen.getByRole('checkbox', { name: ITEMS[0] })
    expect(item.closest('li')).toBeTruthy()
    fireEvent.click(item)
    expect((item as HTMLInputElement).checked).toBe(true)
    expect(screen.getByRole('progressbar', { name: 'Readiness' })).toBeTruthy()
    const csddd = screen.getByRole('region', { name: 'CSDDD readiness' })
    expect(within(csddd).getByText('Mandatory from 2027')).toBeTruthy()
    const fl = screen.getByRole('region', { name: 'Forced labour risk check' })
    expect(within(fl).getByText('In force 2027')).toBeTruthy()
  })

  it('the three supply chain sections render in order: EUDR, CSDDD, forced labour', () => {
    renderPage({ product: 'Cocoa' })
    openSupplyChain()
    const names = screen.getAllByRole('region').map(r => r.getAttribute('aria-labelledby')).filter(Boolean)
    const titles = names.map(id => document.getElementById(id as string)?.textContent)
    const i = (t: string) => titles.findIndex(x => x?.includes(t))
    expect(i('EUDR')).toBeLessThan(i('CSDDD readiness'))
    expect(i('CSDDD readiness')).toBeLessThan(i('Forced labour risk check'))
  })

  it('a second click on an item toggles it off', () => {
    open()
    fireEvent.click(screen.getByText(ITEMS[0]))
    expect(screen.getByText(/1\/8/)).toBeTruthy()
    fireEvent.click(screen.getByText(ITEMS[0]))
    expect(screen.getByText(/0\/8/)).toBeTruthy()
  })

  const answer = (q: number, val: 'Yes' | 'No') => {
    const radios = screen.getAllByRole('radio', { name: val })
    fireEvent.click(radios[q])
  }

  it('prints the five questions numbered', () => {
    open()
    expect(screen.getByText('1. Do you have a documented recruitment policy prohibiting forced labour?')).toBeTruthy()
    expect(screen.getByText(/^5\. Do you conduct annual audits of your supply chain for forced labour risks\?/)).toBeTruthy()
  })

  it('all yes is low risk, one no is high risk, four answers show no result', () => {
    open()
    for (let i = 0; i < 4; i++) answer(i, 'Yes')
    expect(screen.queryByText(/(Low|Medium|High) risk/)).toBeNull()
    answer(4, 'Yes')
    expect(screen.getAllByRole('status').some(e => e.textContent?.includes('Low risk - self-assessment passed'))).toBe(true)
    answer(2, 'No')
    expect(screen.getByRole('alert').textContent).toContain('High risk - immediate action required')
    expect(screen.getByRole('group', { name: '1. Do you have a documented recruitment policy prohibiting forced labour?' })).toBeTruthy()
  })
})
