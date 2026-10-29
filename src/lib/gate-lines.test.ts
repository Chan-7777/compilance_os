import { describe, it, expect, vi, beforeEach } from 'vitest'

// runGateCheck talks to Supabase for tariff rows, sanctions and emissions.
// Tariff rows come back empty (defaults apply) and every buyer screens clear,
// so the only thing that differs between HS codes is CBAM scope.
// The shipment's issued invoice is read through the shared facts loader
// (invoices ... order ... limit); `db.invoices` is what that read returns.
const { invoke, db } = vi.hoisted(() => ({
  invoke: vi.fn<(name: string, opts?: unknown) => Promise<unknown>>(async name =>
    name === 'sanctions-check' ? { data: { risk_level: 'clear', matches: [] } }
    : name === 'climatiq-emissions' ? { data: { co2e_tonnes: 10, formatted: '10.0 tCO2e', activity_id: 'steel' } }
    : { data: null }),
  db: { invoices: [] as unknown[], reads: 0, error: null as null | { message: string }, tariff: null as null | { mfn_rate: number; preferential_rate: number } },
}))
vi.mock('./supabase', () => {
  // Each .eq() returns a new chain that remembers its filters, so the destination
  // tariff lookup (country_code = the market) and India's own lookup (country_code = IN)
  // can answer differently inside one Promise.all.
  const make = (filters: Record<string, unknown> = {}) => {
    const chain: Record<string, unknown> = {}
    chain.select = () => chain
    chain.eq = (k: string, v: unknown) => make({ ...filters, [k]: v })
    chain.maybeSingle = async () => ({ data: filters.country_code && filters.country_code !== 'IN' ? db.tariff : null })
    chain.order = () => chain
    chain.limit = async () => { db.reads += 1; return { data: db.invoices, error: db.error } }
    return chain
  }
  return { supabase: { from: () => make(), functions: { invoke } } }
})

import { runGateCheck } from './api'
import { CBAM_LEVY_BASIS } from '@/data/cbam-price'
import { generateChecklist } from '@/utils/checklist-generator'
import { calculateRiskScore } from '@/utils/risk-scoring'
import type { Shipment, CompanyProfile } from '@/types'

const profile: CompanyProfile = { name: 'Meridian', size: 'medium' }
const allChecked = Object.fromEntries(generateChecklist('Valves and tubes', 'EU').map(c => [String(c.id), true]))

// Primary line is a valve (8481, not CBAM). A smaller line is hot-rolled steel
// (7208, CBAM Annex I). Only the per-line check can see the steel.
const shipment: Shipment = {
  id: 's1', name: 'EU order 14', product: 'Valves and tubes', country: 'EU', date: '2026-09-15',
  status: 'pending', hsCode: '84819090', buyerName: 'Acme GmbH',
}

beforeEach(() => { invoke.mockClear(); db.invoices = []; db.reads = 0; db.error = null; db.tariff = null })

describe('runGateCheck over invoice lines', () => {
  it('precondition: the non-HS parts of the check pass for this shipment', () => {
    expect(calculateRiskScore(shipment.product, shipment.country, profile).score).toBeLessThan(50)
  })

  it('single-HS shipment (no invoice) is unchanged: primary HS only', async () => {
    const r = await runGateCheck(shipment, allChecked, profile)
    expect(r.gate_status).toBe('approved')
    expect(r.hs_validation.hs_code).toBe('84819090')
    expect(r.cbam_scope?.applies).toBe(false)
    expect(r.per_hs).toBeUndefined()
  })

  it('checks every distinct line HS code; the worst status wins', async () => {
    const r = await runGateCheck({ ...shipment, lineHsCodes: ['84819090', '72081000'] }, allChecked, profile)
    expect(r.gate_status).toBe('pending')
    expect(r.blocking_reasons.some(x => /CBAM/.test(x) && /72081000/.test(x))).toBe(true)
    expect(r.hs_validation.hs_code).toBe('84819090, 72081000')
    expect(r.per_hs?.map(p => [p.hs_code, p.gate_status])).toEqual([
      ['84819090', 'approved'],
      ['72081000', 'pending'],
    ])
  })

  it('screens the buyer once, not once per HS code', async () => {
    await runGateCheck({ ...shipment, lineHsCodes: ['84819090', '72081000', '73041910'] }, allChecked, profile)
    expect(invoke.mock.calls.filter(c => c[0] === 'sanctions-check')).toHaveLength(1)
  })
})

// ── FIX-17 / FIX-31: one weight source, and a levy that names its basis ──────────
const steel: Shipment = {
  id: 'c1', name: 'Steel order', product: 'Steel', country: 'EU', date: '2026-09-15',
  status: 'pending', hsCode: '72081000', buyerName: 'Acme GmbH', shipmentValue: 3_150_000,
}
const invoiceLine = (lineNo: number, netWeightKg: number | null, hsCode = '72081000') => ({
  line_no: lineNo, description: 'Hot rolled steel', hs_code: hsCode, amount: 1000,
  net_weight_kg: netWeightKg, gross_weight_kg: null, package_count: null, package_kind: null,
})
const invoice = (...lines: ReturnType<typeof invoiceLine>[]) => [{
  invoice_number: 'INV-1', currency: 'EUR', fx_rate_inr: null, fx_rate_date: null, buyer_name: 'Acme GmbH',
  port_of_loading: null, port_of_discharge: null, destination_country: null, payment_terms: null,
  incoterm: null, freight_amount: null, insurance_amount: null, invoice_line_items: lines,
}]
const emissionsCalls = () => invoke.mock.calls.filter(c => c[0] === 'climatiq-emissions')
const cbamReason = (reasons: string[]) => reasons.find(x => /CBAM scope/.test(x)) ?? ''

describe('Gate emissions use the invoice weight', () => {
  it('tracer: steel 12,000 kg + textile 3,000 kg sends only the steel line weight for the steel HS', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, 3000, '61091000'))
    await runGateCheck({ ...steel, lineHsCodes: ['72081000', '61091000'] }, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(1)
    const body = (emissionsCalls()[0][1] as { body: { weight_kg: number; hs_code: string } }).body
    expect(body.weight_kg).toBe(12000)
    expect(body.hs_code).toBe('72081000')
    expect(db.reads).toBe(1)
  })

  it('sends the summed net weight of the issued invoice lines', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, 8000))
    await runGateCheck(steel, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(1)
    expect((emissionsCalls()[0][1] as { body: { weight_kg: number } }).body.weight_kg).toBe(20000)
  })

  it('estimates nothing without an issued invoice, whatever the shipment value, and says what to enter', async () => {
    const r = await runGateCheck(steel, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(0)
    expect(r.cbam_scope?.co2e_tonnes).toBeUndefined()
    expect(r.cbam_scope?.estimated_levy_eur).toBeUndefined()
    expect(cbamReason(r.blocking_reasons)).toMatch(/enter net weights/)
  })

  it('says there is no line with the HS code, and estimates nothing for it, when the invoice lacks it', async () => {
    db.invoices = invoice(invoiceLine(1, 12000))
    const r = await runGateCheck({ ...steel, lineHsCodes: ['72081000', '73041910'] }, allChecked, profile)
    expect(r.blocking_reasons.some(x => x.includes('has no line with HS 73041910'))).toBe(true)
    const sent = emissionsCalls().map(c => (c[1] as { body: { hs_code: string } }).body.hs_code)
    expect(sent).not.toContain('73041910')
    expect(db.reads).toBe(1)
  })

  it('a missing weight on a line of another HS does not stop the estimate for a complete CBAM line', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, null, '61091000'))
    await runGateCheck({ ...steel, lineHsCodes: ['72081000', '61091000'] }, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(1)
    expect((emissionsCalls()[0][1] as { body: { weight_kg: number } }).body.weight_kg).toBe(12000)
  })

  it('two lines for one CBAM code with one weight missing is weight not on file, with no estimate', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, null))
    const r = await runGateCheck({ ...steel, lineHsCodes: ['72081000'] }, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(0)
    expect(cbamReason(r.blocking_reasons)).toMatch(/enter net weights/)
  })

  it('single-HS path keeps its figure when the shipment HS has punctuation', async () => {
    db.invoices = invoice(invoiceLine(1, 5000))
    await runGateCheck({ ...steel, hsCode: '7208.10.00' }, allChecked, profile)
    expect((emissionsCalls()[0][1] as { body: { weight_kg: number } }).body.weight_kg).toBe(5000)
  })

  it('single-HS path keeps its figure when the shipment HS is at another precision', async () => {
    db.invoices = invoice(invoiceLine(1, 5000))
    await runGateCheck({ ...steel, hsCode: '720810' }, allChecked, profile)
    expect((emissionsCalls()[0][1] as { body: { weight_kg: number } }).body.weight_kg).toBe(5000)
  })

  it('single-HS path: a sole invoice line with a blank HS loses its figure and the Gate says there is no line', async () => {
    db.invoices = invoice(invoiceLine(1, 5000, ''))
    const r = await runGateCheck({ ...steel, hsCode: '7208.10' }, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(0)
    expect(cbamReason(r.blocking_reasons)).toContain('has no line with HS 7208.10')
  })

  it('no issued invoice keeps the existing wording', async () => {
    const r = await runGateCheck(steel, allChecked, profile)
    expect(cbamReason(r.blocking_reasons)).toContain("enter net weights on the shipment's issued invoice")
  })

  it('two CBAM lines are estimated on their own weights and the headline is the sum of the two figures', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, 8000, '76011000'))
    const r = await runGateCheck({ ...steel, lineHsCodes: ['72081000', '76011000'] }, allChecked, profile)
    const sent = emissionsCalls().map(c => {
      const b = (c[1] as { body: { weight_kg: number; hs_code: string } }).body
      return [b.weight_kg, b.hs_code]
    })
    expect(sent).toEqual([[12000, '72081000'], [8000, '76011000']])
    expect(r.cbam_scope?.co2e_tonnes).toBe(20)
    expect(r.cbam_scope?.sector).toBe('Iron and steel, Aluminium')
  })

  it('two CBAM lines with one weight missing show no headline total', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, null, '76011000'))
    const r = await runGateCheck({ ...steel, lineHsCodes: ['72081000', '76011000'] }, allChecked, profile)
    expect(r.cbam_scope?.applies).toBe(true)
    expect(r.cbam_scope?.co2e_tonnes).toBeUndefined()
    expect(r.cbam_scope?.estimated_levy_eur).toBeUndefined()
  })

  it('treats an invoice line without a net weight as weight not on file, not a partial sum', async () => {
    db.invoices = invoice(invoiceLine(1, 12000), invoiceLine(2, null))
    const r = await runGateCheck(steel, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(0)
    expect(cbamReason(r.blocking_reasons)).toMatch(/enter net weights/)
  })

  it('reads the invoice once for a shipment with several HS lines', async () => {
    db.invoices = invoice(invoiceLine(1, 5000))
    await runGateCheck({ ...steel, lineHsCodes: ['72081000', '73041910'] }, allChecked, profile)
    expect(db.reads).toBe(1)
  })

  it('does not read the invoice for a shipment that is not in CBAM scope', async () => {
    await runGateCheck(shipment, allChecked, profile)
    expect(db.reads).toBe(0)
  })

  it('says the invoice could not be read, not that weights are missing, when the read fails', async () => {
    db.error = { message: 'network down' }
    const r = await runGateCheck(steel, allChecked, profile)
    expect(emissionsCalls()).toHaveLength(0)
    expect(cbamReason(r.blocking_reasons)).toMatch(/could not be read/)
  })

  it('prints the levy with the basis it was computed on', async () => {
    db.invoices = invoice(invoiceLine(1, 20000))
    const r = await runGateCheck(steel, allChecked, profile)
    expect(cbamReason(r.blocking_reasons)).toContain(CBAM_LEVY_BASIS.shortLabel)
    expect(r.cbam_scope?.co2e_tonnes).toBe(10)
    expect(r.cbam_scope?.estimated_levy_eur).toBe(Math.round(10 * CBAM_LEVY_BASIS.eurPerTonne))
  })
})

// ── FIX-18: "No FTA in force" where none is, no invented rate where it is ──────────
describe('Gate FTA line follows what is in force', () => {
  const to = (country: Shipment['country']): Shipment => ({
    id: 'f1', name: 'Textile order', product: 'Textiles', country, date: '2026-10-01',
    status: 'pending', hsCode: '61091000', buyerName: 'Acme GmbH', shipmentValue: 1_000_000,
  })
  const fta = async (country: Shipment['country']) =>
    (await runGateCheck(to(country), {}, profile)).fta_eligibility

  it('EU is not in force: no agreement name, no rates, even with a tariff row loaded', async () => {
    db.tariff = { mfn_rate: 0, preferential_rate: 0 }
    const f = await fta('EU')
    expect(f.in_force).toBe(false)
    expect(f.eligible).toBe(false)
    expect(f.agreement).toBe('No FTA in force')
    expect(f.mfn_rate).toBeNull()
    expect(f.preferential_rate).toBeNull()
    expect(f.potential_savings).toBeNull()
    expect(f.saving_note).toContain('No FTA in force')
  })

  it('US is not in force either', async () => {
    db.tariff = { mfn_rate: 5, preferential_rate: 2 }
    const f = await fta('US')
    expect(f.in_force).toBe(false)
    expect(f.agreement).toBe('No FTA in force')
    expect(f.preferential_rate).toBeNull()
  })

  it('UK is in force but no CETA rates are loaded: says so, invents no rate', async () => {
    const f = await fta('UK')
    expect(f.in_force).toBe(true)
    expect(f.agreement).toBe('India-UK CETA')
    expect(f.mfn_rate).toBeNull()
    expect(f.preferential_rate).toBeNull()
    expect(f.potential_savings).toBeNull()
    expect(f.saving_note).toMatch(/In force; the preferential rate depends on the HS line/)
  })

  it('UAE with a loaded row keeps the rates and labels them indicative', async () => {
    db.tariff = { mfn_rate: 5, preferential_rate: 0 }
    const f = await fta('UAE')
    expect(f.in_force).toBe(true)
    expect(f.mfn_rate).toBe(5)
    expect(f.preferential_rate).toBe(0)
    expect(f.potential_savings).toBe(50_000)
    expect(f.saving_note).toMatch(/indicative/)
  })

  it('UAE without a row is in force and points to the official tool, with no rate', async () => {
    const f = await fta('UAE')
    expect(f.in_force).toBe(true)
    expect(f.preferential_rate).toBeNull()
    expect(f.saving_note).toContain('Saving depends on the HS line')
  })
})

// ── FIX-16: the Gate's risk figure is the destination risk, the same number the list shows ──
describe('Gate risk figure is the labelled destination risk', () => {
  const products = ['food', 'textiles', 'chemicals', 'electronics', 'steel', 'pharma', 'automotive', 'machinery', 'general']
  const markets = ['EU', 'US', 'UK', 'UAE', 'Japan', 'Australia'] as const
  const find = (ok: (n: number) => boolean) => {
    for (const product of products) for (const country of markets) {
      const score = calculateRiskScore(product, country, profile).score
      if (ok(score)) return { product, country, score }
    }
    throw new Error('no product/market pair in range')
  }
  const gate = (pair: { product: string; country: Shipment['country'] }) => {
    const s: Shipment = { id: 'r1', name: 'Risk order', product: pair.product, country: pair.country, date: '2026-10-01', status: 'pending', riskScore: 36 }
    const checked = Object.fromEntries(generateChecklist(pair.product, pair.country).map(c => [String(c.id), true]))
    return runGateCheck(s, checked, profile)
  }

  it('a high figure is named destination risk and equals calculateRiskScore for the shipment', async () => {
    const pair = find(n => n >= 70)
    const r = await gate(pair)
    expect(r.blocking_reasons).toContain(`Destination risk is high (${pair.score}/100) — lender approval unlikely`)
    expect(r.blocking_reasons.join(' ')).not.toContain('(36/100)')
  })

  it('a moderate figure is named destination risk too', async () => {
    const pair = find(n => n >= 50 && n < 70)
    const r = await gate(pair)
    expect(r.blocking_reasons).toContain(`Moderate destination risk (${pair.score}/100) — lender review required`)
  })
})

// The CBAM declaration is the EU importer's (or its authorised declarant's)
// obligation, not the Indian exporter's. The Gate says the HS code is in scope
// and does not tell the exporter to file anything (FIX-22, removals only).
describe('Gate CBAM reason does not put the declaration on the exporter', () => {
  it('names the HS code and sector and gives no filing instruction', async () => {
    const r = await runGateCheck(steel, allChecked, profile)
    const reason = cbamReason(r.blocking_reasons)
    expect(reason).toContain('72081000')
    expect(reason).toContain('Iron and steel')
    expect(reason).not.toMatch(/CBAM portal/i)
    expect(reason).not.toMatch(/before customs clearance/i)
    expect(reason).not.toMatch(/\bfile\b/i)
  })
})

describe('CBAM_LEVY_BASIS', () => {
  it('is official or indicative and names a price per tonne', () => {
    expect(['official', 'indicative']).toContain(CBAM_LEVY_BASIS.kind)
    expect(CBAM_LEVY_BASIS.eurPerTonne).toBeGreaterThan(0)
    expect(CBAM_LEVY_BASIS.shortLabel.length).toBeGreaterThan(10)
    expect(CBAM_LEVY_BASIS.label.length).toBeGreaterThan(40)
  })

  it('cites a primary EU source with a retrieval date and a quote', () => {
    const { source } = CBAM_LEVY_BASIS
    expect(new URL(source.url).hostname).toMatch(/(^|\.)europa\.eu$/)
    expect(source.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(source.quote.trim().length).toBeGreaterThan(20)
    expect(source.title.trim().length).toBeGreaterThan(0)
  })
})
