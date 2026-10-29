// RED-phase stub: the real builder replaces this in the GREEN commit.
export interface IcegateInvoiceLine {
  lineNo: number
  description: string
  hsCode: string
  amount: number | null
  netWeightKg: number | null
  grossWeightKg: number | null
  packageCount: number | null
  quantity?: number | null
  unitPrice?: number | null
  uom?: string | null
}

export interface IcegateInvoice {
  invoiceNumber: string | null
  invoiceDate?: string | null
  currency: string | null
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
  jobNumber: number
  now: Date
  signature: string | null
  indicator?: 'P' | 'T'
}

export function buildIcegatePayload(
  _facts: IcegateFacts,
  _options: IcegateBuildOptions,
): { payload: Record<string, unknown>; missing: string[]; sample: boolean } {
  return { payload: { headerField: {}, master: { exchangeModel: [{}], invoiceModel: [{}] } }, missing: [], sample: false }
}

export function coerceIcegateFacts(
  _shipment: unknown,
  _invoice: unknown,
  _profile: { iec: string | null; exporterName: string | null; chaLicence: string | null; gstin: string | null },
): IcegateFacts {
  return { iec: null, exporterName: null, chaLicence: null, shipment: { id: '', name: null, product: null, country: null, hsCode: null, value: null, valueCurrency: null, buyerName: null, date: null }, invoice: { invoiceNumber: null, currency: null, fxRateInr: null, fxRateDate: null, buyerName: null, portOfLoading: null, portOfDischarge: null, destinationCountry: null, paymentTerms: null, incoterm: null, freightAmount: null, insuranceAmount: null, lines: [] } }
}
