import { describe, it, expect } from 'vitest'
import {
  REALISATION_RULES,
  ruleFor,
  realisationDue,
  realisationStatus,
} from './brc'

describe('REALISATION_RULES', () => {
  it('cites a FEMA notification on every row', () => {
    for (const r of REALISATION_RULES) expect(r.citation).toMatch(/FEMA 23\(R\)/)
  })

  it('covers every export date with no gap or overlap', () => {
    const rows = [...REALISATION_RULES].sort((a, b) => (a.exportsFrom ?? '').localeCompare(b.exportsFrom ?? ''))
    expect(rows[0].exportsFrom).toBeNull()
    expect(rows[rows.length - 1].exportsTo).toBeNull()
    for (let i = 1; i < rows.length; i++) {
      const prevEnd = new Date(`${rows[i - 1].exportsTo}T00:00:00Z`)
      prevEnd.setUTCDate(prevEnd.getUTCDate() + 1)
      expect(rows[i].exportsFrom).toBe(prevEnd.toISOString().slice(0, 10))
    }
  })

  it('is 9 months before the November 2025 amendment', () => {
    expect(ruleFor('2025-11-13')).toMatchObject({ months: 9, inrMonths: null, unsettledAltMonths: null })
  })

  it('is 15 months, unsettled against 9, from 14 Nov 2025 to 4 Jun 2026', () => {
    expect(ruleFor('2025-11-14')).toMatchObject({ months: 15, unsettledAltMonths: 9, inrMonths: null })
    expect(ruleFor('2026-06-04')).toMatchObject({ months: 15, unsettledAltMonths: 9 })
  })

  it('is 9 months with no rupee period from 5 Jun to 30 Sep 2026', () => {
    expect(ruleFor('2026-06-05')).toMatchObject({ months: 9, inrMonths: null, unsettledAltMonths: null })
    expect(ruleFor('2026-09-30')).toMatchObject({ months: 9, inrMonths: null })
  })

  it('is 9 months, 12 in rupees, from 1 Oct 2026', () => {
    expect(ruleFor('2026-10-01')).toMatchObject({ months: 9, inrMonths: 12, unsettledAltMonths: null })
  })
})

describe('realisationDue — which date it counts from', () => {
  it('counts from a shipment date that came from a shipping bill', () => {
    expect(realisationDue({
      invoiceDate: '2026-10-01', invoiceCurrency: 'USD',
      shipmentDate: '2026-10-15', shipmentDateSource: 'shipping_bill',
    })).toMatchObject({ basisDate: '2026-10-15', basisSource: 'shipping_bill', months: 9, dueDate: '2027-07-15' })
  })

  it('counts from a typed ship date and says so', () => {
    expect(realisationDue({
      invoiceDate: '2026-10-01', invoiceCurrency: 'USD',
      shipmentDate: '2026-10-05', shipmentDateSource: 'entered',
    })).toMatchObject({ basisSource: 'entered', dueDate: '2027-07-05' })
  })

  it('treats a shipment date of unknown origin as entered', () => {
    expect(realisationDue({ invoiceDate: null, invoiceCurrency: 'USD', shipmentDate: '2026-10-05' })?.basisSource)
      .toBe('entered')
  })

  it('picks the rule by shipment date, not invoice date', () => {
    // Invoiced in the 9-month/no-rupee window, shipped after 1 Oct: rupee 12 months applies.
    expect(realisationDue({
      invoiceDate: '2026-09-20', invoiceCurrency: 'INR',
      shipmentDate: '2026-10-05', shipmentDateSource: 'shipping_bill',
    })).toMatchObject({ months: 12, rupeeTerms: true, dueDate: '2027-10-05' })
  })

  it('falls back to the invoice date when no shipment is linked, and labels it an estimate', () => {
    expect(realisationDue({ invoiceDate: '2026-10-10', invoiceCurrency: 'USD' }))
      .toMatchObject({ basisDate: '2026-10-10', basisSource: 'invoice', dueDate: '2027-07-10' })
  })

  it('returns null with no usable date', () => {
    expect(realisationDue({ invoiceDate: null, invoiceCurrency: 'USD' })).toBeNull()
    expect(realisationDue({ invoiceDate: 'not-a-date', invoiceCurrency: 'USD' })).toBeNull()
  })

  it('clamps to the last day of a shorter month', () => {
    expect(realisationDue({ invoiceDate: '2027-05-31', invoiceCurrency: 'USD' })?.dueDate).toBe('2028-02-29')
  })
})

describe('realisationDue — rupee terms', () => {
  it('gives 12 months to rupee-invoiced exports from 1 Oct 2026', () => {
    expect(realisationDue({ invoiceDate: '2026-10-15', invoiceCurrency: ' inr ' }))
      .toMatchObject({ months: 12, rupeeTerms: true, dueDate: '2027-10-15' })
  })

  it('gives 12 months when settled in rupees though invoiced otherwise', () => {
    expect(realisationDue({ invoiceDate: '2026-10-15', invoiceCurrency: 'USD', settlementCurrency: 'INR' })?.months)
      .toBe(12)
  })

  it('gives plain 9 months to a rupee export before 1 Oct 2026', () => {
    expect(realisationDue({ invoiceDate: '2026-07-01', invoiceCurrency: 'INR' }))
      .toMatchObject({ months: 9, rupeeTerms: false, dueDate: '2027-04-01' })
  })
})

describe('realisationDue — 14 Nov 2025 to 4 Jun 2026 (unsettled)', () => {
  const inWindow = { invoiceDate: null, invoiceCurrency: 'USD', shipmentDate: '2025-12-01', shipmentDateSource: 'shipping_bill' as const }

  it('shows both dates and asks for AD bank confirmation', () => {
    expect(realisationDue(inWindow)).toMatchObject({
      computedDue: '2027-03-01', alternateDue: '2026-09-01', needsAdConfirmation: true, dueSource: 'computed',
    })
  })

  it('a date confirmed by the AD bank overrides both and removes the label', () => {
    expect(realisationDue({ ...inWindow, adConfirmedDueDate: '2026-09-01' })).toMatchObject({
      dueDate: '2026-09-01', dueSource: 'ad_confirmed', needsAdConfirmation: false,
    })
  })

  it('an AD extension alone does not remove the label', () => {
    expect(realisationDue({ ...inWindow, adExtendedDueDate: '2027-06-30' })).toMatchObject({
      dueDate: '2027-06-30', dueSource: 'ad_extended', needsAdConfirmation: true,
    })
  })
})

describe('realisationDue — AD bank dates', () => {
  const base = { invoiceDate: '2026-10-15', invoiceCurrency: 'USD' }

  it('an AD extension replaces the computed date', () => {
    expect(realisationDue({ ...base, adExtendedDueDate: '2027-12-31' })).toMatchObject({
      computedDue: '2027-07-15', dueDate: '2027-12-31', dueSource: 'ad_extended', needsAdConfirmation: false,
    })
  })

  it('an AD-confirmed date wins over an extension', () => {
    expect(realisationDue({ ...base, adExtendedDueDate: '2027-12-31', adConfirmedDueDate: '2028-01-31' }))
      .toMatchObject({ dueDate: '2028-01-31', dueSource: 'ad_confirmed' })
  })
})

describe('realisationStatus', () => {
  const due = realisationDue({ invoiceDate: '2026-10-15', invoiceCurrency: 'USD' })! // due 2027-07-15

  it('is realised once proceeds are in, whatever the date', () => {
    expect(realisationStatus(due, true, '2030-01-01').status).toBe('realised')
  })

  it('is on track up to and including the due date', () => {
    expect(realisationStatus(due, false, '2027-07-10')).toMatchObject({ status: 'on_track', daysToDue: 5 })
    expect(realisationStatus(due, false, '2027-07-15')).toMatchObject({ status: 'on_track', daysToDue: 0 })
  })

  it('is overdue the day after the due date', () => {
    expect(realisationStatus(due, false, '2027-07-16')).toMatchObject({ status: 'overdue', daysToDue: -1 })
  })

  it('stays overdue (no advance/LC warning) up to one year past the due date', () => {
    expect(realisationStatus(due, false, '2028-07-15').status).toBe('overdue')
  })

  it('warns advance/LC only beyond one year past the due date (Reg 13)', () => {
    expect(realisationStatus(due, false, '2028-07-16'))
      .toMatchObject({ status: 'advance_or_lc_only', restrictedFrom: '2028-07-16' })
  })

  it('measures Reg 13 from the AD-extended date', () => {
    const extended = realisationDue({ invoiceDate: '2026-10-15', invoiceCurrency: 'USD', adExtendedDueDate: '2027-12-31' })!
    expect(realisationStatus(extended, false, '2028-07-16').status).toBe('overdue')
    expect(realisationStatus(extended, false, '2029-01-01').status).toBe('advance_or_lc_only')
  })

  it('never says overdue in the unsettled window without an AD-confirmed date', () => {
    const unsettled = realisationDue({ invoiceDate: null, invoiceCurrency: 'USD', shipmentDate: '2025-12-01' })!
    expect(realisationStatus(unsettled, false, '2026-10-09').status).toBe('confirm_with_ad')
    expect(realisationStatus(unsettled, false, '2029-01-01').status).toBe('confirm_with_ad')
  })

  it('applies the normal statuses once the AD bank has confirmed the date', () => {
    const confirmed = realisationDue({
      invoiceDate: null, invoiceCurrency: 'USD', shipmentDate: '2025-12-01', adConfirmedDueDate: '2026-09-01',
    })!
    expect(realisationStatus(confirmed, false, '2026-10-09').status).toBe('overdue')
  })

  it('is unknown without a due date', () => {
    expect(realisationStatus(null, false, '2026-10-09').status).toBe('unknown')
  })
})
