import { useState, useEffect } from 'react'
import { Button } from '@/components/Button'
import { Badge } from '@/components/Badge'
import { Banner, type BannerMessage } from '@/components/Banner'
import { colors, spacing, borderRadius } from '@theme/index'
import { sendWhatsAppOutreach, estimateEmissions } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { getCBAMSector, type CBAMSector } from '@/data/cbam-hs-codes'
import { generateCBAMDeclaration, quarterOf, CBAM_DEFAULT_INTENSITY, type CBAMConsignment } from '@/lib/cbam-report'
import { loadShipmentFacts, hsLineWeights, invoiceHsCodes, sameHsCode } from '@/lib/shipment-facts'
import type { CompanyProfile } from '@/types'

interface ScopedShipment {
  id: string
  name: string
  hs_code: string
  country: string
  date: string
  shipping_bill_no: string | null
  shipment_value: number | null
  value_currency: string | null
  product: string | null
  sector: CBAMSector | null
}

// Net weight of each CBAM line of a shipment's issued invoice, from the same
// per-HS rule the Gate uses (hsLineWeights). No weight is ever backed out of the
// shipment's value.
type ShipmentWeight =
  | { state: 'ok'; parts: Array<{ hsCode: string; kg: number }> }
  | { state: 'missing' }
  | { state: 'no-line' }
  | { state: 'unreadable' }

export function CBAMReadiness({ product, companyProfile, companyId, children }: { product: string; companyProfile?: CompanyProfile; companyId?: string | null; children?: React.ReactNode }) {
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
  const [loadError, setLoadError] = useState<string | null>(null)

  // The company comes from App's profile. A failed load shows an error, never
  // "No shipments with HS codes yet": that would tell an exporter with EU
  // consignments that nothing needs a declaration.
  useEffect(() => {
    if (!companyId) return
    async function load(cid: string) {
      setLoading(true)
      setLoadError(null)
      try {
        const { data, error } = await supabase
          .from('shipments')
          .select('id, name, hs_code, country, date, shipping_bill_no, shipment_value, value_currency, product')
          .eq('company_id', cid)
          .not('hs_code', 'is', null)
          .order('date', { ascending: false })
          .limit(500)
        if (error || !data) throw error ?? new Error('no data')
        const scoped: ScopedShipment[] = data.map((s: any) => ({ ...s, sector: getCBAMSector(s.hs_code) }))
        setRows(scoped)
        const quarters = [...new Set(scoped.filter(s => s.sector && s.country === 'EU').map(s => quarterOf(s.date)))]
        if (quarters.length) setQuarter(quarters[0])
      } catch {
        setLoadError('Could not load your shipments. Reload the page to try again.')
      } finally {
        setLoading(false)
      }
    }
    load(companyId)
  }, [companyId])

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

  /** What the HS row says about the invoice weights of its consignments. */
  function weightCell(ships: ScopedShipment[], rowHs: string): string {
    const states = ships.map(s => weights[s.id])
    if (states.some(w => !w)) return 'Checking invoices…'
    if (states.some(w => w.state === 'unreadable')) return 'Invoice could not be read. Reload to try again.'
    const several = ships.length > 1
    const noLine = states.filter(w => w.state === 'no-line').length
    if (noLine > 0) {
      return `The issued invoice has no line with HS ${rowHs}${several ? ` (${noLine} of ${ships.length})` : ''}`
    }
    const missing = states.filter(w => w.state === 'missing').length
    if (missing > 0) {
      return `Weight needed: enter net weights on the shipment's invoice${several ? ` (${missing} of ${ships.length})` : ''}`
    }
    // Sum the parts per HS code (by digits), in first-seen order.
    const perCode: Array<{ hsCode: string; kg: number }> = []
    for (const w of states) {
      if (w.state !== 'ok') continue
      for (const part of w.parts) {
        const d = part.hsCode.replace(/\D/g, '')
        const found = perCode.find(c => c.hsCode.replace(/\D/g, '') === d)
        if (found) found.kg += part.kg
        else perCode.push({ hsCode: part.hsCode, kg: part.kg })
      }
    }
    if (perCode.every(c => sameHsCode(c.hsCode, rowHs))) {
      const kg = perCode.reduce((sum, c) => sum + c.kg, 0)
      return `${kg.toLocaleString('en-IN')} kg net`
    }
    return perCode.map(c => `${c.kg.toLocaleString('en-IN')} kg net (HS ${c.hsCode})`).join(', ')
  }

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
          text: `The emissions estimate was unavailable for ${unavailable} of ${consignments.length} consignment${consignments.length === 1 ? '' : 's'}. The declaration uses default emission values for ${unavailable === 1 ? 'it' : 'them'}, marked d.`,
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
    } catch (err: any) {
      setRequestMessage({ kind: 'error', text: `Failed to send WhatsApp request: ${err.message}` })
    } finally {
      setIsSending(false)
    }
  }

  const sectionStyle: React.CSSProperties = { marginTop: spacing.xl, padding: spacing.xl, backgroundColor: colors.surface, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}`, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }
  const inputStyle: React.CSSProperties = { padding: spacing.sm, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '0.875rem', outline: 'none', width: '100%', boxSizing: 'border-box' }
  const kpi = (label: string, value: string | number, color: string) => (
    <div style={{ padding: spacing.sm, backgroundColor: colors.white, borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, minWidth: 120 }}>
      <div style={{ fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: 1, color: colors.textMuted, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: '1.4rem', fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", color }}>{value}</div>
    </div>
  )

  return (
    <>
      {/* ── Which of my SKUs are actually in CBAM scope? ── */}
      <div style={sectionStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md, gap: spacing.md, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', color: colors.text, overflowWrap: 'anywhere' }}>Which shipments need a CBAM declaration</h3>
            <p style={{ margin: `${spacing.xs} 0 0 0`, color: colors.textMuted, fontSize: '0.875rem' }}>
              Every HS code on file checked against Annex I of Regulation (EU) 2023/956. Only EU-bound goods in these headings need a declaration.
            </p>
          </div>
          {inQuarter.length > 0 && (
            <div style={{ display: 'flex', gap: spacing.xs, alignItems: 'center', flexWrap: 'wrap', minWidth: 0, maxWidth: '100%' }}>
              <select value={quarter} onChange={e => setQuarter(e.target.value)} style={{ ...inputStyle, width: 'auto', padding: '8px 10px' }}>
                {quarters.map(q => <option key={q} value={q}>{q}</option>)}
              </select>
              <Button variant="primary" className="tap-44" onClick={handleDeclaration} disabled={generating || withoutWeight.length > 0}>
                {generating ? 'Calculating emissions…' : `Generate ${quarter} declaration · ${inQuarter.length} consignment${inQuarter.length === 1 ? '' : 's'}`}
              </Button>
            </div>
          )}
        </div>

        {inQuarter.length > 0 && withoutWeight.length > 0 && (
          <div style={{ color: colors.textMuted, fontSize: '0.8rem', marginBottom: spacing.sm }}>
            Generate is off until every consignment in {quarter} has net weights on its issued invoice.
          </div>
        )}
        {declMessage && <Banner kind={declMessage.kind} text={declMessage.text} />}

        {!companyId ? (
          <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>Sign in and complete your company profile to check your shipments.</div>
        ) : loadError ? (
          <div role="alert" style={{ color: colors.status.error, fontSize: '0.875rem' }}>{loadError}</div>
        ) : loading ? (
          <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>Classifying your HS codes…</div>
        ) : rows.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>No shipments with HS codes yet. Import your shipping bills from the RoDTEP Recovery page and this will populate automatically.</div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: spacing.sm, flexWrap: 'wrap', marginBottom: spacing.md }}>
              {kpi('HS codes on file', distinctHS.length, colors.text)}
              {kpi('In CBAM scope', scopedHS.length, scopedHS.length ? colors.status.pending : colors.status.success)}
              {kpi('EU consignments in scope', inScope.length, inScope.length ? colors.status.pending : colors.status.success)}
              {kpi('EU consignments clear', outOfScope.length, colors.status.success)}
            </div>

            {inScope.length === 0 ? (
              <div style={{ padding: spacing.sm, backgroundColor: colors.surfaces.successBg, color: colors.surfaces.successText, borderRadius: borderRadius.md, fontSize: '0.85rem' }}>
                None of your EU-bound HS codes fall under CBAM Annex I. No declaration required today. We'll flag it if the scope expands to your products.
              </div>
            ) : (
              <div className="table-wrap" style={{ minWidth: 0 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ color: colors.textMuted, textAlign: 'left' }}>
                      <th style={{ padding: '6px 8px' }}>HS code</th><th style={{ padding: '6px 8px' }}>Sector</th><th style={{ padding: '6px 8px' }}>EU consignments</th><th style={{ padding: '6px 8px' }}>Most recent</th><th style={{ padding: '6px 8px' }}>Invoice weight</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scopedHS.map(hs => {
                      const ships = inScope.filter(s => s.hs_code === hs)
                      return (
                        <tr key={hs} style={{ borderTop: `1px solid ${colors.border}` }}>
                          <td style={{ padding: '6px 8px', fontFamily: "'JetBrains Mono', monospace" }}>{hs}</td>
                          <td style={{ padding: '6px 8px' }}><Badge variant="warning">{ships[0].sector}</Badge></td>
                          <td style={{ padding: '6px 8px' }}>{ships.length}</td>
                          <td style={{ padding: '6px 8px', color: colors.textMuted, overflowWrap: 'anywhere' }}>{ships[0].date}{ships[0].shipping_bill_no ? ` · SB ${ships[0].shipping_bill_no}` : ''}</td>
                          <td style={{ padding: '6px 8px', color: colors.textMuted, overflowWrap: 'anywhere' }}>{weightCell(ships, hs)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {nonEUScopedHS.length > 0 && (
              <div style={{ marginTop: spacing.sm, fontSize: '0.75rem', color: colors.textMuted }}>
                {nonEUScopedHS.length} non-EU consignment{nonEUScopedHS.length > 1 ? 's' : ''} use CBAM-listed HS codes — no declaration needed unless the destination changes to the EU.
              </div>
            )}
          </>
        )}
      </div>

      {children}

      {/* ── Supplier data collection (existing) ── */}
      <div style={sectionStyle}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md, gap: spacing.md, flexWrap: 'wrap', minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', color: colors.text, display: 'flex', alignItems: 'center', gap: spacing.xs }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent, flexShrink: 0 }}><circle cx="12" cy="12" r="10" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /><path d="M2 12h20" /></svg>
              <span>Supplier emissions data</span>
            </h3>
            <p style={{ margin: `${spacing.xs} 0 0 0`, color: colors.textMuted, fontSize: '0.875rem' }}>
              Replace default emission values with actual data from your input suppliers. Collect it via WhatsApp.
            </p>
          </div>
          <Badge variant="warning">BETA</Badge>
        </div>

        {requestMessage && <Banner kind={requestMessage.kind} text={requestMessage.text} />}

        <div style={{ padding: spacing.lg, backgroundColor: colors.background, borderRadius: borderRadius.md }}>
          <h4 style={{ margin: `0 0 ${spacing.md} 0`, color: colors.text }}>Request Vendor Data via WhatsApp</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: colors.textMuted, marginBottom: spacing.xs }}>Vendor Name</label>
              <input style={inputStyle} value={vendorName} onChange={e => setVendorName(e.target.value)} placeholder="e.g. Apex Steel Rollers Ltd." />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: colors.textMuted, marginBottom: spacing.xs }}>WhatsApp Number</label>
              <input style={inputStyle} value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} placeholder="+91 98765 43210" />
            </div>
            <div style={{ alignSelf: 'flex-end' }}>
              <Button variant="primary" className="tap-44" onClick={handleSendRequest} disabled={isSending || !vendorName || !phoneNumber}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>
                  <span>{isSending ? 'Generating...' : 'Preview Request'}</span>
                </span>
              </Button>
            </div>
          </div>
          <div style={{ marginTop: spacing.md, padding: spacing.sm, backgroundColor: colors.surfaces.warningBg, borderRadius: borderRadius.md, border: `1px solid ${colors.status.pending}44` }}>
            <p style={{ margin: 0, fontSize: '0.8rem', color: colors.surfaces.warningText }}>
              <strong>Template Preview</strong> (requires WhatsApp Business API to send live): "ComplianceOS request from {companyProfile?.name ?? 'ComplianceOS Exporter'}: Please reply with your monthly energy usage for {product || 'your supplied materials'} to ensure EU export compliance."
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
