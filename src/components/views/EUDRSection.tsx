// ============================================================================
// EU Deforestation Regulation (EUDR) check and due diligence statement, on the
// design system. Owns its own state. The declaration date is the local day read
// once at mount (CLAUDE.md rule 7), never the UTC day.
// ============================================================================

import { useId, useState } from 'react'
import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { TextField } from '@/components/ds/Field'
import { generateEUDRDueDiligenceStatement, type EUDRData } from '@/lib/eu-documents'
import { localToday } from '@/lib/date'
import { isEUDRInScope } from './EUCompliance.helpers'
import { EUSection } from './EUSection'

const FAILED: BannerMessage = { kind: 'error', text: 'Could not create the document. Try again.' }

const REQUIRED_DOCUMENTS = [
  'Geo-coordinates of production area',
  'Supply chain traceability records',
  'Non-deforestation declaration',
  'Third-party verification (recommended)',
]

export function EUDRSection({ selectedProduct }: { selectedProduct: string }) {
  const uid = useId()
  const id = (k: string) => `${uid}-${k}`
  const wide = !useMobile(1024)
  const inScope = isEUDRInScope(selectedProduct)
  const [eudr, setEudr] = useState<EUDRData>({
    operatorName: '',
    operatorAddress: '',
    productDescription: selectedProduct,
    hsCode: '',
    commodityType: selectedProduct,
    countryOfProduction: 'India',
    geoCoordinates: '',
    invoiceNumber: '',
    quantity: '',
    declarationDate: localToday(),
    traceabilitySystem: '',
  })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<BannerMessage | null>(null)
  const set = (patch: Partial<EUDRData>) => setEudr(p => ({ ...p, ...patch }))

  const generate = async () => {
    setLoading(true)
    setMessage(null)
    try {
      await generateEUDRDueDiligenceStatement(eudr)
    } catch (err) {
      console.error('EUDR statement failed', err)
      setMessage(FAILED)
    } finally {
      setLoading(false)
    }
  }

  return (
    <EUSection
      title="EU Deforestation Regulation (EUDR) check"
      badge={<Badge variant={inScope ? 'warning' : 'neutral'}>{inScope ? 'In scope' : 'Not in scope'}</Badge>}
    >
      {inScope ? (
        <>
          <Banner
            kind="warn"
            text="Your product category falls under EUDR scope. EU buyers will require a Due Diligence Statement before accepting shipment from Jan 2025."
          />
          <ScreenHeading level={3} style={{ margin: `${ds.spacing.md} 0 ${ds.spacing.xs}`, fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
            Required documents
          </ScreenHeading>
          <ul style={{ margin: `0 0 ${ds.spacing.md}`, paddingLeft: ds.spacing.lg, fontSize: ds.fontSize.body, lineHeight: ds.lineHeight.body, color: ds.colors.text }}>
            {REQUIRED_DOCUMENTS.map(d => <li key={d}>{d}</li>)}
          </ul>
          <div style={{ display: 'grid', gridTemplateColumns: wide ? '1fr 1fr' : '1fr', gap: ds.spacing.md }}>
            <TextField id={id('product')} label="Product description" value={eudr.productDescription}
              onChange={e => set({ productDescription: e.target.value })} />
            <TextField id={id('exporter')} label="Exporter name" value={eudr.operatorName} placeholder="Your company name"
              onChange={e => set({ operatorName: e.target.value })} />
            <TextField id={id('country')} label="Country of production" value={eudr.countryOfProduction}
              onChange={e => set({ countryOfProduction: e.target.value })} />
            <TextField id={id('geo')} label="Geo-coordinates (optional)" value={eudr.geoCoordinates ?? ''}
              placeholder="e.g. 12.9716° N, 77.5946° E" onChange={e => set({ geoCoordinates: e.target.value })} />
            <TextField id={id('trace')} label="Traceability system" value={eudr.traceabilitySystem}
              placeholder="e.g. FSC Chain of Custody, Internal traceability records"
              onChange={e => set({ traceabilitySystem: e.target.value })} />
            <TextField id={id('qty')} label="Quantity" value={eudr.quantity} placeholder="e.g. 5000 kg"
              onChange={e => set({ quantity: e.target.value })} />
          </div>
          <div style={{ marginTop: ds.spacing.md }}>
            <Button variant="primary" onClick={generate} loading={loading}>
              {loading ? 'Generating…' : 'Generate EUDR statement'}
            </Button>
          </div>
          {message ? <div style={{ marginTop: ds.spacing.sm }}><Banner kind={message.kind} text={message.text} /></div> : null}
        </>
      ) : (
        <p style={{ margin: 0, fontSize: ds.fontSize.body, lineHeight: ds.lineHeight.body, color: ds.colors.text }}>
          Your current product is not in EUDR scope. No deforestation declaration required.
        </p>
      )}
    </EUSection>
  )
}
