import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CBAMReadiness } from './CBAMReadiness'
import { estimateEmissions } from '@/lib/api'
import { generateCBAMDeclaration } from '@/lib/cbam-report'
import { loadShipmentFacts } from '@/lib/shipment-facts'
import type { ShipmentFacts } from '@/lib/shipment-facts'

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

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'not', 'order', 'limit']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(ok, fail)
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
  vi.mocked(estimateEmissions).mockReset()
  vi.mocked(generateCBAMDeclaration).mockReset()
  vi.mocked(loadShipmentFacts).mockReset()
  vi.mocked(loadShipmentFacts).mockResolvedValue(null)
})

describe('CBAMReadiness phone layout', () => {
  it('puts the CBAM shipments table inside a table-wrap whose parent can shrink', async () => {
    const { container } = render(<CBAMReadiness product="Steel" companyId="c1" />)
    await screen.findByText('7208.10')

    const table = container.querySelector('table') as HTMLTableElement
    expect(table).not.toBeNull()
    const wrap = table.parentElement as HTMLElement
    expect(wrap).toHaveClass('table-wrap')
    expect(parseFloat((wrap.parentElement as HTMLElement).style.minWidth)).toBe(0)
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
