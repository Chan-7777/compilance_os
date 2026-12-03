import { useState, useEffect, useId } from 'react'
import { Smartphone } from 'lucide-react'
import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DataTable, type CardSpec, type DataColumn } from '@/components/ds/DataTable'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField, TextField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { Num, DateText } from '@/components/ds/Num'
import { StateLoading } from '@/components/ds/Skeleton'
import { StatStrip } from '@/components/ds/StatStrip'
import { useMobile } from '@/hooks/useMobile'
import { plural } from '@/lib/plural'
import { weightCell, type ScopedShipment, type ShipmentWeight } from './CBAMReadiness.helpers'
import { sendWhatsAppOutreach, estimateEmissions } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { getCBAMSector, type CBAMSector } from '@/data/cbam-hs-codes'
import { generateCBAMDeclaration, quarterOf, CBAM_DEFAULT_INTENSITY, type CBAMConsignment } from '@/lib/cbam-report'
import { loadShipmentFacts, hsLineWeights, invoiceHsCodes } from '@/lib/shipment-facts'
import type { CompanyProfile } from '@/types'

interface ScopeRow {
  hs: string
  ships: ScopedShipment[]
}

const headingStyle: React.CSSProperties = {
  margin: 0,
  fontSize: ds.fontSize.heading,
  fontWeight: ds.fontWeight.strong,
  lineHeight: ds.lineHeight.tight,
  color: ds.colors.text,
  overflowWrap: 'anywhere',
}
const mutedText: React.CSSProperties = { color: ds.colors.textMuted }

export function CBAMReadiness({ product, companyProfile, companyId, children }: { product: string; companyProfile?: CompanyProfile; companyId?: string | null; children?: React.ReactNode }) {
  const uid = useId()
  const phone = useMobile(641)
  const [vendorName, setVendorName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [requestMessage, setRequestMessage] = useState<BannerMessage | null>(null)
  const [declMessage, setDeclMessage] = useState<BannerMessage | null>(null)
  const [weights, setWeights] = useState<Record<string, ShipmentWeight>>({})

  // ── Bulk scope classifier ──
  const [rows, setRows] = useState<ScopedShipment[]>([])
  const [loading, setLoading] = useState(true)
  const [quarter, setQuarter] = useState<string>('')
  const [generating, setGenerating] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // The company comes from App's profile. A failed load shows an error, never
  // "No shipments with HS codes yet": that would tell an exporter with EU
  // consignments that nothing needs a declaration.
  useEffect(() => {
    if (!companyId) return
    async function load(cid: string) {
      try {
        const { data, error } = await supabase
          .from('shipments')
          .select('id, name, hs_code, country, date, shipping_bill_no, shipment_value, value_currency, product')
          .eq('company_id', cid)
          .not('hs_code', 'is', null)
          .order('date', { ascending: false })
          .limit(500)
        if (error || !data) throw error ?? new Error('no data')
        const scoped: ScopedShipment[] = (data as unknown as Array<Omit<ScopedShipment, 'sector'>>).map(s => ({ ...s, sector: getCBAMSector(s.hs_code) }))
        setRows(scoped)
        const quarters = [...new Set(scoped.filter(s => s.sector && s.country === 'EU').map(s => quarterOf(s.date)))]
        if (quarters.length) setQuarter(quarters[0])
      } catch (err) {
        console.error('Could not load shipments for CBAM', err)
        setLoadFailed(true)
      } finally {
        setLoading(false)
      }
    }
    load(companyId)
  }, [companyId, reloadKey])

  function retryLoad() {
    setLoadFailed(false)
    setLoading(true)
    setReloadKey(k => k + 1)
  }

  // Net weights from each in-scope EU shipment's issued invoice.
  useEffect(() => {
    const targets = rows.filter(r => r.country === 'EU' && r.sector)
    if (targets.length === 0) return
    let cancelled = false
    Promise.all(targets.map(async (r): Promise<[string, ShipmentWeight]> => {
      try {
        const facts = await loadShipmentFacts(r.id)
        const lineCodes = invoiceHsCodes(facts)
        const codes = lineCodes.length > 0 ? lineCodes : [r.hs_code]
        const cbamParts = hsLineWeights(facts, codes).filter(p => getCBAMSector(p.hsCode) !== null)
        const parts = cbamParts.flatMap(p => (p.kg === null ? [] : [{ hsCode: p.hsCode, kg: p.kg }]))
        // An invoice that was read but has no line for any CBAM code is not "weight missing".
        if (facts && cbamParts.every(p => p.lines.length === 0)) return [r.id, { state: 'no-line' }]
        const complete = cbamParts.length > 0 && parts.length === cbamParts.length
        return [r.id, complete ? { state: 'ok', parts } : { state: 'missing' }]
      } catch (err) {
        console.error('Could not read the shipment invoice for its weight', err)
        return [r.id, { state: 'unreadable' }]
      }
    })).then(entries => { if (!cancelled) setWeights(Object.fromEntries(entries)) })
    return () => { cancelled = true }
  }, [rows])

  const euRows = rows.filter(r => r.country === 'EU')
  const inScope = euRows.filter(r => r.sector)
  const outOfScope = euRows.filter(r => !r.sector)
  const nonEUScopedHS = rows.filter(r => r.country !== 'EU' && r.sector)
  const quarters = [...new Set(inScope.map(s => quarterOf(s.date)))]
  const inQuarter = inScope.filter(s => quarterOf(s.date) === quarter)
  const distinctHS = [...new Set(rows.map(r => r.hs_code))]
  const scopedHS = [...new Set(inScope.map(r => r.hs_code))]
  const withoutWeight = inQuarter.filter(s => weights[s.id]?.state !== 'ok')

  async function handleDeclaration() {
    if (inQuarter.length === 0 || withoutWeight.length > 0) return
    setGenerating(true)
    setDeclMessage(null)
    try {
      let unavailable = 0
      // One declaration row per CBAM line of each shipment's invoice.
      const bookings = inQuarter.flatMap(s =>
        (weights[s.id] as { state: 'ok'; parts: Array<{ hsCode: string; kg: number }> }).parts.map(part => ({ s, part })),
      )
      const consignments: CBAMConsignment[] = await Promise.all(bookings.map(async ({ s, part }) => {
        const weightKg = part.kg
        const weightTonnes = weightKg / 1000
        const sector = getCBAMSector(part.hsCode) as CBAMSector
        let co2eTonnes = weightTonnes * CBAM_DEFAULT_INTENSITY[sector]
        let emissionsSource: CBAMConsignment['emissionsSource'] = 'default'
        try {
          const est = await estimateEmissions(weightKg, part.hsCode, 'IN', s.product ?? 'steel', 'EU')
          if (est?.co2e_tonnes > 0) { co2eTonnes = est.co2e_tonnes; emissionsSource = 'climatiq' }
          else unavailable += 1
        } catch (err) {
          console.error('Emissions estimate failed', err)
          unavailable += 1
        }
        return {
          shippingBillNo: s.shipping_bill_no, date: s.date, hsCode: part.hsCode, description: s.name,
          sector, weightTonnes, weightSource: 'declared', co2eTonnes, emissionsSource,
          intensity: weightTonnes > 0 ? co2eTonnes / weightTonnes : 0,
        }
      }))
      generateCBAMDeclaration(consignments, quarter, {
        name: companyProfile?.name ?? 'Exporter', iec: companyProfile?.iec, gstin: companyProfile?.gstin,
        address: companyProfile?.address, city: companyProfile?.city, state: companyProfile?.state,
      })
      if (unavailable > 0) {
        setDeclMessage({
          kind: 'error',
          text: `The emissions estimate was unavailable for ${unavailable} of ${plural(consignments.length, 'consignment')}. The declaration uses default emission values for ${unavailable === 1 ? 'it' : 'them'}, marked d.`,
        })
      }
    } finally {
      setGenerating(false)
    }
  }

  const handleSendRequest = async () => {
    if (!vendorName || !phoneNumber) return
    setIsSending(true)
    setRequestMessage(null)
    try {
      const result = await sendWhatsAppOutreach({ vendorName, phoneNumber, product, companyName: companyProfile?.name ?? 'ComplianceOS Exporter' })
      if (result.success) {
        setRequestMessage({ kind: 'ok', text: 'Request preview generated. WhatsApp Business API integration is required to send live messages.' })
        setVendorName(''); setPhoneNumber('')
      }
    } catch (err) {
      console.error('Could not send the supplier request', err)
      setRequestMessage({ kind: 'error', text: 'Could not send the request. Try again.' })
    } finally {
      setIsSending(false)
    }
  }

  const sectionStyle: React.CSSProperties = {
    marginTop: ds.spacing.xl,
    padding: phone ? ds.spacing.md : ds.spacing.lg,
    backgroundColor: ds.colors.surface,
    borderRadius: ds.radius.base,
    border: `1px solid ${ds.colors.divider}`,
    minWidth: 0,
    maxWidth: '100%',
    boxSizing: 'border-box',
  }
  const introStyle: React.CSSProperties = { margin: `${ds.spacing.xs} 0 0 0`, ...mutedText, fontSize: ds.fontSize.body }

  const scopeRows: ScopeRow[] = scopedHS.map(hs => ({ hs, ships: inScope.filter(s => s.hs_code === hs) }))
  const recent = (row: ScopeRow) => (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: ds.spacing.xs }}>
      <DateText value={row.ships[0].date} />
      {row.ships[0].shipping_bill_no && <span style={{ ...mutedText, fontSize: ds.fontSize.caption }}>{`SB ${row.ships[0].shipping_bill_no}`}</span>}
    </span>
  )
  const sector = (row: ScopeRow) => <Badge variant="warning" wrap>{row.ships[0].sector}</Badge>
  const weight = (row: ScopeRow) => <span style={mutedText}>{weightCell(row.ships, row.hs, weights)}</span>
  const columns: DataColumn<ScopeRow>[] = [
    { key: 'hs', header: 'HS code', nowrap: true, render: row => <Num>{row.hs}</Num> },
    { key: 'sector', header: 'Sector', render: sector },
    { key: 'count', header: 'EU consignments', nowrap: true, render: row => <Num>{String(row.ships.length)}</Num> },
    { key: 'recent', header: 'Most recent', render: recent },
    { key: 'weight', header: 'Invoice weight', minWidth: '220px', render: weight },
  ]
  const card: CardSpec<ScopeRow> = {
    title: row => <Num>{row.hs}</Num>,
    titleText: row => row.hs,
    status: sector,
    lines: [
      { label: 'EU consignments', render: row => <Num>{String(row.ships.length)}</Num> },
      { label: 'Most recent', render: recent },
      { label: 'Invoice weight', render: weight },
    ],
  }

  return (
    <>
      {/* ── Which of my SKUs are actually in CBAM scope? ── */}
      <section aria-labelledby="cbam-scope-heading" style={sectionStyle}>
        <div style={{ marginBottom: ds.spacing.md, minWidth: 0 }}>
          <ScreenHeading level={3} id="cbam-scope-heading" style={headingStyle}>Which shipments need a CBAM declaration</ScreenHeading>
          <p style={introStyle}>
            Every HS code on file checked against Annex I of Regulation (EU) 2023/956. Only EU-bound goods in these headings need a declaration.
          </p>
        </div>

        {inQuarter.length > 0 && (
          <div style={{ display: 'flex', gap: ds.spacing.md, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: ds.spacing.md, minWidth: 0 }}>
            <div style={{ minWidth: 160 }}>
              <SelectField id={`${uid}-quarter`} label="Quarter" value={quarter} onChange={e => setQuarter(e.target.value)}>
                {quarters.map(q => <option key={q} value={q}>{q}</option>)}
              </SelectField>
            </div>
            <div style={{ display: 'flex', gap: ds.spacing.sm, alignItems: 'center', flexWrap: 'wrap', paddingBottom: ds.spacing.md }}>
              <Button variant="primary" className="tap-44" loading={generating} onClick={handleDeclaration} disabled={withoutWeight.length > 0}>
                {generating ? 'Calculating emissions…' : `Generate ${quarter} declaration`}
              </Button>
              <span style={{ ...mutedText, fontSize: ds.fontSize.caption }}>{`${plural(inQuarter.length, 'consignment')} in ${quarter}`}</span>
            </div>
          </div>
        )}

        {inQuarter.length > 0 && withoutWeight.length > 0 && (
          <p style={{ ...mutedText, fontSize: ds.fontSize.caption, margin: `0 0 ${ds.spacing.sm} 0` }}>
            Generate is off until every consignment in {quarter} has net weights on its issued invoice.
          </p>
        )}
        {declMessage && <Banner kind={declMessage.kind} text={declMessage.text} />}

        {!companyId ? (
          <EmptyState headingLevel={3} title="Company profile needed" description="Sign in and complete your company profile to check your shipments." />
        ) : loadFailed ? (
          <Banner kind="error" text="Could not load your shipments." onRetry={retryLoad} retryLabel="Retry loading" />
        ) : loading ? (
          <StateLoading rows={3} />
        ) : rows.length === 0 ? (
          <EmptyState headingLevel={3} title="No shipments with HS codes yet" description="Import your shipping bills from the RoDTEP Recovery page and this will populate automatically." />
        ) : (
          <>
            <div style={{ marginBottom: ds.spacing.md }}>
              <StatStrip
                label="CBAM scope summary"
                stats={[
                  { label: 'HS codes on file', values: [String(distinctHS.length)] },
                  { label: 'In CBAM scope', values: [String(scopedHS.length)] },
                  { label: 'EU consignments in scope', values: [String(inScope.length)] },
                  { label: 'EU consignments clear', values: [String(outOfScope.length)] },
                ]}
              />
            </div>

            {inScope.length === 0 ? (
              <Banner kind="ok" text="None of your EU-bound HS codes fall under CBAM Annex I. No declaration required today. We'll flag it if the scope expands to your products." />
            ) : (
              <DataTable label="CBAM scope by HS code" columns={columns} rows={scopeRows} rowKey={row => row.hs} card={card} />
            )}

            {nonEUScopedHS.length > 0 && (
              <div style={{ marginTop: ds.spacing.md }}>
                <Banner kind="info" text={`${plural(nonEUScopedHS.length, 'non-EU consignment')} use CBAM-listed HS codes - no declaration needed unless the destination changes to the EU.`} />
              </div>
            )}
          </>
        )}
      </section>

      {children}

      {/* ── Supplier data collection ── */}
      <section aria-labelledby="cbam-supplier-heading" style={sectionStyle}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: ds.spacing.md, gap: ds.spacing.md, flexWrap: 'wrap', minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <ScreenHeading level={3} id="cbam-supplier-heading" style={headingStyle}>Supplier emissions data</ScreenHeading>
            <p style={introStyle}>
              Replace default emission values with actual data from your input suppliers. Collect it via WhatsApp.
            </p>
          </div>
          <Badge variant="neutral">Beta</Badge>
        </div>

        {requestMessage && <Banner kind={requestMessage.kind} text={requestMessage.text} />}

        <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs, maxWidth: 480 }}>
          <TextField id={`${uid}-vendor`} label="Vendor name" value={vendorName} onChange={e => setVendorName(e.target.value)} placeholder="e.g. Apex Steel Rollers Ltd." />
          <TextField id={`${uid}-phone`} label="WhatsApp number" type="tel" value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} placeholder="+91 98765 43210" />
          <div>
            <Button variant="secondary" className="tap-44" loading={isSending} onClick={handleSendRequest} disabled={!vendorName || !phoneNumber} leftIcon={<DsIcon icon={Smartphone} size={16} />}>
              {isSending ? 'Generating…' : 'Preview request'}
            </Button>
          </div>
        </div>
        <div style={{ marginTop: ds.spacing.md }}>
          <Banner kind="info" text={`Template Preview (requires WhatsApp Business API to send live): "ComplianceOS request from ${companyProfile?.name ?? 'ComplianceOS Exporter'}: Please reply with your monthly energy usage for ${product || 'your supplied materials'} to ensure EU export compliance."`} />
        </div>
      </section>
    </>
  )
}
