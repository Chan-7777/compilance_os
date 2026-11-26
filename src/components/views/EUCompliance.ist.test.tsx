import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { EUCompliance } from './EUCompliance'
import { generateEUDRDueDiligenceStatement } from '@/lib/eu-documents'
import type { CompanyProfile, Shipment } from '@/types'

vi.mock('@/lib/eu-documents', () => ({
  generateEUDRDueDiligenceStatement: vi.fn().mockResolvedValue(undefined),
  generateGSPStatement: vi.fn().mockResolvedValue(undefined),
  generateREXDeclaration: vi.fn().mockResolvedValue(undefined),
}))

// Rule 7: the local calendar day, not the UTC day, gates the EU GSP statement and REX
// declaration and dates the EUDR statement. Between 00:00 and 05:30 IST the two days differ.
const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile
const ship = (o: Partial<Shipment>): Shipment =>
  ({ id: 's1', name: 'MTA/EU/2620', product: 'Seamless pipes', country: 'EU', date: '2026-09-09', status: 'delivered', ...o }) as Shipment

function renderPage(opts: { shipments?: Shipment[]; product?: string } = {}) {
  return render(
    <EUCompliance
      companyProfile={profile}
      selectedProduct={opts.product ?? 'Steel pipes'}
      selectedCountries={['EU']}
      shipments={opts.shipments ?? []}
    />,
  )
}
const hsInputs = () => screen.getAllByPlaceholderText('e.g. 6109.10')
const gspButton = () => screen.getByRole('button', { name: /Generate GSP Statement/i }) as HTMLButtonElement

describe('EU Compliance uses the local calendar day (IST early morning)', () => {
  const originalTz = process.env.TZ
  beforeAll(() => {
    process.env.TZ = 'Asia/Kolkata'
  })
  afterAll(() => {
    if (originalTz === undefined) delete process.env.TZ
    else process.env.TZ = originalTz
  })
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('GSP-A: 00:30 IST on 1 Jan 2027, HS 7304.41 is unconfirmed (not suspended) and needs the tick', () => {
    vi.setSystemTime(new Date('2026-12-31T19:00:00Z'))
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '7304.41' } })
    const reason = screen.getByTestId('gsp-block-reason').textContent ?? ''
    expect(reason).toMatch(/I have read this note/)
    expect(reason).not.toMatch(/suspended/i)
    expect(gspButton().disabled).toBe(true)
    fireEvent.click(screen.getAllByLabelText('I have read this note')[0])
    expect(gspButton().disabled).toBe(false)
  })

  it('GSP-B: 00:30 IST on 1 Jan 2026, HS 7304.41 is suspended', () => {
    vi.setSystemTime(new Date('2025-12-31T19:00:00Z'))
    renderPage()
    fireEvent.change(hsInputs()[0], { target: { value: '7304.41' } })
    expect(screen.getByTestId('gsp-block-reason').textContent).toMatch(/suspended/i)
  })

  it('GSP-C: at the GSP-A time an EU shipment with HS 73043111 reads Unconfirmed in the panel', () => {
    vi.setSystemTime(new Date('2026-12-31T19:00:00Z'))
    renderPage({ shipments: [ship({ hsCode: '73043111' })] })
    const panel = within(screen.getByTestId('eu-gsp-shipments'))
    expect(panel.getByText('Unconfirmed')).toBeTruthy()
    expect(panel.queryByText(/Suspended/)).toBeNull()
  })

  it('GSP-D: at the GSP-A time HS 7304.41 in the REX form needs the tick', () => {
    vi.setSystemTime(new Date('2026-12-31T19:00:00Z'))
    renderPage()
    fireEvent.change(hsInputs()[1], { target: { value: '7304.41' } })
    expect(screen.getByTestId('rex-block-reason').textContent).toMatch(/I have read this note/)
  })

  it('EUDR-E: 00:30 IST on 10 Nov the statement is dated 2026-11-10', () => {
    vi.setSystemTime(new Date('2026-11-09T19:00:00Z'))
    renderPage({ product: 'Cocoa' })
    fireEvent.click(screen.getByRole('tab', { name: /supply chain due diligence/i }))
    fireEvent.click(screen.getByRole('button', { name: /generate eudr statement/i }))
    expect(generateEUDRDueDiligenceStatement).toHaveBeenCalledTimes(1)
    expect(vi.mocked(generateEUDRDueDiligenceStatement).mock.calls[0][0]).toMatchObject({ declarationDate: '2026-11-10' })
  })
})
