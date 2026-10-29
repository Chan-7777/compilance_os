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
  db: { invoices: [] as unknown[], reads: 0, error: null as null | { message: string } },
}))
vi.mock('./supabase', () => {
  const chain: Record<string, unknown> = {}
  chain.select = () => chain
  chain.eq = () => chain
  chain.maybeSingle = async () => ({ data: null })
  chain.order = () => chain
  chain.limit = async () => { db.reads += 1; return { data: db.invoices, error: db.error } }
  return { supabase: { from: () => chain, functions: { invoke } } }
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

beforeEach(() => { invoke.mockClear(); db.invoices = []; db.reads = 0; db.error = null })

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
const invoiceLine = (lineNo: number, netWeightKg: number | null) => ({
  line_no: lineNo, description: 'Hot rolled steel', hs_code: '72081000', amount: 1000,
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
