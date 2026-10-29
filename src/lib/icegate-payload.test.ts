// The ICEGATE draft used to be filled with stand-ins (USD at 83, "Overseas Importer",
// CONT0000001, TEST_SIGNATURE, Rotterdam for Hamburg, "PENDING", "XXXXXXXXXX").
// Now the draft comes only from the shipment and its issued invoice; anything the app
// does not hold is null and named in `missing`, and a draft with a gap is a sample.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildIcegatePayload,
  coerceIcegateFacts,
  type IcegateFacts,
  type IcegateBuildOptions,
} from '../../supabase/functions/_shared/icegate-payload.ts'

const options: IcegateBuildOptions = { jobNumber: 1234567, now: new Date('2026-10-29T10:00:00Z'), signature: null }

const STAND_INS = ['Overseas Importer', 'CONT0000001', 'TEST_SIGNATURE', 'NLRTM', 'XXXXXXXXXX', 'PENDING']

function eurFacts(): IcegateFacts {
  return {
    iec: '0123456789',
    exporterName: 'Meridian Exports Pvt Ltd',
    chaLicence: 'CHA/MUM/1234',
    gstin: '27ABCDE1234F1Z5',
    shipment: {
      id: 'ship-1', name: 'Hamburg lot', product: 'steel', country: 'DE', hsCode: '73041900',
      value: 20000, valueCurrency: 'EUR', buyerName: 'Shipment Buyer', date: '2026-10-01',
    },
    invoice: {
      invoiceNumber: 'INV/26-27/0042', invoiceDate: '2026-10-02', currency: 'EUR', fxRateInr: 89.123456, fxRateDate: '2026-10-02',
      buyerName: 'Hanseatic Stahl GmbH', portOfLoading: 'INNSA1', portOfDischarge: 'DEHAM', destinationCountry: 'DE',
      paymentTerms: 'LC at 30 days', incoterm: 'CIF', freightAmount: 400, insuranceAmount: 90,
      lines: [
        { lineNo: 1, description: 'Seamless steel tubes', hsCode: '73041900', amount: 12000, netWeightKg: 1000, grossWeightKg: 1100, packageCount: 10, quantity: 100, unitPrice: 120, uom: 'NOS' },
        { lineNo: 2, description: 'Steel fittings', hsCode: '73079990', amount: 8000, netWeightKg: 500.5, grossWeightKg: 550, packageCount: 5, quantity: 80, unitPrice: 100, uom: 'NOS' },
      ],
    },
  }
}

const completeDeclared = {
  exporterAddress: '1 Port Road', exporterCity: 'Mumbai', exporterState: 'Maharashtra', exporterPin: '400001', exporterStateCode: 'MH',
  exporterType: 'R', exporterClass: 'P', schemeCode: 'SC', natureOfCargo: 'GEN', igstPaymentStatus: 'NIL', countryOfManufacture: 'IN',
  containerNumber: 'MSKU1234567', containerSize: '20', billOfLadingNumber: 'BL-77', buyerAddress: 'Hafenstrasse 1, Hamburg',
}

type Model = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const master = (r: ReturnType<typeof buildIcegatePayload>) => (r.payload as Model).master as Model

describe('buildIcegatePayload', () => {
  it('copies currency and the FX rate exactly as stored, and takes the buyer from the invoice', () => {
    const r = buildIcegatePayload(eurFacts(), options)
    const fx = master(r).exchangeModel[0]
    expect(fx.invoiceCurrencyCode).toBe('EUR')
    expect(fx.rate).toBe(89.123456)
    expect(master(r).invoiceModel[0].buyerName).toBe('Hanseatic Stahl GmbH')
    expect(master(r).invoiceModel[0].invoiceCurrency).toBe('EUR')
    expect(master(r).invoiceModel[0].actualInvoiceNo).toBe('INV/26-27/0042')
  })

  it('falls back to the shipment buyer only when the invoice has none', () => {
    const f = eurFacts()
    f.invoice!.buyerName = null
    expect(master(buildIcegatePayload(f, options)).invoiceModel[0].buyerName).toBe('Shipment Buyer')
  })

  it('takes ports, destination, terms, freight and insurance from the invoice, with no estimates', () => {
    const m = master(buildIcegatePayload(eurFacts(), options))
    expect(m.portOfLoading).toBe('INNSA1')
    expect(m.portOfDischarge).toBe('DEHAM')
    expect(m.portOfFinalDestination).toBe('DEHAM')
    expect(m.countryOfFinalDestination).toBe('DE')
    expect(m.invoiceModel[0].natureOfContract).toBe('CIF')
    expect(m.invoiceModel[0].natureOfPayment).toBe('LC')
    expect(m.invoiceModel[0].periodOfPayment).toBe('30D')
    expect(m.invoiceModel[0].freightAmount).toBe(400)
    expect(m.invoiceModel[0].insuranceAmount).toBe(90)
  })

  it.each([
    ['full EUR facts', eurFacts()],
    ['a shipment with no invoice and no profile', {
      iec: null, exporterName: null, chaLicence: null,
      shipment: { id: 's', name: null, product: null, country: 'EU', hsCode: null, value: null, valueCurrency: null, buyerName: null, date: null },
      invoice: null,
    } as IcegateFacts],
  ])('leaves no stand-in values in the payload for %s', (_label, facts) => {
    const r = buildIcegatePayload(facts, options)
    const json = JSON.stringify(r.payload)
    for (const s of STAND_INS) expect(json).not.toContain(s)
    expect(master(r).exchangeModel[0].rate).not.toBe(83)
  })

  it('with no invoice and no profile, the missing facts are null and named', () => {
    const r = buildIcegatePayload({
      iec: null, exporterName: null, chaLicence: null,
      shipment: { id: 's', name: null, product: null, country: 'EU', hsCode: null, value: null, valueCurrency: null, buyerName: null, date: null },
      invoice: null,
    }, options)
    expect(master(r).exchangeModel[0].invoiceCurrencyCode).toBeNull()
    expect(master(r).exchangeModel[0].rate).toBeNull()
    expect(master(r).invoiceModel[0].buyerName).toBeNull()
    expect(master(r).portOfDischarge).toBeNull()
    expect(r.missing).toEqual(expect.arrayContaining([
      'IEC', 'Exporter name', 'CHA licence', 'Invoice number', 'Invoice currency', 'Exchange rate', 'Buyer name', 'Port of discharge',
    ]))
    expect(r.sample).toBe(true)
  })

  it('always names the container number and the DSC signature as missing, and is a sample', () => {
    const r = buildIcegatePayload(eurFacts(), options)
    expect(r.missing).toContain('Container number')
    expect(r.missing).toContain('DSC signature')
    expect(r.sample).toBe(true)
  })

  it('is not a sample only when every fact is present and a signature exists', () => {
    const f = { ...eurFacts(), declared: completeDeclared }
    const unsigned = buildIcegatePayload(f, options)
    expect(unsigned.missing).toEqual(['DSC signature'])
    expect(unsigned.sample).toBe(true)

    const signed = buildIcegatePayload(f, { ...options, signature: 'MIIB-real-signature' })
    expect(signed.missing).toEqual([])
    expect(signed.sample).toBe(false)
  })

  it('stays a sample when facts are missing even if a signature exists', () => {
    const r = buildIcegatePayload(eurFacts(), { ...options, signature: 'MIIB-real-signature' })
    expect(r.missing.length).toBeGreaterThan(0)
    expect(r.missing).not.toContain('DSC signature')
    expect(r.sample).toBe(true)
  })

  it('sums line weights, and a line without a weight makes the total null and named', () => {
    const ok = buildIcegatePayload({ ...eurFacts(), declared: completeDeclared }, options)
    expect(master(ok).netWeight).toBe(1500.5)
    expect(master(ok).grossWeight).toBe(1650)
    expect(master(ok).totalNumberOfPackages).toBe(15)

    const f = eurFacts()
    f.invoice!.lines[1].netWeightKg = null
    const noNet = buildIcegatePayload(f, options)
    expect(master(noNet).netWeight).toBeNull()
    expect(master(noNet).grossWeight).toBe(1650)
    expect(noNet.missing).toContain('Net weight')
    expect(noNet.missing).not.toContain('Gross weight')

    const g = eurFacts()
    g.invoice!.lines[0].grossWeightKg = null
    const noGross = buildIcegatePayload(g, options)
    expect(master(noGross).grossWeight).toBeNull()
    expect(noGross.missing).toContain('Gross weight')
  })

  it('does not derive payment terms it cannot read', () => {
    const f = eurFacts()
    f.invoice!.paymentTerms = 'Open account, as agreed'
    const r = buildIcegatePayload(f, options)
    expect(master(r).invoiceModel[0].natureOfPayment).toBeNull()
    expect(master(r).invoiceModel[0].periodOfPayment).toBeNull()
    expect(r.missing).toEqual(expect.arrayContaining(['Nature of payment', 'Period of payment']))
  })

  it('does not estimate freight or insurance when the invoice has none', () => {
    const f = eurFacts()
    f.invoice!.freightAmount = null
    f.invoice!.insuranceAmount = null
    const r = buildIcegatePayload(f, options)
    expect(master(r).invoiceModel[0].freightAmount).toBeNull()
    expect(master(r).invoiceModel[0].insuranceAmount).toBeNull()
    expect(r.missing).toEqual(expect.arrayContaining(['Freight amount', 'Insurance amount']))
  })

  it('gives the same payload for the same facts and options', () => {
    const a = buildIcegatePayload(eurFacts(), options)
    const b = buildIcegatePayload(eurFacts(), { ...options })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect((a.payload as Model).headerField.jobNumber).toBe(1234567)
    expect((a.payload as Model).headerField.jobDate).toBe('20261029')
  })
})

describe('coerceIcegateFacts (client input is untrusted)', () => {
  it('keeps invoice facts the client sent and drops values of the wrong type', () => {
    const f = coerceIcegateFacts(
      { id: 'ship-1', name: 'Lot', country: 'DE', hsCode: '7304', shipmentValue: 5, valueCurrency: 'EUR', buyer: 'B', date: '2026-10-01' },
      { invoiceNumber: 'INV-1', currency: 'EUR', fxRateInr: '89.123456', buyerName: 42, freightAmount: 'abc', lines: [{ lineNo: 1, description: 'Tubes', hsCode: '7304', amount: 10, netWeightKg: '5', grossWeightKg: null, packageCount: 2 }] },
      { iec: '0123456789', exporterName: 'Co', chaLicence: null, gstin: null },
    )
    expect(f.invoice!.invoiceNumber).toBe('INV-1')
    expect(f.invoice!.fxRateInr).toBe(89.123456)
    expect(f.invoice!.buyerName).toBeNull()
    expect(f.invoice!.freightAmount).toBeNull()
    expect(f.invoice!.lines[0].netWeightKg).toBe(5)
    expect(f.shipment.buyerName).toBe('B')
    expect(f.iec).toBe('0123456789')
  })

  it('treats a missing or non-object facts value as no invoice', () => {
    const s = { id: 'ship-1' }
    const p = { iec: null, exporterName: null, chaLicence: null, gstin: null }
    expect(coerceIcegateFacts(s, undefined, p).invoice).toBeNull()
    expect(coerceIcegateFacts(s, 'x', p).invoice).toBeNull()
    expect(coerceIcegateFacts(s, null, p).invoice).toBeNull()
  })
})

describe('customs-filing source', () => {
  const src = readFileSync(resolve(__dirname, '../../supabase/functions/customs-filing/index.ts'), 'utf8')

  it('uses the shared builder and keeps none of the stand-in values', () => {
    expect(src).toContain("../_shared/icegate-payload.ts")
    expect(src).toContain('buildIcegatePayload')
    for (const s of ['Overseas Importer', 'CONT0000001', 'TEST_SIGNATURE', 'XXXXXXXXXX', "'PENDING'"]) {
      expect(src).not.toContain(s)
    }
  })

  it('never submits a sample to ICEGATE, even in live mode', () => {
    // The only call to submitToICEGATE must sit behind the sample check.
    const idx = src.indexOf('await submitToICEGATE(')
    expect(idx).toBeGreaterThan(-1)
    const before = src.slice(0, idx)
    expect(before).toMatch(/if \(\s*isLive\s*&&\s*!sample\s*\)/)
  })

  it('returns sample and missing', () => {
    expect(src).toMatch(/\bsample,/)
    expect(src).toMatch(/\bmissing,/)
  })
})
