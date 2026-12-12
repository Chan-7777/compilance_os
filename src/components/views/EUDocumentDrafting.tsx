// ============================================================================
// EU document drafting: the GSP statement and the REX declaration, with the
// user's own EU shipments filling both forms. Owns the form state, the gate,
// the date guard and the generators; the sections only render.
// ============================================================================

import { useId, useState } from 'react'
import { ds } from '@theme/ds'
import type { BannerMessage } from '@/components/ds/Banner'
import { useDateGuard } from '@/components/ds/useDateGuard'
import {
  generateGSPStatement,
  generateREXDeclaration,
  type REXData,
} from '@/lib/eu-documents'
import { euGspStatusForIndia } from '@/lib/gsp'
import { savingCheckNote } from '@/lib/fta-savings'
import { localToday } from '@/lib/date'
import { isSupportedCurrency, hsDigits, documentGate, type EuDraftPrefill, type SupportedCurrency } from './EUCompliance.helpers'
import { EuGspShipments } from './EUGspParts'
import { EUGspSection, type GspValues } from './EUGspSection'
import { EURexSection } from './EURexSection'
import type { CompanyProfile, Shipment } from '@/types'

const DATE_KEYS = ['gsp', 'rex'] as const
type DateKey = (typeof DATE_KEYS)[number]

const FAILED: BannerMessage = { kind: 'error', text: 'Could not create the document. Try again.' }

export function EUDocumentDrafting({
  companyProfile,
  selectedProduct,
  shipments,
  prefill,
}: {
  companyProfile: CompanyProfile
  selectedProduct: string
  shipments: Shipment[]
  /** Standalone page: both forms start from the picked shipment and its chosen invoice. Absent: the form starts as it always did. */
  prefill?: EuDraftPrefill
}) {
  const uid = useId()
  const dateId = (k: DateKey) => `${uid}-date-${k}`
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: DATE_KEYS, idOf: dateId })

  const [gsp, setGsp] = useState<GspValues>({
    buyerName: prefill?.buyerName ?? '',
    buyerCountry: prefill?.buyerCountry ?? 'EU',
    exporterAddress: '',
    productDescription: prefill?.productDescription ?? selectedProduct,
    hsCode: prefill?.hsCode ?? '',
    invoiceNumber: prefill?.invoiceNumber ?? '',
    invoiceDate: prefill?.invoiceDate ?? '',
    shipmentValue: prefill?.shipmentValue ?? 0,
    currency: prefill?.currency ?? 'USD',
    // No rates are loaded for the GSP form, so the statement prints none.
    mfnRate: null,
    gspRate: null,
    originDeclaration:
      'The exporter of the products covered by this document declares that, except where otherwise clearly indicated, these products are of Indian preferential origin.',
    quantity: '',
    unit: 'pcs',
  })
  const [rex, setRex] = useState<REXData>({
    rexNumber: '',
    exporterName: companyProfile.name,
    exporterAddress: '',
    exporterIEC: companyProfile.iec ?? '',
    originCriteria: 'Wholly Obtained',
    invoiceNumber: prefill?.invoiceNumber ?? '',
    invoiceDate: prefill?.invoiceDate ?? '',
    productDescription: prefill?.productDescription ?? selectedProduct,
    hsCode: prefill?.hsCode ?? '',
    shipmentValue: prefill?.shipmentValue ?? 0,
    currency: prefill?.currency ?? 'USD',
  })
  const [gspLoading, setGspLoading] = useState(false)
  const [rexLoading, setRexLoading] = useState(false)
  const [gspMessage, setGspMessage] = useState<BannerMessage | null>(null)
  const [rexMessage, setRexMessage] = useState<BannerMessage | null>(null)
  const [gspAckFor, setGspAckFor] = useState<string | null>(null)
  const [rexAckFor, setRexAckFor] = useState<string | null>(null)

  // Read once per render and used for both statuses and the panel.
  const today = localToday()
  const gspStatus = euGspStatusForIndia(gsp.hsCode, today)
  const gspGate = documentGate(gspStatus, gsp.hsCode, gspAckFor)
  const rexStatus = euGspStatusForIndia(rex.hsCode, today)
  const rexGate = documentGate(rexStatus, rex.hsCode, rexAckFor)
  const euShipments = shipments.filter(s => s.country === 'EU')

  // No GSP rate is loaded, so no saving is computed (it was a fixed 7.5%).
  const savingText =
    gspStatus.status === 'suspended' || gspStatus.status === 'not-covered'
      ? 'No GSP saving: MFN duty applies to this HS code (see below).'
      : savingCheckNote('EU')

  // Copy one of the user's own EU shipments into both forms. A value is copied only
  // with a currency the shipment states and the forms offer; a field the shipment has
  // nothing for keeps what is already typed.
  const useShipment = (s: Shipment) => {
    const hasValue = (s.shipmentValue ?? 0) > 0 && isSupportedCurrency(s.valueCurrency)
    const value = hasValue ? { shipmentValue: s.shipmentValue as number, currency: s.valueCurrency as SupportedCurrency } : {}
    setGsp(p => ({
      ...p,
      hsCode: s.hsCode ?? p.hsCode,
      buyerName: s.buyerName ?? p.buyerName,
      productDescription: s.product || p.productDescription,
      ...value,
    }))
    setRex(p => ({
      ...p,
      hsCode: s.hsCode ?? p.hsCode,
      productDescription: s.product || p.productDescription,
      ...value,
    }))
  }

  const run = async (
    make: () => unknown,
    setLoading: (on: boolean) => void,
    setMessage: (m: BannerMessage | null) => void,
  ) => {
    setLoading(true)
    setMessage(null)
    try {
      await make()
    } catch (err) {
      console.error('EU document generation failed', err)
      setMessage(FAILED)
    } finally {
      setLoading(false)
    }
  }

  const generateGsp = () =>
    run(
      () => generateGSPStatement({ ...gsp, exporterName: companyProfile.name, exporterIEC: companyProfile.iec ?? '' }),
      setGspLoading,
      setGspMessage,
    )
  const generateRex = () =>
    run(() => generateREXDeclaration({ ...rex, exporterName: companyProfile.name }), setRexLoading, setRexMessage)

  return (
    <div>
      <EUGspSection
        values={gsp}
        onChange={patch => setGsp(p => ({ ...p, ...patch }))}
        status={gspStatus}
        gate={gspGate}
        acknowledged={gspAckFor !== null && gspAckFor === hsDigits(gsp.hsCode)}
        onAcknowledge={on => setGspAckFor(on ? hsDigits(gsp.hsCode) : null)}
        loading={gspLoading}
        onGenerate={() => guard(() => void generateGsp())}
        message={gspMessage}
        dateId={dateId('gsp')}
        dateError={dateError('gsp')}
        onDateValidity={dateValidity('gsp')}
        savingText={savingText}
        shipmentsPanel={<EuGspShipments shipments={euShipments} today={today} onUse={useShipment} />}
      />

      {/* The single-line EU commercial invoice was retired for the multi-line
          one in the Invoices view, which prints from an issued snapshot. */}
      <p
        style={{
          margin: `0 0 ${ds.spacing.lg}`,
          fontSize: ds.fontSize.body,
          lineHeight: ds.lineHeight.body,
          color: ds.colors.textMuted,
        }}
      >
        Commercial invoices and packing lists now live under <strong>Invoices</strong> in the sidebar: multiple
        lines, bank details and the buyer&apos;s EORI / VAT number.
      </p>

      <EURexSection
        values={rex}
        onChange={patch => setRex(p => ({ ...p, ...patch }))}
        status={rexStatus}
        gate={rexGate}
        acknowledged={rexAckFor !== null && rexAckFor === hsDigits(rex.hsCode)}
        onAcknowledge={on => setRexAckFor(on ? hsDigits(rex.hsCode) : null)}
        loading={rexLoading}
        onGenerate={() => guard(() => void generateRex())}
        message={rexMessage}
        dateId={dateId('rex')}
        dateError={dateError('rex')}
        onDateValidity={dateValidity('rex')}
      />
    </div>
  )
}
