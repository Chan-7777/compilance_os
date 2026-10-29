import { describe, it, expect, vi, beforeEach } from 'vitest'

// Run 8: no invented savings. A % or Rs saving is shown only when a real
// preferential rate is loaded (hs_tariff_rates). Without one the app says
// "Saving depends on the HS line" and names the official tariff tool.

const { tariffRow } = vi.hoisted(() => ({
  tariffRow: { current: null as null | { country_code: string; mfn_rate: number; preferential_rate: number; agreement: string; source?: string | null } },
}))
vi.mock('./supabase', () => {
  const chain: Record<string, unknown> = {}
  chain.select = () => chain
  chain.eq = () => chain
  chain.in = async () => ({ data: tariffRow.current ? [tariffRow.current] : [] })
  chain.maybeSingle = async () => ({ data: tariffRow.current })
  const invoke = async (name: string) =>
    name === 'sanctions-check' ? { data: { risk_level: 'clear', matches: [] } } : { data: null }
  return { supabase: { from: () => chain, functions: { invoke } } }
})

import { fetchBatchFTASavings, fetchFTASavings, fetchExportSchemes, runGateCheck } from './api'
import { dutySaving, savingCheckNote, OFFICIAL_TARIFF_TOOLS } from './fta-savings'
import { ukDctsStatusForIndia, UK_DCTS_GRADUATED_INDIA, UK_TRADE_NOTE } from './gsp'
import { generateBankReadyDealPack } from './deal-pack'
import { generateGSPStatement, type GSPStatementData } from './eu-documents'
import type { Shipment, CompanyProfile } from '@/types'

beforeEach(() => { tariffRow.current = null })

function capture(run: () => void): string {
  let written = ''
  const fakeWin = { document: { write: (s: string) => { written += s }, close: () => {} } }
  const spy = vi.spyOn(window, 'open').mockReturnValue(fakeWin as unknown as Window)
  try { run() } finally { spy.mockRestore() }
  return written
}
const text = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''

describe('dutySaving: no number without a loaded preferential rate', () => {
  it.each(['UAE', 'Japan', 'Australia'])('%s with no tariff row: no saving, a pointer to the official tool', c => {
    const r = dutySaving(c, 1_000_000, null)
    expect(r.savings).toBeNull()
    expect(r.preferential_rate).toBeNull()
    expect(r.preferential_duty).toBeNull()
    expect(r.rates_loaded).toBe(false)
    expect(r.check_note).toContain('Saving depends on the HS line')
    expect(r.check_note).toContain(OFFICIAL_TARIFF_TOOLS[c].url)
  })

  it('a loaded row gives the real saving', () => {
    const r = dutySaving('UAE', 1_000_000, { mfn_rate: 5, preferential_rate: 0 })
    expect(r.savings).toBe(50_000)
    expect(r.preferential_rate).toBe(0)
    expect(r.rates_loaded).toBe(true)
    expect(r.check_note).toBeUndefined()
  })

  it('every official tool is a primary government URL', () => {
    expect(OFFICIAL_TARIFF_TOOLS.EU.url).toBe('https://trade.ec.europa.eu/access-to-markets/en/home')
    expect(OFFICIAL_TARIFF_TOOLS.UK.url).toBe('https://www.trade-tariff.service.gov.uk/')
    expect(OFFICIAL_TARIFF_TOOLS.US.url).toBe('https://hts.usitc.gov/')
    expect(OFFICIAL_TARIFF_TOOLS.UAE.url).toBe('https://www.moet.gov.ae/en/cepa_india')
    expect(OFFICIAL_TARIFF_TOOLS.Japan.url).toBe('https://www.customs.go.jp/english/tariff/index.htm')
    expect(OFFICIAL_TARIFF_TOOLS.Australia.url).toBe('https://www.abf.gov.au/importing-exporting-and-manufacturing/tariff-classification/current-tariff')
    expect(savingCheckNote('XX')).toContain('https://www.icegate.gov.in/')
  })
})

describe('dutySaving: the MFN rate carries its source (FIX-26)', () => {
  it('a loaded row with a source reports it as mfnSource', () => {
    expect(dutySaving('UAE', 1_000_000, { mfn_rate: 5, preferential_rate: 0, source: 'WTO ADB 2023' }).mfnSource).toBe('WTO ADB 2023')
  })

  it.each([null, undefined, '', '   '])('a loaded row with source %j has no mfnSource', source => {
    const r = dutySaving('UAE', 1_000_000, { mfn_rate: 5, preferential_rate: 0, source })
    expect(r.mfnSource).toBeNull()
    expect(r.rates_loaded).toBe(true)
  })

  it('no row (indicative market rate) has no mfnSource', () => {
    expect(dutySaving('EU', 1_000_000, null).mfnSource).toBeNull()
  })
})

describe('API savings paths', () => {
  it('fetchBatchFTASavings: no MFN - 3.5 estimate for UAE, Japan, Australia', async () => {
    const { results } = await fetchBatchFTASavings(['UAE', 'Japan', 'Australia'], 1_000_000, undefined, '61091000')
    for (const r of results) {
      expect(r.savings).toBeNull()
      expect(r.preferential_rate).toBeNull()
    }
  })

  it('fetchBatchFTASavings uses a loaded row', async () => {
    tariffRow.current = { country_code: 'UAE', mfn_rate: 5, preferential_rate: 0, agreement: 'India-UAE CEPA' }
    const { results } = await fetchBatchFTASavings(['UAE'], 1_000_000, undefined, '61091000')
    expect(results[0].savings).toBe(50_000)
  })

  it('fetchBatchFTASavings carries the loaded row source as mfnSource', async () => {
    tariffRow.current = { country_code: 'UAE', mfn_rate: 5, preferential_rate: 0, agreement: 'India-UAE CEPA', source: 'WTO ADB 2023' }
    const { results } = await fetchBatchFTASavings(['UAE'], 1_000_000, undefined, '61091000')
    expect(results[0].mfnSource).toBe('WTO ADB 2023')
  })

  it('fetchBatchFTASavings: a row with an empty source has no mfnSource', async () => {
    tariffRow.current = { country_code: 'UAE', mfn_rate: 5, preferential_rate: 0, agreement: 'India-UAE CEPA', source: '' }
    const { results } = await fetchBatchFTASavings(['UAE'], 1_000_000, undefined, '61091000')
    expect(results[0].mfnSource).toBeNull()
  })

  it('fetchFTASavings carries the loaded row source as mfnSource', async () => {
    tariffRow.current = { country_code: 'Australia', mfn_rate: 5, preferential_rate: 0, agreement: 'ECTA', source: 'WTO ADB 2023' }
    const r = await fetchFTASavings('Australia', 1_000_000, '61091000')
    expect(r.mfnSource).toBe('WTO ADB 2023')
  })

  it('fetchFTASavings: no estimate without a row', async () => {
    const r = await fetchFTASavings('Australia', 1_000_000, '61091000')
    expect(r.savings).toBeNull()
    expect(r.check_note).toContain('Saving depends on the HS line')
  })
})

describe('fetchExportSchemes carries the MEIS citation (FIX-10)', () => {
  it('MEIS comes through replaced, dated and cited; RoSCTL is separate', async () => {
    const { schemes } = await fetchExportSchemes()
    const meis = schemes.find(s => s.name === 'MEIS')
    expect(meis?.status).toBe('Replaced by RoDTEP')
    expect(meis?.replacedBy).toBe('RoDTEP')
    expect(meis?.replacedOn).toBe('2021-01-01')
    expect(meis?.source?.url).toContain('content.dgft.gov.in')
    expect(meis?.supportingSource?.url).toContain('content.dgft.gov.in')
    expect(schemes.find(s => s.name === 'RoSCTL')?.status).toBe('Check current rates')
  })
})

describe('gate check', () => {
  const profile: CompanyProfile = { name: 'Meridian', size: 'medium' }
  const ship = (o: Partial<Shipment>): Shipment =>
    ({ id: 's1', name: 'x', product: 'textiles', country: 'UAE', date: '2026-10-06', status: 'pending', hsCode: '61091000', shipmentValue: 1_000_000, ...o }) as Shipment

  it('UAE with no tariff row: no potential saving, a check note', async () => {
    const g = await runGateCheck(ship({}), {}, profile)
    expect(g.fta_eligibility.potential_savings).toBeNull()
    expect(g.fta_eligibility.preferential_rate).toBeNull()
    expect(g.fta_eligibility.saving_note).toContain('Saving depends on the HS line')
  })

  it('UK 7304: flags DCTS goods graduation (Ch 73) and names CETA', async () => {
    const g = await runGateCheck(ship({ country: 'UK', hsCode: '73043111', product: 'steel' }), {}, profile)
    expect(g.fta_eligibility.scheme_note).toMatch(/DCTS/)
    expect(g.fta_eligibility.scheme_note).toMatch(/Ch 73/)
    expect(g.fta_eligibility.scheme_note).toMatch(/CETA/)
  })

  it('EU 7304: flags the EU GSP suspension', async () => {
    const g = await runGateCheck(ship({ country: 'EU', hsCode: '73043111', product: 'steel' }), {}, profile)
    expect(g.fta_eligibility.scheme_note).toMatch(/S-15a/)
  })
})

describe('UK DCTS goods graduation for India (GOV.UK notice, 30 Sept 2025)', () => {
  it('lists exactly the 19 chapters of section 3.1', () => {
    expect(UK_DCTS_GRADUATED_INDIA.chapters).toEqual(
      [11, 15, 28, 29, 42, 50, 51, 52, 53, 54, 55, 56, 57, 58, 62, 63, 68, 71, 73])
    expect(UK_DCTS_GRADUATED_INDIA.from).toBe('2026-01-01')
    expect(UK_DCTS_GRADUATED_INDIA.until).toBe('2028-12-31')
  })

  it('7304 in 2026 is graduated; CETA named alongside', () => {
    const r = ukDctsStatusForIndia('7304.41', '2026-10-06')
    expect(r.status).toBe('graduated')
    expect(r.note).toMatch(/Ch 73/)
    expect(r.note).toMatch(/CETA/)
  })

  it('8481 is not graduated: DCTS still available, CETA alongside', () => {
    const r = ukDctsStatusForIndia('84819090', '2026-10-06')
    expect(r.status).toBe('available')
    expect(r.note).toMatch(/CETA/)
  })

  it('from 15 July 2028 India has left the DCTS', () => {
    expect(ukDctsStatusForIndia('84819090', '2028-07-15').status).toBe('ended')
  })

  it('the UK trade note names the goods graduation alongside CETA', () => {
    expect(UK_TRADE_NOTE).toMatch(/CETA/)
    expect(UK_TRADE_NOTE).toMatch(/graduat/i)
    expect(UK_TRADE_NOTE).toMatch(/19 chapters/)
    expect(UK_TRADE_NOTE).toMatch(/31 Dec 2028/)
  })

  it('before 1 Jan 2026 the status is unconfirmed', () => {
    expect(ukDctsStatusForIndia('73044100', '2025-12-31').status).toBe('unconfirmed')
  })
})

describe('deal pack', () => {
  const company: CompanyProfile = { name: 'Meridian', size: 'small' }
  const s: Shipment = { id: 'abc12345', name: 'Dubai tees', product: 'textiles', country: 'UAE', date: '2026-10-15', status: 'pending', hsCode: '6109.10', shipmentValue: 1_000_000, valueCurrency: 'INR' }

  it('UAE: no estimated saving, no invented preferential rate', () => {
    const t = text(capture(() => generateBankReadyDealPack(s, company, {})))
    expect(t).not.toMatch(/Estimated Duty Savings/)
    expect(t).not.toMatch(/Preferential Rate/)
    expect(t).toContain('Saving depends on the HS line')
    expect(t).toContain('https://www.moet.gov.ae/en/cepa_india')
  })
})

describe('GSP statement document', () => {
  const base: GSPStatementData = {
    exporterName: 'Meridian', exporterAddress: 'Pune', exporterIEC: '0312345678',
    buyerName: 'Rhein GmbH', buyerCountry: 'Germany', productDescription: 'T-shirts',
    hsCode: '6109.10', quantity: '100', unit: 'pcs', invoiceNumber: 'E/1', invoiceDate: '2026-09-01',
    shipmentValue: 125000, currency: 'EUR', mfnRate: null, gspRate: null, originDeclaration: '',
  }

  it('without loaded rates: no rate, no saving, a pointer to Access2Markets', () => {
    const t = text(capture(() => generateGSPStatement(base)))
    expect(t).not.toMatch(/Estimated Duty Savings/)
    expect(t).not.toMatch(/7\.5%/)
    expect(t).toContain('Saving depends on the HS line')
    expect(t).toContain('https://trade.ec.europa.eu/access-to-markets/en/home')
  })
})
