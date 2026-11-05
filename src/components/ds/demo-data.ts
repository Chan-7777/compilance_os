// Built-in Meridian dummy data for the design-system preview (D-13). Fictional
// exporter; no real company data, no imports, no network.

const MONTH_DATES_2026: readonly string[] = Object.freeze(
  Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}-15`),
)

export const MERIDIAN = Object.freeze({
  company: 'Meridian Tubes & Alloys Pvt Ltd',
  money: Object.freeze([
    Object.freeze({ amount: 500000, currency: 'INR' }),
    Object.freeze({ amount: 48500, currency: 'USD' }),
    Object.freeze({ amount: 125000, currency: 'EUR' }),
    Object.freeze({ amount: 95000, currency: 'INR' }),
    Object.freeze({ amount: 103400, currency: 'INR' }),
    Object.freeze({ amount: 24000000, currency: 'INR' }),
    Object.freeze({ amount: 10340000, currency: 'INR' }),
  ]),
  dates: MONTH_DATES_2026,
  longInvoiceId: 'EXP/2026-27/MTA/000123456789',
  // BRC / FIRC pilot rows (?demo=brc). The page is evaluated at the fixed date
  // below, so each row stays in the realisation state its comment names. The
  // fields match the brc_firc_records and shipments columns the live tracker
  // reads; all names, numbers and codes are fictional.
  brc: Object.freeze({
    asOf: '2026-10-30',
    records: Object.freeze([
      // On track, far out: shipped 8 Oct 2026, 9 months, due 8 Jul 2027, EUR. A bank and AD code.
      {
        id: 'brc-01', shipment_id: 'shp-03', document_type: 'brc', document_no: null,
        invoice_no: 'MTA/26-27/0041', invoice_date: '2026-10-08', invoice_amount: 27650, invoice_currency: 'EUR',
        realized_amount: null, realized_currency: 'INR', realization_date: null,
        bank_name: 'HDFC Bank', ad_code: '0510001', status: 'pending', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-10-09T09:30:00Z',
      },
      // On track, far out; a FIRC, part realised, with a 28-character invoice no.
      {
        id: 'brc-02', shipment_id: 'shp-02', document_type: 'firc', document_no: 'FIRC/2026/08871',
        invoice_no: 'EXP/2026-27/MTA/000123456789', invoice_date: '2026-08-18', invoice_amount: 12000, invoice_currency: 'USD',
        realized_amount: 340000, realized_currency: 'INR', realization_date: '2026-09-25',
        bank_name: 'ICICI Bank', ad_code: '0230045', status: 'partial', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-08-19T10:00:00Z',
      },
      // Realised: an INR invoice of 1,03,40,000 received in full.
      {
        id: 'brc-03', shipment_id: null, document_type: 'brc', document_no: 'BRC/MTA/0612',
        invoice_no: 'MTA/26-27/0012', invoice_date: '2026-06-12', invoice_amount: 10340000, invoice_currency: 'INR',
        realized_amount: 10340000, realized_currency: 'INR', realization_date: '2026-09-20',
        bank_name: 'State Bank of India', ad_code: '6390001', status: 'realized', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-06-13T08:15:00Z',
      },
      // On track, 5 days left: the AD bank confirmed 4 Nov 2026. No bank and no AD code recorded.
      {
        id: 'brc-04', shipment_id: null, document_type: 'brc', document_no: null,
        invoice_no: 'MTA/25-26/0388', invoice_date: '2026-05-20', invoice_amount: 8400, invoice_currency: 'USD',
        realized_amount: null, realized_currency: 'INR', realization_date: null,
        bank_name: null, ad_code: null, status: 'pending', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: '2026-11-04', created_at: '2026-05-21T11:45:00Z',
      },
      // Confirm with the AD bank: shipped 10 Feb 2026, inside the unsettled 14 Nov 2025 to 4 Jun 2026 window.
      {
        id: 'brc-05', shipment_id: 'shp-01', document_type: 'brc', document_no: null,
        invoice_no: 'MTA/25-26/0301', invoice_date: '2026-02-10', invoice_amount: 15500, invoice_currency: 'USD',
        realized_amount: null, realized_currency: 'INR', realization_date: null,
        bank_name: 'Axis Bank', ad_code: '0120098', status: 'pending', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2026-02-11T07:20:00Z',
      },
      // Overdue, 107 days: shipped 15 Oct 2025, 9 months.
      {
        id: 'brc-06', shipment_id: 'shp-04', document_type: 'brc', document_no: null,
        invoice_no: 'MTA/25-26/0204', invoice_date: '2025-10-15', invoice_amount: 22000, invoice_currency: 'USD',
        realized_amount: null, realized_currency: 'INR', realization_date: null,
        bank_name: 'Kotak Mahindra Bank', ad_code: '0450012', status: 'pending', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2025-10-16T12:05:00Z',
      },
      // More than a year past due: further exports only against advance or letter of credit.
      {
        id: 'brc-07', shipment_id: null, document_type: 'brc', document_no: null,
        invoice_no: 'MTA/24-25/0117', invoice_date: '2025-01-24', invoice_amount: 9800, invoice_currency: 'USD',
        realized_amount: null, realized_currency: 'INR', realization_date: null,
        bank_name: 'Bank of Baroda', ad_code: '0580033', status: 'pending', notes: null,
        ad_extended_due_date: null, ad_confirmed_due_date: null, created_at: '2025-01-25T09:00:00Z',
      },
    ]),
    shipments: Object.freeze([
      { id: 'shp-01', name: 'Hamburg tube consignment', date: '2026-02-10', shipping_bill_no: null, shipment_value: 15500, value_currency: 'USD', date_source: 'entered' },
      { id: 'shp-02', name: 'Rotterdam stainless coils', date: '2026-08-18', shipping_bill_no: '7203451', shipment_value: 12000, value_currency: 'USD', date_source: 'shipping_bill' },
      { id: 'shp-03', name: 'Antwerp alloy bars', date: '2026-10-08', shipping_bill_no: '7311290', shipment_value: 27650, value_currency: 'EUR', date_source: 'shipping_bill' },
      { id: 'shp-04', name: 'Houston pipe order', date: '2025-10-15', shipping_bill_no: '6921077', shipment_value: 22000, value_currency: 'USD', date_source: 'shipping_bill' },
      { id: 'shp-05', name: 'Felixstowe fittings', date: '2026-10-22', shipping_bill_no: null, shipment_value: 18000, value_currency: 'GBP', date_source: 'entered' },
    ]),
  }),
})
