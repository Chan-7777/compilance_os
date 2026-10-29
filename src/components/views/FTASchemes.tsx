import { useState, useEffect } from 'react'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/Badge'
import { Spinner } from '@/components/Spinner'
import { colors, spacing, borderRadius } from '@theme/index'
import { getFTAMeta, ftaAgeDays, FTA_STALE_AFTER_DAYS, type FTASourceMeta } from '@/data/fta'
import { fetchFTAAgreements, fetchExportSchemes, fetchBatchFTASavings, fetchCountries, fetchIndiaMFNRate, fetchRodtepRateDetailed } from '@/lib/api'
import { noRodtepRateReason, type RodtepRateResult } from '@/lib/rodtep'
import { tariffToolFor } from '@/lib/fta-savings'
import { schemeNoteFor } from '@/lib/gsp'
import type { CountryCode, ProductCode, SchemeSource } from '@/types'

interface FTAAgreement {
  country_code: string
  name: string
  status: string
  preferential_tariff: boolean
  effective_date?: string
  round?: string
  notes?: string
}

interface ExportScheme {
  name: string
  description: string
  status: string
  replacedBy?: string
  replacedOn?: string
  source?: SchemeSource
  supportingSource?: SchemeSource
}

function formatSchemeDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

interface CountryInfo {
  code: string
  name: string
  flag: string
}

interface SavingsResult {
  country: string
  agreement?: string
  mfn_rate: number
  /** null when no preferential rate is loaded for the HS line. */
  preferential_rate: number | null
  mfn_duty: number
  preferential_duty: number | null
  savings: number | null
  /** Where mfn_rate came from (the tariff row's source); null: no duty figure may be shown. */
  mfnSource: string | null
  check_note?: string
}

/**
 * What the RoDTEP line shows. A percentage and a rupee rebate appear only for a
 * scheduled rate; with no product chosen, no schedule entry or a failed lookup
 * there is no rate to show (the 0.5% placeholder is never a rate).
 */
type RodtepLine =
  | { kind: 'rate'; rate: number; estimated: boolean; matchedHs: string | null }
  | { kind: 'none'; text: string }

const RODTEP_PICK_PRODUCT = 'Choose a product (HS code) to see the RoDTEP rate'

function rodtepLineFor(r: RodtepRateResult, hs: string, today: string): RodtepLine {
  if (r.matchType === 'default') return { kind: 'none', text: `No RoDTEP rate on file for HS ${hs}` }
  const reason = noRodtepRateReason(r, today)
  if (reason) return { kind: 'none', text: reason }
  return { kind: 'rate', rate: r.rate, estimated: r.matchType === 'prefix', matchedHs: r.matchedHs }
}

export interface FTASchemesProps {
  selectedCountries: CountryCode[]
  selectedProduct?: ProductCode
  selectedHsCode?: string | null
  selectedHsProductName?: string | null
  /** Where agreement data came from, and when it was last confirmed. */
  ftaMeta?: FTASourceMeta
}

export function FTASchemes({ selectedCountries, selectedProduct, selectedHsCode, selectedHsProductName, ftaMeta }: FTASchemesProps) {
  const isMobile = useMobile()
  const [savingsInput, setSavingsInput] = useState(1000000)

  // API-fetched data
  const [agreements, setAgreements] = useState<FTAAgreement[]>([])
  const [schemes, setSchemes] = useState<ExportScheme[]>([])
  const [countries, setCountries] = useState<Record<string, CountryInfo>>({})
  const [savingsResults, setSavingsResults] = useState<SavingsResult[]>([])

  // Lookups are keyed by the HS code they answered, so a code change reads as loading, never as the last code's figure.
  const [indiaLookup, setIndiaLookup] = useState<{ hs: string; rate: number | null } | null>(null)
  const [rodtepLookup, setRodtepLookup] = useState<{ hs: string; line: RodtepLine } | null>(null)
  const indiaRate = selectedHsCode && indiaLookup?.hs === selectedHsCode ? indiaLookup.rate : null

  const [loading, setLoading] = useState(true)
  const [savingsLoading, setSavingsLoading] = useState(false)

  // Fetch FTA agreements, export schemes, and countries on mount
  useEffect(() => {
    let cancelled = false
    setLoading(true)

    Promise.all([fetchFTAAgreements(), fetchExportSchemes(), fetchCountries()])
      .then(([ftaData, schemeData, countryData]) => {
        if (cancelled) return
        setAgreements(ftaData.agreements)
        setSchemes(schemeData.schemes)
        const countryMap: Record<string, CountryInfo> = {}
        for (const c of countryData.countries) {
          countryMap[c.code] = c
        }
        setCountries(countryMap)
      })
      .catch(err => {
        console.error('Failed to load FTA data:', err)
        if (!cancelled) setLoading(false)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [])

  // Fetch savings when countries, product, or shipment value changes
  useEffect(() => {
    if (selectedCountries.length === 0) {
      setSavingsResults([])
      return
    }

    let cancelled = false
    setSavingsLoading(true)

    fetchBatchFTASavings(selectedCountries, savingsInput, selectedProduct, selectedHsCode ?? undefined)
      .then(data => {
        if (!cancelled) setSavingsResults(data.results || [])
      })
      .catch(err => {
        console.error('Savings calc failed:', err)
        if (!cancelled) { setSavingsResults([]); setSavingsLoading(false) }
      })
      .finally(() => {
        if (!cancelled) setSavingsLoading(false)
      })

    return () => { cancelled = true }
  }, [selectedCountries, selectedProduct, selectedHsCode, savingsInput])

  // Fetch India's own import duty and RoDTEP rate for this HS code
  useEffect(() => {
    if (!selectedHsCode) return
    let cancelled = false
    const today = new Date().toISOString().slice(0, 10)
    fetchIndiaMFNRate(selectedHsCode).then(
      rate => { if (!cancelled) setIndiaLookup({ hs: selectedHsCode, rate }) },
      () => { if (!cancelled) setIndiaLookup({ hs: selectedHsCode, rate: null }) },
    )
    fetchRodtepRateDetailed(selectedHsCode).then(
      r => { if (!cancelled) setRodtepLookup({ hs: selectedHsCode, line: rodtepLineFor(r, selectedHsCode, today) }) },
      err => {
        console.error('RoDTEP rate lookup failed:', err)
        if (!cancelled) setRodtepLookup({ hs: selectedHsCode, line: { kind: 'none', text: `No RoDTEP rate on file for HS ${selectedHsCode} (the rate lookup failed)` } })
      },
    )
    return () => { cancelled = true }
  }, [selectedHsCode])

  // Styles
  const containerStyle: React.CSSProperties = { padding: spacing.lg }
  const headerStyle: React.CSSProperties = { marginBottom: spacing.xl }
  const titleStyle: React.CSSProperties = {
    fontSize: '1.5rem', fontWeight: 700, margin: 0, marginBottom: spacing.xs, color: colors.text,
  }
  const sectionStyle: React.CSSProperties = { marginBottom: spacing.xl }
  const sectionTitleStyle: React.CSSProperties = {
    fontSize: '1.125rem', fontWeight: 600, marginBottom: spacing.md, color: colors.text,
  }
  const ftaListStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: spacing.md }
  const ftaCardStyle: React.CSSProperties = {
    display: 'flex', gap: spacing.md, padding: spacing.md,
    backgroundColor: colors.white, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg,
  }
  const flagStyle: React.CSSProperties = { fontSize: '2rem' }
  const ftaContentStyle: React.CSSProperties = { flex: 1 }
  const ftaNameStyle: React.CSSProperties = {
    fontWeight: 600, marginBottom: spacing.xs, display: 'flex', alignItems: 'center', gap: spacing.sm,
  }
  const ftaNotesStyle: React.CSSProperties = { fontSize: '0.875rem', color: colors.textMuted, marginTop: spacing.xs }
  const schemeGridStyle: React.CSSProperties = { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: spacing.md }
  const schemeCardStyle: React.CSSProperties = {
    padding: spacing.md, backgroundColor: colors.white,
    border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg,
  }
  const schemeNameStyle: React.CSSProperties = {
    fontWeight: 600, marginBottom: spacing.xs, display: 'flex', alignItems: 'center', gap: spacing.sm,
  }
  const schemeDescStyle: React.CSSProperties = { fontSize: '0.875rem', color: colors.textMuted }
  const emptyStyle: React.CSSProperties = { textAlign: 'center', padding: spacing['2xl'], color: colors.textMuted }

  const getStatusVariant = (status: string) => {
    if (status === 'Active') return 'success' as const
    if (status === 'Under Negotiation') return 'warning' as const
    return 'default' as const
  }

  if (loading) {
    return (
      <div style={{ ...containerStyle, display: 'flex', justifyContent: 'center', paddingTop: spacing['2xl'] }}>
        <Spinner />
      </div>
    )
  }

  if (selectedCountries.length === 0) {
    return (
      <div style={containerStyle}>
        <div style={headerStyle}>
          <h2 style={titleStyle}>FTA & Schemes</h2>
        </div>
        <div style={emptyStyle}>
          <p>Select destination markets to see applicable trade agreements</p>
        </div>
      </div>
    )
  }

  // Build agreement map by country code for quick lookup
  const agreementMap: Record<string, FTAAgreement> = {}
  for (const a of agreements) {
    agreementMap[a.country_code] = a
  }

  // A saving counts only where the cited status says an FTA with preferential tariffs is in force,
  // and only for rows with a loaded preferential rate (same rule as the Gate).
  const savingFor = (d: SavingsResult): number | null => {
    const a = agreementMap[d.country]
    return a?.status === 'Active' && a.preferential_tariff ? d.savings : null
  }
  const totalSavings = savingsResults.reduce((s, d) => s + (savingFor(d) ?? 0), 0)
  const today = new Date().toISOString().slice(0, 10)
  const rodtepLine: RodtepLine | 'loading' = !selectedHsCode
    ? { kind: 'none', text: RODTEP_PICK_PRODUCT }
    : rodtepLookup?.hs === selectedHsCode ? rodtepLookup.line : 'loading'

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <h2 style={titleStyle}>FTA & Export Schemes</h2>
        {(() => {
          const meta = ftaMeta ?? getFTAMeta()
          const age = ftaAgeDays(meta)
          const stale = age !== null && age > FTA_STALE_AFTER_DAYS
          const when = meta.updatedAt
            ? new Date(meta.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
            : null
          return (
            <p style={{
              margin: `${spacing.xs} 0 0 0`,
              fontSize: '0.8125rem',
              color: stale ? colors.surfaces.warningText : colors.textMuted,
            }}>
              {meta.source === 'database'
                ? `Agreement status from your records${when ? `, as of ${when}` : ''}`
                : 'Agreement status from the built-in table — not loaded from your records'}
              {stale ? ` · not confirmed in ${age} days` : ''}
            </p>
          )
        })()}
        <p style={{ color: colors.textMuted, fontSize: '0.875rem', margin: 0 }}>
          Trade agreements and Indian government export benefits
        </p>
      </div>

      {/* Landed Cost & Margin Calculator */}
      {(savingsResults.length > 0 || savingsLoading) && (
        <div style={{ ...sectionStyle, padding: spacing.lg, backgroundColor: colors.surfaces.successBg, borderRadius: borderRadius.lg, border: `3px solid ${colors.status.success}66` }}>

          {/* HS Code context pill */}
          <div style={{ marginBottom: spacing.md }}>
            {selectedHsCode ? (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                backgroundColor: colors.surface, border: `1px solid ${colors.border}`,
                borderRadius: borderRadius.sm, padding: '3px 10px',
                fontSize: '0.75rem', color: colors.textMuted, fontFamily: "'JetBrains Mono', monospace",
              }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><polygon points="12 22.08 12 12 3 6.92 3 17.08 12 22.08"/><polygon points="12 22.08 21 17.08 21 6.92 12 12 12 22.08"/><polygon points="12 12 21 6.92 12 1.84 3 6.92 12 12"/></svg>
                <span>HS Code: {selectedHsCode}{selectedHsProductName ? ` — ${selectedHsProductName}` : ''}</span>
                <span style={{ color: colors.textMuted, fontFamily: 'inherit', fontSize: '0.7rem' }}>
                  &nbsp;[Rates shown for this product]
                </span>
              </span>
            ) : (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                backgroundColor: colors.surfaces.amberBg, border: `1px solid ${colors.status.pending}44`,
                borderRadius: borderRadius.sm, padding: '3px 10px',
                fontSize: '0.75rem', color: colors.surfaces.amberText,
              }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.surfaces.amberText, flexShrink: 0 }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                <span>Tip: Select a specific product in My Checklist to see HS-code-accurate duty rates.</span>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.md, gap: spacing.sm }}>
            <div>
              <h3 style={{ ...sectionTitleStyle, margin: 0, marginBottom: spacing.xs, display: 'flex', alignItems: 'center', gap: spacing.xs }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.status.success, flexShrink: 0 }}><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
                <span>Landed Cost & Margin Calculator</span>
              </h3>
              <p style={{ fontSize: '0.75rem', color: colors.textMuted, margin: 0 }}>
                Full cost of exporting — duty, savings, and government rebates
              </p>
            </div>
            {totalSavings > 0 && !savingsLoading && (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.625rem', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>Total Savings</div>
                <div style={{ fontSize: '1.75rem', fontWeight: 800, color: colors.status.success, fontFamily: "'JetBrains Mono', monospace" }}>
                  ₹{totalSavings.toLocaleString('en-IN')}
                </div>
              </div>
            )}
          </div>

          <div style={{ marginBottom: spacing.md }}>
            <label style={{ fontSize: '0.625rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 1, display: 'block', marginBottom: spacing.xs }}>
              Shipment Value (₹)
            </label>
            <input
              type="number"
              value={savingsInput}
              onChange={e => setSavingsInput(Number(e.target.value) || 0)}
              style={{
                width: '100%', maxWidth: 240, padding: '10px 14px', backgroundColor: colors.white,
                border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, color: colors.text,
                fontSize: '0.875rem', fontFamily: "'JetBrains Mono', monospace", outline: 'none', boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: spacing.xs, marginTop: spacing.xs, flexWrap: 'wrap' }}>
              {[500000, 1000000, 5000000, 10000000].map(v => (
                <button
                  key={v}
                  onClick={() => setSavingsInput(v)}
                  style={{
                    padding: '4px 10px', borderRadius: borderRadius.sm, fontSize: '0.625rem', fontWeight: 600,
                    border: `1px solid ${savingsInput === v ? colors.accent : colors.border}`,
                    backgroundColor: savingsInput === v ? colors.accentSurface : 'transparent',
                    color: savingsInput === v ? colors.accent : colors.textMuted,
                    cursor: 'pointer', fontFamily: "'JetBrains Mono', monospace",
                  }}
                >
                  ₹{(v / 100000).toFixed(0)}L
                </button>
              ))}
            </div>
          </div>

          {/* India origin duty — shown when HS code is selected */}
          {indiaRate !== null && selectedHsCode && (
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 14px', marginBottom: spacing.xs,
              backgroundColor: colors.surfaces.amberBg, borderRadius: borderRadius.md,
              border: `1px solid ${colors.status.pending}44`,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '1.125rem' }}>🇮🇳</span>
                <div>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: colors.surfaces.amberText }}>India (origin) import duty</div>
                  <div style={{ fontSize: '0.625rem', color: colors.surfaces.amberText }}>
                    {indiaRate > 0
                      ? `${indiaRate}% MFN — duty drawback claimable on imported inputs`
                      : 'Nil duty — product is fully exempt in India'}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.9375rem', fontWeight: 700, color: colors.surfaces.amberText, fontFamily: "'JetBrains Mono', monospace" }}>
                  {indiaRate}%
                </div>
                <div style={{ fontSize: '0.625rem', color: colors.surfaces.amberText }}>HS {selectedHsCode}</div>
              </div>
            </div>
          )}

          {savingsLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: spacing.md }}>
              <Spinner />
            </div>
          ) : savingsResults.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs }}>
              {savingsResults.map(s => {
                const fta = agreementMap[s.country]
                const inForce = fta?.status === 'Active'
                const saving = savingFor(s)
                const tool = tariffToolFor(s.country)
                const smallMuted: React.CSSProperties = { fontSize: '0.625rem', color: colors.textMuted }
                return (
                <div key={s.country} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '10px 14px', backgroundColor: colors.white, borderRadius: borderRadius.md,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: '1.125rem' }}>{countries[s.country]?.flag}</span>
                    <div>
                      <div style={{ fontSize: '0.8125rem', fontWeight: 600 }}>
                        {inForce ? (s.agreement || fta?.name) : (countries[s.country]?.name ?? s.country)}
                      </div>
                      <div style={smallMuted}>
                        {!inForce
                          ? "No FTA in force with this destination; the importing country's standard (MFN) duty applies."
                          : !fta?.preferential_tariff
                            ? `In force; the preferential rate depends on the HS line. Check the partner's official tariff tool: ${tool.name}`
                            : saving == null
                              ? s.check_note
                              : `MFN ${s.mfn_rate}% → Preferential ${s.preferential_rate}% (indicative: the preferential rate is not yet from a published schedule)`}
                      </div>
                      <div style={smallMuted}>
                        {s.mfnSource ? (
                          `Import duty (MFN) ${s.mfn_rate}% from ${s.mfnSource}: ₹${s.mfn_duty.toLocaleString('en-IN')}`
                        ) : (
                          <>
                            {selectedHsCode ? `No tariff rate on file for HS ${selectedHsCode}: check ` : 'Needs your HS code: check '}
                            <a href={tool.url} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent, textDecoration: 'underline' }}>{tool.name}</a>
                          </>
                        )}
                      </div>
                      {(() => {
                        const note = schemeNoteFor(s.country, selectedHsCode ?? undefined, today)
                        return note ? <div style={{ fontSize: '0.625rem', color: colors.surfaces.amberText }}>{note}</div> : null
                      })()}
                    </div>
                  </div>
                  {saving != null && (
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.9375rem', fontWeight: 700, color: colors.status.success, fontFamily: "'JetBrains Mono', monospace" }}>
                        ₹{saving.toLocaleString('en-IN')}
                      </div>
                      <div style={smallMuted}>saved per shipment</div>
                    </div>
                  )}
                </div>
                )
              })}
            </div>
          ) : null}

          <div style={{ marginTop: spacing.sm, fontSize: '0.625rem', color: colors.textMuted, lineHeight: 1.5, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
            <span>Rates are indicative. Actual preferential tariffs depend on HS code and Rules of Origin compliance. Ensure Certificate of Origin is filed correctly to claim benefits.</span>
          </div>
        </div>
      )}

      {/* Government Export Rebates Card */}
      {savingsResults.length > 0 && !savingsLoading && savingsInput > 0 && (() => {
        // RoDTEP is an Indian export rebate on its own line. It is never netted against a destination's import duty.
        const meis = schemes.find(s => s.name === 'MEIS')
        const rodtepRebate = rodtepLine !== 'loading' && rodtepLine.kind === 'rate' ? savingsInput * (rodtepLine.rate / 100) : null
        return (
          <div style={{
            ...sectionStyle,
            padding: spacing.lg,
            backgroundColor: colors.accentSurface,
            borderRadius: borderRadius.lg,
            border: `3px solid ${colors.accent}44`,
          }}>
            <h3 style={{ ...sectionTitleStyle, margin: 0, marginBottom: spacing.md, display: 'flex', alignItems: 'center', gap: spacing.xs }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent, flexShrink: 0 }}><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><line x1="9" y1="22" x2="9" y2="16"/><line x1="15" y1="22" x2="15" y2="16"/><line x1="9" y1="16" x2="15" y2="16"/><path d="M12 7v4"/><path d="M9 9h6"/></svg>
              <span>Government Export Rebates (Estimated)</span>
            </h3>

            <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: colors.text, marginBottom: spacing.sm }}>
              RoDTEP & Export Rebates
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs, marginBottom: spacing.md }}>
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '8px 12px', backgroundColor: colors.white, borderRadius: borderRadius.md,
              }}>
                <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>Country</span>
                <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>All export markets</span>
              </div>

              <div style={{
                padding: '8px 12px', backgroundColor: colors.white, borderRadius: borderRadius.md,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
                    {rodtepLine !== 'loading' && rodtepLine.kind === 'rate' ? `RoDTEP rebate (${rodtepLine.rate}% of FOB)` : 'RoDTEP rebate'}
                  </span>
                  {rodtepRebate !== null && (
                    <span style={{ fontSize: '0.9375rem', fontWeight: 700, color: colors.accent, fontFamily: "'JetBrains Mono', monospace" }}>
                      ₹{rodtepRebate.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.6875rem', color: colors.textMuted, marginTop: 2 }}>
                  {rodtepLine === 'loading'
                    ? 'Looking up the RoDTEP rate...'
                    : rodtepLine.kind === 'none'
                      ? rodtepLine.text
                      : `Source: DGFT Appendix 4R, continued to 31 Dec 2026 by Notification 41/2026-27.${rodtepLine.estimated ? ` Estimated from the nearest tariff item ${rodtepLine.matchedHs}: confirm the exact 8-digit ITC-HS code before filing.` : ''}`}
                </div>
              </div>

              {meis?.replacedBy && meis.replacedOn && meis.source && (
                <div style={{
                  padding: '8px 12px', backgroundColor: colors.white, borderRadius: borderRadius.md,
                }}>
                  <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>
                    {`MEIS: replaced by ${meis.replacedBy} from ${formatSchemeDate(meis.replacedOn)}`}
                  </span>
                  <div style={{ fontSize: '0.6875rem', color: colors.textMuted, marginTop: 2 }}>
                    Source:{' '}
                    {[meis.source, meis.supportingSource].filter((s): s is SchemeSource => !!s).map((s, i) => (
                      <span key={s.url}>
                        {i > 0 ? '; ' : ''}
                        <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent, textDecoration: 'underline' }}>{s.title.split(':')[0]}</a>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '8px 12px', backgroundColor: colors.white, borderRadius: borderRadius.md,
              }}>
                <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>RoSCTL: check current rates on the DGFT portal</span>
                <a
                  href="https://www.dgft.gov.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: '0.8125rem', color: colors.accent, textDecoration: 'underline' }}
                >
                  Check DGFT portal
                </a>
              </div>

              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '8px 12px', backgroundColor: colors.white, borderRadius: borderRadius.md,
              }}>
                <span style={{ fontSize: '0.8125rem', color: colors.textMuted }}>Export value entered</span>
                <span style={{ fontSize: '0.8125rem', fontWeight: 600, fontFamily: "'JetBrains Mono', monospace" }}>
                  ₹{savingsInput.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div style={{ fontSize: '0.625rem', color: colors.textMuted, lineHeight: 1.5, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.textMuted, flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <span>RoDTEP rate sourced from DGFT Appendix 4R (Notification No. 32, wef 10.10.2024), as notified. Ch 25+ exports with a let-export date 23 Feb – 22 Mar 2026 get half (Notification 60/2025-26, withdrawn from 23 Mar by 66/2025-26). Verify at DGFT FTP portal for your exact 8-digit ITC-HS code.</span>
            </div>
          </div>
        )
      })()}

      {/* Free Trade Agreements Section */}
      <div style={sectionStyle}>
        <h3 style={sectionTitleStyle}>Free Trade Agreements</h3>
        <div style={ftaListStyle}>
          {selectedCountries.map(countryCode => {
            const fta = agreementMap[countryCode]
            const country = countries[countryCode]
            if (!fta) return null

            return (
              <div key={countryCode} style={ftaCardStyle}>
                <span style={flagStyle}>{country?.flag}</span>
                <div style={ftaContentStyle}>
                  <div style={ftaNameStyle}>
                    {fta.name}
                    <Badge variant={getStatusVariant(fta.status)} size="sm">
                      {fta.status}
                    </Badge>
                    {fta.preferential_tariff && (
                      <Badge variant="success" size="sm">
                        Preferential Tariff
                      </Badge>
                    )}
                  </div>
                  {fta.effective_date && (
                    <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                      Effective: {fta.effective_date}
                    </div>
                  )}
                  <div style={ftaNotesStyle}>{fta.notes}</div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Indian Export Schemes Section */}
      <div style={sectionStyle}>
        <h3 style={sectionTitleStyle}>Indian Export Schemes & Benefits</h3>
        <div style={schemeGridStyle}>
          {schemes.map(scheme => (
            <div key={scheme.name} style={schemeCardStyle}>
              <div style={schemeNameStyle}>
                {scheme.name}
                <Badge variant={scheme.status === 'Active' ? 'success' : scheme.replacedBy ? 'default' : 'warning'} size="sm">
                  {scheme.status}
                </Badge>
              </div>
              <div style={schemeDescStyle}>{scheme.description}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
