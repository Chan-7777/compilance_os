// ============================================================================
// Trade deals: the landed cost and margin calculator and the government
// rebates panel. Every figure is computed by the screen and printed here.
// ============================================================================

import { useId } from 'react'
import { Check, Info } from 'lucide-react'
import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { useMobile } from '@/hooks/useMobile'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { CountryChip } from '@/components/ds/Chip'
import { TextField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { Money, Num } from '@/components/ds/Num'
import { StateLoading } from '@/components/ds/Skeleton'
import { tariffToolFor } from '@/lib/fta-savings'
import { schemeNoteFor } from '@/lib/gsp'
import { localToday, formatDate } from '@/lib/date'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
import type { SchemeSource } from '@/types'
import type { CountryInfo, ExportScheme, FTAAgreement, RodtepLine, SavingsResult } from './FTASchemes.helpers'

const PRESETS = [500000, 1000000, 5000000, 10000000]

const body: React.CSSProperties = {
  fontSize: ds.fontSize.body,
  fontWeight: ds.fontWeight.regular,
  lineHeight: ds.lineHeight.body,
  color: ds.colors.text,
}

const strong: React.CSSProperties = { ...body, fontWeight: ds.fontWeight.strong }

const label: React.CSSProperties = {
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.regular,
  color: ds.colors.textMuted,
}

const h2Style: React.CSSProperties = {
  margin: 0,
  fontSize: ds.fontSize.heading,
  fontWeight: ds.fontWeight.strong,
  lineHeight: ds.lineHeight.tight,
  color: ds.colors.text,
}

const linkStyle: React.CSSProperties = { color: ds.colors.accent, textDecoration: 'underline' }

interface FTASavingsPanelProps {
  savingsResults: SavingsResult[]
  savingsLoading: boolean
  savingsInput: number
  onSavingsInput: (value: number) => void
  selectedHsCode?: string | null
  selectedHsProductName?: string | null
  /** India's own import duty for the HS code, or null when not looked up. */
  indiaRate: number | null
  rodtepLine: RodtepLine | 'loading'
  schemes: ExportScheme[]
  agreementMap: Record<string, FTAAgreement>
  countries: Record<string, CountryInfo>
  /** The screen's rule for which rows count as a saving. */
  savingFor: (row: SavingsResult) => number | null
  totalSavings: number
}

function Section({ headingId, children }: { headingId: string; children: React.ReactNode }) {
  const phone = useMobile(641)
  return (
    <section
      aria-labelledby={headingId}
      style={{
        marginBottom: ds.spacing.xl,
        padding: phone ? ds.spacing.md : ds.spacing.lg,
        backgroundColor: ds.colors.surface,
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
      }}
    >
      {children}
    </section>
  )
}

function FootNote({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ ...label, display: 'flex', alignItems: 'flex-start', gap: ds.spacing.xs, marginTop: ds.spacing.sm, lineHeight: ds.lineHeight.body }}>
      <span style={{ display: 'inline-flex', flexShrink: 0 }}><DsIcon icon={Info} size={16} /></span>
      <span>{children}</span>
    </div>
  )
}

export function FTASavingsPanel({
  savingsResults,
  savingsLoading,
  savingsInput,
  onSavingsInput,
  selectedHsCode,
  selectedHsProductName,
  indiaRate,
  rodtepLine,
  schemes,
  agreementMap,
  countries,
  savingFor,
  totalSavings,
}: FTASavingsPanelProps) {
  const ids = useId()
  const valueId = `${ids}-value`
  const calcHeading = `${ids}-calc`
  const rebateHeading = `${ids}-rebate`
  const today = localToday()

  const showCalculator = savingsResults.length > 0 || savingsLoading
  const showRebates = savingsResults.length > 0 && !savingsLoading && savingsInput > 0

  // RoDTEP is an Indian export rebate on its own line. It is never netted against a destination's import duty.
  const meis = schemes.find(s => s.name === 'MEIS')
  const rodtepRebate = rodtepLine !== 'loading' && rodtepLine.kind === 'rate' ? savingsInput * (rodtepLine.rate / 100) : null

  const rowStyle = (first: boolean): React.CSSProperties => ({
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: ds.spacing.sm,
    padding: `${ds.spacing.sm} 0`,
    borderTop: first ? 'none' : `1px solid ${ds.colors.divider}`,
  })

  return (
    <>
      {showCalculator && (
        <Section headingId={calcHeading}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: ds.spacing.md, marginBottom: ds.spacing.md }}>
            <div>
              <ScreenHeading level={2} id={calcHeading} style={h2Style}>Landed cost and margin calculator</ScreenHeading>
              <p style={{ ...label, margin: `${ds.spacing.xs} 0 0` }}>
                Full cost of exporting - duty, savings and government rebates
              </p>
            </div>
            {totalSavings > 0 && !savingsLoading && (
              <div>
                <div style={label}>Total savings</div>
                <div style={{ fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
                  <Money amount={totalSavings} currency="INR" />
                </div>
              </div>
            )}
          </div>

          {selectedHsCode ? (
            <div style={{ marginBottom: ds.spacing.md }}>
              <p style={{ ...body, margin: 0 }}>
                HS code <span className="ds-id">{selectedHsCode}</span>{selectedHsProductName ? ` - ${selectedHsProductName}` : ''}
              </p>
              <p style={{ ...label, margin: 0 }}>Rates shown for this product.</p>
            </div>
          ) : (
            <Banner kind="warn" text="Tip: Select a specific product in My Checklist to see HS-code-accurate duty rates." />
          )}

          <div style={{ marginBottom: ds.spacing.md }}>
            <div style={{ maxWidth: 240 }}>
              <TextField
                id={valueId}
                label="Shipment value (INR)"
                type="number"
                inputMode="decimal"
                className="ds-num"
                value={savingsInput}
                onChange={e => onSavingsInput(Number(e.target.value) || 0)}
              />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.xs, marginTop: ds.spacing.sm }}>
              {PRESETS.map(v => {
                const selected = savingsInput === v
                return (
                  <Button
                    key={v}
                    size="sm"
                    variant={selected ? 'secondary' : 'ghost'}
                    aria-pressed={selected}
                    leftIcon={selected ? <DsIcon icon={Check} size={16} /> : undefined}
                    onClick={() => onSavingsInput(v)}
                  >
                    {formatMoneyCompact(v, 'INR', { maximumFractionDigits: 0 })}
                  </Button>
                )
              })}
            </div>
          </div>

          {savingsLoading ? (
            <StateLoading rows={3} />
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {/* India origin duty - shown when an HS code is selected */}
              {indiaRate !== null && selectedHsCode && (
                <li style={rowStyle(true)}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm }}>
                    <CountryChip code="IN" name="India" />
                    <div>
                      <div style={strong}>India (origin) import duty</div>
                      <div style={label}>
                        {indiaRate > 0
                          ? `${indiaRate}% MFN - duty drawback claimable on imported inputs`
                          : 'Nil duty - product is fully exempt in India'}
                      </div>
                    </div>
                  </div>
                  <div>
                    <div style={strong}><Num>{indiaRate}%</Num></div>
                    <div style={label}>HS {selectedHsCode}</div>
                  </div>
                </li>
              )}

              {savingsResults.map((s, i) => {
                const fta = agreementMap[s.country]
                const inForce = fta?.status === 'Active'
                const saving = savingFor(s)
                const tool = tariffToolFor(s.country)
                const note = schemeNoteFor(s.country, selectedHsCode ?? undefined, today)
                const first = i === 0 && !(indiaRate !== null && selectedHsCode)
                return (
                  <li key={s.country} style={rowStyle(first)}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm }}>
                      <CountryChip code={s.country} name={countries[s.country]?.name} />
                      <div>
                        <div style={strong}>
                          {inForce ? (s.agreement || fta?.name) : (countries[s.country]?.name ?? s.country)}
                        </div>
                        <div style={label}>
                          {!inForce
                            ? "No FTA in force with this destination; the importing country's standard (MFN) duty applies."
                            : !fta?.preferential_tariff
                              ? `In force; the preferential rate depends on the HS line. Check the partner's official tariff tool: ${tool.name}`
                              : saving == null
                                ? s.check_note
                                : `MFN ${s.mfn_rate}% to preferential ${s.preferential_rate}% (indicative: the preferential rate is not yet from a published schedule)`}
                        </div>
                        <div style={label}>
                          {s.mfnSource ? (
                            `Import duty (MFN) ${s.mfn_rate}% from ${s.mfnSource}: ${formatMoney(s.mfn_duty, 'INR')}`
                          ) : (
                            <>
                              {selectedHsCode ? `No tariff rate on file for HS ${selectedHsCode}: check ` : 'Needs your HS code: check '}
                              <a href={tool.url} target="_blank" rel="noopener noreferrer" style={linkStyle}>{tool.name}</a>
                            </>
                          )}
                        </div>
                        {note && <div style={{ ...label, color: ds.colors.status.needs.text }}>{note}</div>}
                      </div>
                    </div>
                    {saving != null && (
                      <div>
                        <div style={strong}><Money amount={saving} currency="INR" /></div>
                        <div style={label}>saved per shipment</div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          <FootNote>
            Rates are indicative. Actual preferential tariffs depend on HS code and Rules of Origin compliance. Ensure Certificate of Origin is filed correctly to claim benefits.
          </FootNote>
        </Section>
      )}

      {showRebates && (
        <Section headingId={rebateHeading}>
          <ScreenHeading level={2} id={rebateHeading} style={h2Style}>Government export rebates (estimated)</ScreenHeading>
          <ScreenHeading level={3} style={{ ...strong, margin: `${ds.spacing.md} 0 ${ds.spacing.sm}` }}>RoDTEP and export rebates</ScreenHeading>

          <dl style={{ margin: 0 }}>
            <div style={rowStyle(true)}>
              <dt style={{ ...body, color: ds.colors.textMuted }}>Country</dt>
              <dd style={{ ...strong, margin: 0 }}>All export markets</dd>
            </div>

            <div style={rowStyle(false)}>
              <div>
                <dt style={{ ...body, color: ds.colors.textMuted }}>
                  {rodtepLine !== 'loading' && rodtepLine.kind === 'rate' ? `RoDTEP rebate (${rodtepLine.rate}% of FOB)` : 'RoDTEP rebate'}
                </dt>
                <dd style={{ ...label, margin: 0 }}>
                  {rodtepLine === 'loading'
                    ? 'Looking up the RoDTEP rate…'
                    : rodtepLine.kind === 'none'
                      ? rodtepLine.text
                      : `Source: DGFT Appendix 4R, continued to 31 Dec 2026 by Notification 41/2026-27.${rodtepLine.estimated ? ` Estimated from the nearest tariff item ${rodtepLine.matchedHs}: confirm the exact 8-digit ITC-HS code before filing.` : ''}`}
                </dd>
              </div>
              {rodtepRebate !== null && (
                <dd style={{ ...strong, margin: 0 }}><Money amount={rodtepRebate} currency="INR" /></dd>
              )}
            </div>

            {meis?.replacedBy && meis.replacedOn && meis.source && (
              <div style={rowStyle(false)}>
                <div>
                  <dt style={{ ...body, color: ds.colors.textMuted }}>
                    {`MEIS: replaced by ${meis.replacedBy} from ${formatDate(meis.replacedOn)}`}
                  </dt>
                  <dd style={{ ...label, margin: 0 }}>
                    Source:{' '}
                    {[meis.source, meis.supportingSource].filter((s): s is SchemeSource => !!s).map((s, i) => (
                      <span key={s.url}>
                        {i > 0 ? '; ' : ''}
                        <a href={s.url} target="_blank" rel="noopener noreferrer" style={linkStyle}>{s.title.split(':')[0]}</a>
                      </span>
                    ))}
                  </dd>
                </div>
              </div>
            )}

            <div style={rowStyle(false)}>
              <dt style={{ ...body, color: ds.colors.textMuted }}>RoSCTL: check current rates on the DGFT portal</dt>
              <dd style={{ ...body, margin: 0 }}>
                <a href="https://www.dgft.gov.in" target="_blank" rel="noopener noreferrer" style={linkStyle}>Check DGFT portal</a>
              </dd>
            </div>

            <div style={rowStyle(false)}>
              <dt style={{ ...body, color: ds.colors.textMuted }}>Export value entered</dt>
              <dd style={{ ...strong, margin: 0 }}><Money amount={savingsInput} currency="INR" /></dd>
            </div>
          </dl>

          <FootNote>
            RoDTEP rate sourced from DGFT Appendix 4R (Notification No. 32, wef 10.10.2024), as notified. Ch 25+ exports with a let-export date 23 Feb – 22 Mar 2026 get half (Notification 60/2025-26, withdrawn from 23 Mar by 66/2025-26). Verify at DGFT FTP portal for your exact 8-digit ITC-HS code.
          </FootNote>
        </Section>
      )}
    </>
  )
}
