// ICEGATE CACHE01 shipping-bill draft, built only from facts the app holds.
//
// Pure and dependency-free (no Deno globals, no URL imports) so the edge function and
// vitest share one copy. Every field is filled from the shipment, its issued commercial
// invoice or the exporter's profile. A fact the app does not hold is null in the payload
// and its plain-language label is listed in `missing`: nothing is guessed, defaulted or
// estimated. A draft with any gap, or without a real DSC signature, is a sample and must
// never be submitted.

export interface IcegateInvoiceLine {
  lineNo: number
  description: string
  hsCode: string
  amount: number | null
  netWeightKg: number | null
  grossWeightKg: number | null
  packageCount: number | null
  /** Not carried by the facts loader today; supplied when a source exists. */
  quantity?: number | null
  unitPrice?: number | null
  uom?: string | null
}

export interface IcegateInvoice {
  invoiceNumber: string | null
  /** Not carried by the facts loader today; supplied when a source exists. */
  invoiceDate?: string | null
  currency: string | null
  /** INR per one unit of `currency`, exactly as stored (numeric(12,6)). */
  fxRateInr: number | null
  fxRateDate: string | null
  buyerName: string | null
  portOfLoading: string | null
  portOfDischarge: string | null
  destinationCountry: string | null
  paymentTerms: string | null
  incoterm: string | null
  freightAmount: number | null
  insuranceAmount: number | null
  lines: IcegateInvoiceLine[]
}

/** Facts the app holds no source for today; filled when a source exists, else missing. */
export interface IcegateDeclared {
  exporterAddress: string | null
  exporterCity: string | null
  exporterState: string | null
  exporterPin: string | null
  exporterStateCode: string | null
  exporterType: string | null
  exporterClass: string | null
  schemeCode: string | null
  natureOfCargo: string | null
  igstPaymentStatus: string | null
  countryOfManufacture: string | null
  containerNumber: string | null
  containerSize: string | null
  billOfLadingNumber: string | null
  buyerAddress: string | null
}

export interface IcegateFacts {
  iec: string | null
  exporterName: string | null
  chaLicence: string | null
  gstin?: string | null
  shipment: {
    id: string
    name: string | null
    product: string | null
    country: string | null
    hsCode: string | null
    value: number | null
    valueCurrency: string | null
    buyerName: string | null
    date: string | null
  }
  invoice: IcegateInvoice | null
  declared?: Partial<IcegateDeclared>
}

export interface IcegateBuildOptions {
  /** Injected so the same facts always give the same payload. */
  jobNumber: number
  now: Date
  /** A real DSC signature, or null. The app has none today. */
  signature: string | null
  indicator?: 'P' | 'T'
}

export interface IcegateBuildResult {
  payload: Record<string, unknown>
  missing: string[]
  sample: boolean
}

// ── small helpers ────────────────────────────────────────────────────────────

const clean = (v: string | null | undefined): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null

/** YYYYMMDD from a Date, in UTC. */
function icegateDate(d: Date): string {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
}

/** YYYYMMDD from a stored YYYY-MM-DD date, or null. */
function storedDate(v: string | null | undefined): string | null {
  const m = typeof v === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim()) : null
  return m ? `${m[1]}${m[2]}${m[3]}` : null
}

function currencyName(code: string | null): string | null {
  if (!code) return null
  try {
    return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? null
  } catch {
    return null
  }
}

/** Sum of a per-line value, or null when there are no lines or any line lacks it. */
function sumAll(lines: IcegateInvoiceLine[], pick: (l: IcegateInvoiceLine) => number | null): number | null {
  if (lines.length === 0) return null
  let total = 0
  for (const l of lines) {
    const v = pick(l)
    if (v === null || v === undefined) return null
    total += v
  }
  return Math.round(total * 1000) / 1000
}

/** 'LC' only when the stored terms say letter of credit; otherwise null. */
function natureOfPayment(terms: string | null): string | null {
  if (!terms) return null
  return /\bL\s*\/?\s*C\b|letter of credit/i.test(terms) ? 'LC' : null
}

/** '30D' from "30 days" / "net 30d"; '0D' for "at sight"; otherwise null. */
function periodOfPayment(terms: string | null): string | null {
  if (!terms) return null
  const days = /(\d{1,3})\s*(?:days?|d)\b/i.exec(terms)
  if (days) return `${Number(days[1])}D`
  return /\bsight\b/i.test(terms) ? '0D' : null
}

// ── builder ──────────────────────────────────────────────────────────────────

export function buildIcegatePayload(facts: IcegateFacts, options: IcegateBuildOptions): IcegateBuildResult {
  const missing: string[] = []
  const need = <T>(value: T | null | undefined, label: string): T | null => {
    if (value === null || value === undefined || value === '') {
      if (!missing.includes(label)) missing.push(label)
      return null
    }
    return value
  }

  const inv = facts.invoice
  const decl = facts.declared ?? {}
  const lines = inv?.lines ?? []
  const today = icegateDate(options.now)
  const currency = clean(inv?.currency)?.toUpperCase() ?? null

  const iec = need(clean(facts.iec), 'IEC')
  const exporterName = need(clean(facts.exporterName), 'Exporter name')
  const gstin = need(clean(facts.gstin), 'GSTIN')
  const chaLicence = need(clean(facts.chaLicence), 'CHA licence')

  const addressParts = [decl.exporterAddress, decl.exporterCity, decl.exporterState, decl.exporterPin].map(v => clean(v))
  const addressComplete = addressParts.every(v => v !== null)
  if (!addressComplete) need(null, 'Exporter address')

  const invoiceNumber = need(clean(inv?.invoiceNumber), 'Invoice number')
  const invoiceDate = need(storedDate(inv?.invoiceDate), 'Invoice date')
  const invoiceCurrency = need(currency, 'Invoice currency')
  const rate = need(inv?.fxRateInr ?? null, 'Exchange rate')
  const rateDate = need(storedDate(inv?.fxRateDate), 'Exchange rate date')

  const buyerName = need(clean(inv?.buyerName) ?? clean(facts.shipment.buyerName), 'Buyer name')
  const buyerAddress = need(clean(decl.buyerAddress), 'Buyer address')

  const portOfLoading = need(clean(inv?.portOfLoading), 'Port of loading')
  const portOfDischarge = need(clean(inv?.portOfDischarge), 'Port of discharge')
  const destinationCountry = need(clean(inv?.destinationCountry)?.toUpperCase() ?? null, 'Destination country')

  const terms = clean(inv?.paymentTerms)
  const payNature = need(natureOfPayment(terms), 'Nature of payment')
  const payPeriod = need(periodOfPayment(terms), 'Period of payment')
  const contract = need(clean(inv?.incoterm)?.toUpperCase() ?? null, 'Incoterm')
  const freight = need(inv?.freightAmount ?? null, 'Freight amount')
  const insurance = need(inv?.insuranceAmount ?? null, 'Insurance amount')

  const netWeight = need(sumAll(lines, l => l.netWeightKg), 'Net weight')
  const grossWeight = need(sumAll(lines, l => l.grossWeightKg), 'Gross weight')
  const packages = need(sumAll(lines, l => l.packageCount), 'Number of packages')

  const exporterType = need(clean(decl.exporterType), 'Exporter type')
  const exporterClass = need(clean(decl.exporterClass), 'Exporter class')
  const stateCode = need(clean(decl.exporterStateCode), 'Exporter state code')
  const natureOfCargo = need(clean(decl.natureOfCargo), 'Nature of cargo')
  const schemeCode = need(clean(decl.schemeCode), 'Scheme code')
  const igstStatus = need(clean(decl.igstPaymentStatus), 'IGST payment status')
  const manufactureCountry = need(clean(decl.countryOfManufacture), 'Country of manufacture')

  const containerNumber = need(clean(decl.containerNumber), 'Container number')
  const containerSize = need(clean(decl.containerSize), 'Container size')
  const blNumber = need(clean(decl.billOfLadingNumber), 'Bill of lading number')

  if (lines.length === 0) need(null, 'Invoice items')
  let itemDetailMissing = false
  const itemModel = lines.map(l => {
    const hs = (l.hsCode ?? '').replace(/\D/g, '').slice(0, 8)
    if (!hs) need(null, 'HS code')
    if (l.quantity == null || l.unitPrice == null || !clean(l.uom)) itemDetailMissing = true
    if (l.amount == null) need(null, 'Item value')
    return {
      itemSrNumberInInvoice: l.lineNo,
      schemeCode,
      ritcCode: hs || null,
      descOfGoods1: clean(l.description)?.slice(0, 40) ?? null,
      descOfGoods2: null,
      unitOfMeasurement: clean(l.uom),
      quantity: l.quantity ?? null,
      unitPrice: l.unitPrice ?? null,
      noOfUnit: l.quantity ?? null,
      presentMarketValue: l.amount ?? null,
      taxableValue: l.amount ?? null,
      igstAmount: null,
      igstPaymentStatus: igstStatus,
      totalPackage: l.packageCount ?? null,
      itemManufacturerCountry: manufactureCountry,
      transitCountry: null,
    }
  })
  if (itemDetailMissing) need(null, 'Item quantity and unit price')

  // The signature is always required for a filing; the app has none today.
  const signature = need(clean(options.signature), 'DSC signature')

  const payload: Record<string, unknown> = {
    headerField: {
      senderID: iec,
      receiverID: 'ICEGATE',
      indicator: options.indicator ?? 'T',
      messageID: 'CACHE01',
      sequenceOrControlNumber: options.jobNumber,
      jobNumber: options.jobNumber,
      jobDate: today,
      messageType: 'F',
    },
    master: {
      importerExporterCode: iec,
      branchSrNoOfExporter: 1,
      impExpName: exporterName,
      impExpAddress1: clean(decl.exporterAddress),
      impExpCity: clean(decl.exporterCity),
      impExpState: clean(decl.exporterState),
      impExpPin: clean(decl.exporterPin),
      typeOfExporter: exporterType,
      exporterClass,
      stateOfOriginExporter: stateCode,
      gstnType: gstin ? 'REG' : null,
      gstnId: gstin,

      portOfLoading,
      portOfFinalDestination: portOfDischarge,
      countryOfFinalDestination: destinationCountry,
      portOfDischarge,
      countryOfDischarge: destinationCountry,

      grossWeight,
      netWeight,
      unitOfMeasurement: 'KG',
      totalNumberOfPackages: packages,
      numberOfContainers: containerNumber ? 1 : null,
      natureOfCargo,
      chaLicenseNumber: chaLicence,

      exchangeModel: [{
        invoiceCurrencyCode: invoiceCurrency,
        currencyName: currencyName(invoiceCurrency),
        unitInRs: rate === null ? null : 1,
        rate,
        effectiveDate: rateDate,
        whetherStandardCurrency: null,
      }],

      invoiceModel: [{
        invoiceSrNo: 1,
        actualInvoiceNo: invoiceNumber,
        invoiceDate,
        invoiceCurrency,
        natureOfContract: contract,
        buyerName,
        buyerAddress1: buyerAddress,
        freightCurrency: freight === null ? null : invoiceCurrency,
        freightAmount: freight,
        insuranceCurrency: insurance === null ? null : invoiceCurrency,
        insuranceAmount: insurance,
        natureOfPayment: payNature,
        periodOfPayment: payPeriod,
      }],

      itemModel,

      containerModel: [{
        containerNumber,
        containerSize,
        movementDocumentType: blNumber ? 'BL' : null,
        movementDocumentNumber: blNumber,
        eqmntType: null,
        eqmntQty: containerNumber ? 1 : null,
        eqmntQtyCode: null,
      }],

      supportingDocs: [],
    },

    digSign: {
      startSignature: signature,
      startCertificate: null,
      signerVersion: '1.0',
    },
  }

  return { payload, missing, sample: missing.length > 0 || signature === null }
}

// ── untrusted client input -> IcegateFacts ───────────────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const asText = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

const asNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  if (typeof v !== 'number' && typeof v !== 'string') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Shape the request body (shipment + invoice facts, both client-supplied) and the
 * server-read profile into IcegateFacts. Wrong-typed values become null; the exporter's
 * IEC, name and GSTIN come from the profile, never from the body.
 */
export function coerceIcegateFacts(
  shipmentRaw: unknown,
  invoiceRaw: unknown,
  profile: { iec: string | null; exporterName: string | null; chaLicence: string | null; gstin: string | null },
): IcegateFacts {
  const s = isObject(shipmentRaw) ? shipmentRaw : {}

  let invoice: IcegateInvoice | null = null
  if (isObject(invoiceRaw)) {
    const rawLines = Array.isArray(invoiceRaw.lines) ? invoiceRaw.lines : []
    const lines = rawLines
      .filter(isObject)
      .map((l): IcegateInvoiceLine => ({
        lineNo: asNum(l.lineNo) ?? 0,
        description: asText(l.description) ?? '',
        hsCode: asText(l.hsCode) ?? '',
        amount: asNum(l.amount),
        netWeightKg: asNum(l.netWeightKg),
        grossWeightKg: asNum(l.grossWeightKg),
        packageCount: asNum(l.packageCount),
        quantity: asNum(l.quantity),
        unitPrice: asNum(l.unitPrice),
        uom: asText(l.uom),
      }))
      .sort((a, b) => a.lineNo - b.lineNo)

    invoice = {
      invoiceNumber: asText(invoiceRaw.invoiceNumber),
      invoiceDate: asText(invoiceRaw.invoiceDate),
      currency: asText(invoiceRaw.currency),
      fxRateInr: asNum(invoiceRaw.fxRateInr),
      fxRateDate: asText(invoiceRaw.fxRateDate),
      buyerName: asText(invoiceRaw.buyerName),
      portOfLoading: asText(invoiceRaw.portOfLoading),
      portOfDischarge: asText(invoiceRaw.portOfDischarge),
      destinationCountry: asText(invoiceRaw.destinationCountry),
      paymentTerms: asText(invoiceRaw.paymentTerms),
      incoterm: asText(invoiceRaw.incoterm),
      freightAmount: asNum(invoiceRaw.freightAmount),
      insuranceAmount: asNum(invoiceRaw.insuranceAmount),
      lines,
    }
  }

  return {
    iec: profile.iec,
    exporterName: profile.exporterName,
    chaLicence: profile.chaLicence,
    gstin: profile.gstin,
    shipment: {
      id: asText(s.id) ?? '',
      name: asText(s.name),
      product: asText(s.product),
      country: asText(s.country),
      hsCode: asText(s.hsCode),
      value: asNum(s.shipmentValue),
      valueCurrency: asText(s.valueCurrency),
      buyerName: asText(s.buyerName) ?? asText(s.buyer),
      date: asText(s.date),
    },
    invoice,
    declared: {
      containerNumber: asText(s.containerNumber),
      billOfLadingNumber: asText(s.blNumber),
    },
  }
}
