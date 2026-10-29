// Stub for the RED commit (01-10 task 2): the real loader lands in the next commit.
import type { Shipment } from '@/types'

export interface ShipmentFacts {
  invoiceNumber: string | null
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
  lines: Array<{
    lineNo: number
    description: string
    hsCode: string
    amount: number | null
    netWeightKg: number | null
    grossWeightKg: number | null
    packageCount: number | null
    packageKind: string | null
  }>
}

export async function loadShipmentFacts(_shipmentId: string): Promise<ShipmentFacts | null> {
  return null
}

export function productDescriptionFor(_shipment: Pick<Shipment, 'hsCode'>, _facts: ShipmentFacts | null): string | null {
  return null
}
