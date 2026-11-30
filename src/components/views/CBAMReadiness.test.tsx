import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CBAMReadiness } from './CBAMReadiness'
import { estimateEmissions, sendWhatsAppOutreach } from '@/lib/api'
import { generateCBAMDeclaration } from '@/lib/cbam-report'
import { loadShipmentFacts } from '@/lib/shipment-facts'
import type { ShipmentFacts } from '@/lib/shipment-facts'
import { setViewport, resetViewport } from '@/test/viewport'
import { isoDatesIn, pageText } from '@/test/rendered-dates'

const rows = [
  {
    id: 'a',
    name: 'Steel coils',
    hs_code: '7208.10',
    country: 'EU',
    date: '2026-03-10',
    shipping_bill_no: '7654321',
    shipment_value: 100000,
    value_currency: 'INR',
    product: 'steel',
  },
]

// What the shipments query returns; the characterisation cases swap it per case.
let shipmentRows: Array<Record<string, unknown>> = rows
let shipmentError: unknown = null
let shipmentPending = false

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'not', 'order', 'limit']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      (shipmentPending ? new Promise<never>(() => {}) : Promise.resolve({ data: shipmentError ? null : shipmentRows, error: shipmentError })).then(ok, fail)
    return b
  }
  return { supabase: { from: () => builder() } }
})

vi.mock('@/lib/api', () => ({
  sendWhatsAppOutreach: vi.fn(),
  estimateEmissions: vi.fn(),
}))

// The declaration opens a print window; only what it is given is checked here.
vi.mock('@/lib/cbam-report', async () => {
  const actual = await vi.importActual<typeof import('@/lib/cbam-report')>('@/lib/cbam-report')
  return { ...actual, generateCBAMDeclaration: vi.fn() }
})

// Weights come from the shipment's issued invoice through the shared loader.
vi.mock('@/lib/shipment-facts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/shipment-facts')>('@/lib/shipment-facts')
  return { ...actual, loadShipmentFacts: vi.fn() }
})

function factsWith(...weights: Array<number | null>): ShipmentFacts {
  return {
    invoiceNumber: 'INV-1', currency: 'EUR', fxRateInr: null, fxRateDate: null, buyerName: null, portOfLoading: null,
    portOfDischarge: null, destinationCountry: null, paymentTerms: null, incoterm: null, freightAmount: null,
    insuranceAmount: null,
    lines: weights.map((w, i) => ({
      lineNo: i + 1, description: 'Hot rolled steel', hsCode: '72081000', amount: 1000, netWeightKg: w,
      grossWeightKg: null, packageCount: null, packageKind: null,
    })),
  }
}

// Facts from [hsCode, netWeightKg] pairs, one invoice line each.
function factsFor(...pairs: Array<[string, number | null]>): ShipmentFacts {
  return {
    ...factsWith(),
    lines: pairs.map(([hsCode, w], i) => ({
      lineNo: i + 1, description: 'Goods', hsCode, amount: 1000, netWeightKg: w,
      grossWeightKg: null, packageCount: null, packageKind: null,
    })),
  }
}

beforeEach(() => {
  shipmentRows = rows
  shipmentError = null
  shipmentPending = false
  vi.mocked(sendWhatsAppOutreach).mockReset()
  vi.mocked(estimateEmissions).mockReset()
  vi.mocked(generateCBAMDeclaration).mockReset()
  vi.mocked(loadShipmentFacts).mockReset()
  vi.mocked(loadShipmentFacts).mockResolvedValue(null)
})

describe('CBAMReadiness phone layout', () => {
  it('puts the CBAM scope table in a ds table named "CBAM scope by HS code" at 1024, and one card per HS code at 500', async () => {
    setViewport(1024)
    try {
      const { container, unmount } = render(<CBAMReadiness product="Steel" companyId="c1" />)
      expect(await screen.findByText('7208.10')).toBeInTheDocument()
      expect(container.querySelector('.ds-table-wrap > table.ds-table')).not.toBeNull()
      expect(screen.getByRole('table', { name: 'CBAM scope by HS code' })).toBeInTheDocument()
      unmount()
      setViewport(500)
      const phone = render(<CBAMReadiness product="Steel" companyId="c1" />)
      await screen.findByText('7208.10')
      expect(phone.container.querySelector('table')).toBeNull()
      const list = screen.getByRole('list', { name: 'CBAM scope by HS code' })
      expect(list.querySelectorAll('li')).toHaveLength(1)
      for (const t of ['Iron and steel', 'Most recent', 'Invoice weight', 'EU consignments']) {
        expect(list).toHaveTextContent(t)
      }
    } finally {
      resetViewport()
    }
  })

  it('gives the declaration and request buttons the 44px phone tap class', async () => {
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    const generate = await screen.findByRole('button', { name: /generate .* declaration/i })
    expect(generate).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: /preview request/i })).toHaveClass('tap-44')
  })
})

describe('CBAM declaration weights come from the invoice (FIX-17)', () => {
  const generateButton = () => screen.findByRole('button', { name: /generate .* declaration/i })

  it('requests the emissions estimate with the invoice total net weight, not a weight backed out of value', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsWith(12000, 8000))
    vi.mocked(estimateEmissions).mockResolvedValue({ co2e_tonnes: 42 } as Awaited<ReturnType<typeof estimateEmissions>>)
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    await waitFor(async () => expect(await generateButton()).toBeEnabled())
    fireEvent.click(await generateButton())
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    expect(vi.mocked(estimateEmissions).mock.calls[0][0]).toBe(20000)
    expect(vi.mocked(estimateEmissions).mock.calls[0][1]).toBe('72081000')
    const consignments = vi.mocked(generateCBAMDeclaration).mock.calls[0][0]
    expect(consignments[0]).toMatchObject({ weightTonnes: 20, weightSource: 'declared', co2eTonnes: 42 })
  })

  it('tracer: steel 12,000 kg + textile 3,000 kg books the steel line at 12,000 kg under its own HS', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 12000], ['61091000', 3000]))
    vi.mocked(estimateEmissions).mockResolvedValue({ co2e_tonnes: 10 } as Awaited<ReturnType<typeof estimateEmissions>>)
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    await waitFor(async () => expect(await generateButton()).toBeEnabled())
    fireEvent.click(await generateButton())
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    expect(estimateEmissions).toHaveBeenCalledTimes(1)
    expect(vi.mocked(estimateEmissions).mock.calls[0][0]).toBe(12000)
    expect(vi.mocked(estimateEmissions).mock.calls[0][1]).toBe('72081000')
    const consignments = vi.mocked(generateCBAMDeclaration).mock.calls[0][0]
    expect(consignments).toHaveLength(1)
    expect(consignments[0]).toMatchObject({ weightTonnes: 12, hsCode: '72081000', sector: 'Iron and steel' })
  })

  const estimateOk = () =>
    vi.mocked(estimateEmissions).mockResolvedValue({ co2e_tonnes: 10 } as Awaited<ReturnType<typeof estimateEmissions>>)

  it('two CBAM lines book one declaration row each, on the same weights and HS codes the Gate sends', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 12000], ['76011000', 8000]))
    estimateOk()
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    await waitFor(async () => expect(await generateButton()).toBeEnabled())
    fireEvent.click(await generateButton())
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    const sent = vi.mocked(estimateEmissions).mock.calls.map(c => [c[0], c[1]])
    expect(sent).toEqual([[12000, '72081000'], [8000, '76011000']])
    const consignments = vi.mocked(generateCBAMDeclaration).mock.calls[0][0]
    expect(consignments.map(c => [c.sector, c.weightTonnes, c.hsCode])).toEqual([
      ['Iron and steel', 12, '72081000'], ['Aluminium', 8, '76011000'],
    ])
  })

  it('the weight cell lists each CBAM code when the invoice has several', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 12000], ['76011000', 8000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('12,000 kg net (HS 72081000), 8,000 kg net (HS 76011000)')).toBeInTheDocument()
  })

  it('the weight cell keeps today\'s text for one line of the row\'s HS', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 20000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('20,000 kg net')).toBeInTheDocument()
  })

  it('says the issued invoice has no line with the HS code when it has only another product', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['61091000', 3000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('The issued invoice has no line with HS 7208.10')).toBeInTheDocument()
    expect(await generateButton()).toBeDisabled()
    fireEvent.click(await generateButton())
    expect(estimateEmissions).not.toHaveBeenCalled()
  })

  it('a sole invoice line with a blank HS loses its figure: no line, Generate off, no estimate', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['', 5000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('The issued invoice has no line with HS 7208.10')).toBeInTheDocument()
    expect(await generateButton()).toBeDisabled()
    expect(estimateEmissions).not.toHaveBeenCalled()
  })

  it('a CBAM line without a net weight needs a weight, even when another CBAM line is complete', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 12000], ['76011000', null]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText("Weight needed: enter net weights on the shipment's invoice")).toBeInTheDocument()
    expect(await generateButton()).toBeDisabled()
  })

  it('shows Weight needed and requests no estimate when the invoice has no weights', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsWith(12000, null))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    expect(await screen.findByText(/weight needed/i)).toBeInTheDocument()
    expect(await generateButton()).toBeDisabled()
    fireEvent.click(await generateButton())
    expect(estimateEmissions).not.toHaveBeenCalled()
    expect(generateCBAMDeclaration).not.toHaveBeenCalled()
  })

  it('shows Weight needed when the shipment has no issued invoice', async () => {
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText(/weight needed/i)).toBeInTheDocument()
    expect(estimateEmissions).not.toHaveBeenCalled()
  })

  it('says the invoice could not be read, rather than that weights are missing, when the read fails', async () => {
    vi.mocked(loadShipmentFacts).mockRejectedValue(new Error('network down'))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText(/invoice could not be read/i)).toBeInTheDocument()
    expect(await generateButton()).toBeDisabled()
  })

  it('a failed estimate shows an alert on screen and the declaration falls back to default intensity', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsWith(20000))
    vi.mocked(estimateEmissions).mockRejectedValue(new Error('Climatiq unavailable'))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    await waitFor(async () => expect(await generateButton()).toBeEnabled())
    fireEvent.click(await generateButton())
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/estimate/i)
    expect(vi.mocked(generateCBAMDeclaration).mock.calls[0][0][0]).toMatchObject({ emissionsSource: 'default', weightTonnes: 20 })
  })
})

// ── 02.6-01: characterise the screen before the restyle (02.6-05) ──
// Strings that 02.6-05 changed on purpose are flipped below.
const ship = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: 'Steel coils', hs_code: '7208.10', country: 'EU', date: '2026-03-10', shipping_bill_no: '7654321',
  shipment_value: 100000, value_currency: 'INR', product: 'steel', ...over,
})
const est = (n: number) => ({ co2e_tonnes: n }) as Awaited<ReturnType<typeof estimateEmissions>>
const genBtn = () => screen.findByRole('button', { name: /generate .* declaration/i })
async function readyAndClick() {
  await screen.findByText('7208.10')
  await waitFor(async () => expect(await genBtn()).toBeEnabled())
  fireEvent.click(await genBtn())
}

describe('CBAM characterisation: KPI strip, quarter, table (02.6-01)', () => {
  it('prints the four KPI labels with their values', async () => {
    shipmentRows = [ship('a'), ship('b', { hs_code: '6109.10' }), ship('c', { hs_code: '7601.10', country: 'US' })]
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('HS codes on file')
    const val = (label: string) => screen.getByText(label).parentElement!.textContent
    expect(val('HS codes on file')).toBe('HS codes on file3')
    expect(val('In CBAM scope')).toBe('In CBAM scope1')
    expect(val('EU consignments in scope')).toBe('EU consignments in scope1')
    expect(val('EU consignments clear')).toBe('EU consignments clear1')
  })

  it('offers each quarter, newest first, and declares only the selected one', async () => {
    shipmentRows = [ship('q2', { date: '2026-05-10', shipping_bill_no: '222' }), ship('q1')]
    vi.mocked(loadShipmentFacts).mockImplementation(async (id: string) => factsFor(['72081000', id === 'q2' ? 5000 : 3000]))
    vi.mocked(estimateEmissions).mockResolvedValue(est(10))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    const select = screen.getByRole('combobox') as HTMLSelectElement
    expect([...select.options].map(o => o.value)).toEqual(['Q2 2026', 'Q1 2026'])
    expect(select.value).toBe('Q2 2026')
    fireEvent.change(select, { target: { value: 'Q1 2026' } })
    await waitFor(async () => expect(await genBtn()).toBeEnabled())
    fireEvent.click(screen.getByRole('button', { name: /generate q1 2026 declaration/i }))
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    expect(vi.mocked(generateCBAMDeclaration).mock.calls[0][1]).toBe('Q1 2026')
    const sent = vi.mocked(generateCBAMDeclaration).mock.calls[0][0]
    expect(sent).toHaveLength(1)
    expect(sent[0].shippingBillNo).toBe('7654321')
    expect(vi.mocked(estimateEmissions).mock.calls.map(c => c[0])).toEqual([3000])
  })

  it('the button reads "Generate Q1 2026 declaration" with the count in its own muted element', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect((await genBtn()).textContent).toBe('Generate Q1 2026 declaration')
    expect(screen.getAllByRole('button', { name: /generate .* declaration/i })).toHaveLength(1)
    expect(screen.getByText('1 consignment in Q1 2026')).toBeInTheDocument()
    expect(screen.getByLabelText('Quarter')).toBeInTheDocument()
  })

  it('counts two consignments in the quarter', async () => {
    shipmentRows = [ship('a'), ship('b', { shipping_bill_no: '999' })]
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('2 consignments in Q1 2026')).toBeInTheDocument()
  })

  it('the KPI strip is a group named "CBAM scope summary"', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    expect(screen.getByRole('group', { name: 'CBAM scope summary' })).toBeInTheDocument()
  })

  it('prints no raw ISO date on the loaded page', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    expect(isoDatesIn(pageText())).toEqual([])
  })

  it('shows the helper line while a weight is missing and hides it when all weights are ok', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', null]))
    const { unmount } = render(<CBAMReadiness product="Steel" companyId="c1" />)
    const helper = 'Generate is off until every consignment in Q1 2026 has net weights on its issued invoice.'
    const el = await screen.findByText(helper)
    expect(el.textContent).not.toMatch(/weight needed/i)
    unmount()
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await waitFor(async () => expect(await genBtn()).toBeEnabled())
    expect(screen.queryByText(helper)).toBeNull()
  })

  it('reads "Checking invoices…" and keeps Generate off while weights load', async () => {
    vi.mocked(loadShipmentFacts).mockReturnValue(new Promise(() => {}))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('Checking invoices…')).toBeInTheDocument()
    expect(await genBtn()).toBeDisabled()
  })

  it('sums two shipments of one HS code into one row and books each shipment', async () => {
    shipmentRows = [ship('a'), ship('b', { shipping_bill_no: '999' })]
    vi.mocked(loadShipmentFacts).mockImplementation(async (id: string) => factsFor(['72081000', id === 'a' ? 12000 : 8000]))
    vi.mocked(estimateEmissions).mockResolvedValue(est(10))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('20,000 kg net')).toBeInTheDocument()
    expect(screen.getAllByText('7208.10')).toHaveLength(1)
    await readyAndClick()
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    expect(vi.mocked(estimateEmissions).mock.calls.map(c => c[0])).toEqual([12000, 8000])
  })

  it('prints the column headers and the sector badge', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    for (const h of ['HS code', 'Sector', 'EU consignments', 'Most recent', 'Invoice weight']) {
      expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument()
    }
    expect(screen.getByText('Iron and steel')).toBeInTheDocument()
  })

  it('Most recent is a typed date in one element and the bill number in another', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('10 Mar 2026')).toBeInTheDocument()
    expect(screen.getByText('SB 7654321')).toBeInTheDocument()
  })

  it('has no SB line when the shipment has no bill number', async () => {
    shipmentRows = [ship('a', { shipping_bill_no: null })]
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('10 Mar 2026')).toBeInTheDocument()
    expect(screen.queryByText(/^SB /)).toBeNull()
  })

  it('says nothing is in scope when no EU shipment has a CBAM HS code', async () => {
    shipmentRows = [ship('a', { hs_code: '6109.10' })]
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText("None of your EU-bound HS codes fall under CBAM Annex I. No declaration required today. We'll flag it if the scope expands to your products.")).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('the non-EU note reads "1 non-EU consignment use ... - no declaration needed ..." and pluralises', async () => {
    shipmentRows = [ship('a'), ship('c', { hs_code: '7601.10', country: 'US' })]
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    const { unmount } = render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('1 non-EU consignment use CBAM-listed HS codes - no declaration needed unless the destination changes to the EU.')).toBeInTheDocument()
    unmount()
    shipmentRows = [ship('a'), ship('c', { hs_code: '7601.10', country: 'US' }), ship('d', { hs_code: '7601.10', country: 'US' })]
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByText('2 non-EU consignments use CBAM-listed HS codes - no declaration needed unless the destination changes to the EU.')).toBeInTheDocument()
  })
})

describe('CBAM characterisation: declaration payload (02.6-01)', () => {
  it('builds the payload with default intensity when the estimate rejects', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 20000]))
    vi.mocked(estimateEmissions).mockRejectedValue(new Error('down'))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await readyAndClick()
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    const c = vi.mocked(generateCBAMDeclaration).mock.calls[0][0][0]
    expect(c).toMatchObject({
      shippingBillNo: '7654321', date: '2026-03-10', hsCode: '72081000', description: 'Steel coils',
      sector: 'Iron and steel', weightTonnes: 20, weightSource: 'declared', emissionsSource: 'default',
    })
    expect(c.co2eTonnes).toBeCloseTo(42, 5)
    expect(c.intensity).toBeCloseTo(2.1, 5)
    expect(vi.mocked(estimateEmissions)).toHaveBeenCalledWith(20000, '72081000', 'IN', 'steel', 'EU')
  })

  it('a positive estimate is used and marked climatiq', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 20000]))
    vi.mocked(estimateEmissions).mockResolvedValue(est(30))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await readyAndClick()
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    const c = vi.mocked(generateCBAMDeclaration).mock.calls[0][0][0]
    expect(c).toMatchObject({ co2eTonnes: 30, emissionsSource: 'climatiq' })
    expect(c.intensity).toBeCloseTo(1.5, 5)
  })

  it('a zero co2e estimate counts as unavailable (1 of 1 consignment)', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 20000]))
    vi.mocked(estimateEmissions).mockResolvedValue(est(0))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await readyAndClick()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The emissions estimate was unavailable for 1 of 1 consignment. The declaration uses default emission values for it, marked d.')
    expect(vi.mocked(generateCBAMDeclaration).mock.calls[0][0][0]).toMatchObject({ emissionsSource: 'default' })
  })

  it('counts one failing of two bookings, then both', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 12000], ['76011000', 8000]))
    vi.mocked(estimateEmissions).mockResolvedValueOnce(est(10)).mockRejectedValueOnce(new Error('x'))
    const { unmount } = render(<CBAMReadiness product="Steel" companyId="c1" />)
    await readyAndClick()
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable for 1 of 2 consignments. The declaration uses default emission values for it, marked d.')
    unmount()
    vi.mocked(estimateEmissions).mockReset()
    vi.mocked(estimateEmissions).mockRejectedValue(new Error('x'))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await readyAndClick()
    expect(await screen.findByRole('alert')).toHaveTextContent('unavailable for 2 of 2 consignments. The declaration uses default emission values for them, marked d.')
  })

  it('passes the company profile as the exporter, and "Exporter" without one', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    vi.mocked(estimateEmissions).mockResolvedValue(est(1))
    const profile = { name: 'Acme Exports', iec: '0123456789', gstin: '27AAAAA0000A1Z5', address: '1 Dock Rd', city: 'Mumbai', state: 'MH' }
    const { unmount } = render(<CBAMReadiness product="Steel" companyId="c1" companyProfile={profile as never} />)
    await readyAndClick()
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    expect(vi.mocked(generateCBAMDeclaration).mock.calls[0][2]).toMatchObject(profile)
    unmount()
    vi.mocked(generateCBAMDeclaration).mockReset()
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await readyAndClick()
    await waitFor(() => expect(generateCBAMDeclaration).toHaveBeenCalledTimes(1))
    expect(vi.mocked(generateCBAMDeclaration).mock.calls[0][2]).toMatchObject({ name: 'Exporter' })
  })
})

describe('CBAM characterisation: supplier request (02.6-01)', () => {
  const vendor = () => screen.getByPlaceholderText('e.g. Apex Steel Rollers Ltd.') as HTMLInputElement
  const phone = () => screen.getByPlaceholderText('+91 98765 43210') as HTMLInputElement
  const fill = () => {
    fireEvent.change(vendor(), { target: { value: 'Apex' } })
    fireEvent.change(phone(), { target: { value: '+91 99999 00000' } })
  }
  const preview = () => screen.getByRole('button', { name: /preview request/i })

  it('keeps Preview Request off until both fields are set, then sends and clears them', async () => {
    vi.mocked(sendWhatsAppOutreach).mockResolvedValue({ success: true } as never)
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    expect(preview()).toBeDisabled()
    fireEvent.change(vendor(), { target: { value: 'Apex' } })
    expect(preview()).toBeDisabled()
    fireEvent.change(phone(), { target: { value: '+91 99999 00000' } })
    expect(preview()).toBeEnabled()
    fireEvent.click(preview())
    expect(await screen.findByText('Request preview generated. WhatsApp Business API integration is required to send live messages.')).toBeInTheDocument()
    expect(sendWhatsAppOutreach).toHaveBeenCalledWith({ vendorName: 'Apex', phoneNumber: '+91 99999 00000', product: 'Steel', companyName: 'ComplianceOS Exporter' })
    expect(vendor().value).toBe('')
    expect(phone().value).toBe('')
  })

  it('shows no message when success is false', async () => {
    vi.mocked(sendWhatsAppOutreach).mockResolvedValue({ success: false } as never)
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    fill()
    fireEvent.click(preview())
    await waitFor(() => expect(sendWhatsAppOutreach).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: /preview request/i })).toBeEnabled())
    expect(screen.queryByText(/request preview generated/i)).toBeNull()
  })

  it('a rejected send shows a fixed sentence, logs the real error and hides the raw text', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const boom = new Error('boom')
    vi.mocked(sendWhatsAppOutreach).mockRejectedValue(boom)
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    fill()
    fireEvent.click(preview())
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send the request. Try again.')
    expect(screen.queryByText(/boom/)).toBeNull()
    expect(err).toHaveBeenCalledWith(expect.anything(), boom)
    err.mockRestore()
  })

  it('has labelled fields, a Beta badge, a secondary Preview request and the template preview', async () => {
    render(<CBAMReadiness product="" companyId="c1" />)
    await screen.findByText('7208.10')
    expect(screen.getByLabelText('Vendor name')).toBeInTheDocument()
    expect(screen.getByLabelText('WhatsApp number')).toHaveAttribute('type', 'tel')
    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Supplier emissions data' })).toBeInTheDocument()
    expect(preview()).toHaveAttribute('data-variant', 'secondary')
    expect(preview()).toHaveClass('tap-44')
    const tpl = screen.getByText(/ComplianceOS request from ComplianceOS Exporter/)
    expect(tpl).toHaveTextContent('your supplied materials')
  })

  it('shows "Generating…" and is busy while sending', async () => {
    vi.mocked(sendWhatsAppOutreach).mockReturnValue(new Promise(() => {}))
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')
    fill()
    fireEvent.click(preview())
    expect(await screen.findByRole('button', { name: /generating/i })).toHaveAttribute('aria-busy', 'true')
  })

  it('every labelled region holds at most one primary; Generate is in the scope region, Preview request is not primary', async () => {
    vi.mocked(loadShipmentFacts).mockResolvedValue(factsFor(['72081000', 1000]))
    const { container } = render(
      <CBAMReadiness product="Steel" companyId="c1"><section aria-labelledby="kid"><h3 id="kid">Child</h3><button data-variant="primary">Child primary</button></section></CBAMReadiness>,
    )
    await genBtn()
    const groups = new Map<Element, number>()
    for (const b of container.querySelectorAll('button[data-variant="primary"]')) {
      const region = b.closest('section[aria-labelledby]')!
      groups.set(region, (groups.get(region) ?? 0) + 1)
    }
    for (const n of groups.values()) expect(n).toBe(1)
    const gen = await genBtn()
    expect(gen.closest('section')).toHaveAccessibleName('Which shipments need a CBAM declaration')
    expect(screen.getByRole('button', { name: /preview request/i })).not.toHaveAttribute('data-variant', 'primary')
  })

  it('renders the children between the scope and supplier sections', async () => {
    render(<CBAMReadiness product="Steel" companyId="c1"><div data-testid="kid">child</div></CBAMReadiness>)
    await screen.findByText('7208.10')
    const scope = screen.getByRole('heading', { name: 'Which shipments need a CBAM declaration' })
    const supplier = screen.getByRole('heading', { name: 'Supplier emissions data' })
    const kid = screen.getByTestId('kid')
    expect(scope.compareDocumentPosition(kid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(kid.compareDocumentPosition(supplier) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('CBAM states and Retry (02.6-05)', () => {
  it('a failed load is one alert with Retry loading, and Retry loads the rows', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    shipmentError = new Error('db down')
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load your shipments/i)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByText(/no shipments with hs codes yet/i)).toBeNull()
    expect(err).toHaveBeenCalled()
    shipmentError = null
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(await screen.findByText('7208.10')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    err.mockRestore()
  })

  it('shows loading rows while the query is pending, never the old sentence', async () => {
    shipmentPending = true
    const { container } = render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByText(/classifying your hs codes/i)).toBeNull()
  })

  it('no company is a level 3 heading with the profile sentence', () => {
    render(<CBAMReadiness product="Steel" companyId={null} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Company profile needed' })).toBeInTheDocument()
    expect(screen.getAllByText(/complete your company profile/i)).toHaveLength(1)
  })

  it('no shipments is a level 3 heading with the import sentence', async () => {
    shipmentRows = []
    render(<CBAMReadiness product="Steel" companyId="c1" />)
    expect(await screen.findByRole('heading', { level: 3, name: 'No shipments with HS codes yet' })).toBeInTheDocument()
    expect(screen.getByText('Import your shipping bills from the RoDTEP Recovery page and this will populate automatically.')).toBeInTheDocument()
  })
})
