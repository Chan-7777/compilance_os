// ============================================================================
// Checks stage body (Phase 4, plan 04-07, SHIP-02, D-05, HR-12)
//
// Two tools as panels: the pre-shipment compliance gate and the HS code check,
// with the CBAM notice for a destination that has CBAM in force. The gate keeps
// every check line, the blocking reasons and the CoO worksheet download. After
// a reload only the stored status is known: the page says what is stored and
// never invents reasons (Q1, T-04-20). Past Customs the gate is not offered
// again (FIX-08, T-04-21). The handlers live in Shipments.tsx; this file only
// shows their state. Zero-token: ds tokens, DsIcon, Badge, Num only.
// ============================================================================

import type { ReactNode } from 'react'
import {
  CircleCheck, CircleX, Clock, FileText, Ban, Minus, Play, TriangleAlert, type LucideIcon,
} from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { Num } from '@/components/ds/Num'
import { ReadOnlyNote } from '@/components/ds/plan'
import type { Tone } from '@/components/ds/status-tone'
import { EmbeddedScope } from '@/components/ds/embedded'
import { GateStamp } from '@/components/GateStamp'
import { ContractReview } from '@/components/views/ContractReview'
import { EUCompliance } from '@/components/views/EUCompliance'
import { FTASchemes } from '@/components/views/FTASchemes'
import { LabelValidator } from '@/components/views/LabelValidator'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { CBAM_LEVY_BASIS } from '@/data/cbam-price'
import { NO_VALUE } from '@/lib/glyphs'
import { formatMoney } from '@/lib/money'
import { productDescriptionFor } from '@/lib/shipment-facts'
import { isBeforeCustoms } from '@/lib/shipment-stage'
import { useShipmentPageContext } from './page-context'
import { ToolPanel } from './ToolPanel'
import type { ShipmentTools } from './tools'
import type { HSMismatchResult } from '@/lib/api'
import type { CompanyProfile, CountryCode, GateCheckResult, GateStatus, ProductCode, Shipment } from '@/types'

export interface ChecksStageProps {
  shipment: Shipment
  companyProfile: CompanyProfile
  /** Absent where the page is shown without its tools. */
  tools?: ShipmentTools
  /** Checks is the current stage: Run compliance check is then the page's one primary. */
  current: boolean
  toolOpen: (id: string) => boolean
  onToggleTool: (id: string, open: boolean) => void
}

/**
 * The one Checks line, shared by the collapsed stage summary and the gate panel's result line.
 * After a reload only the stored status is known (Q1, Q11): it says what is stored and never
 * invents reasons.
 */
// A small pure helper that stage-summary.ts reads; kept here so the stored-gate wording lives with the panel.
// eslint-disable-next-line react-refresh/only-export-components
export function checksLine(
  shipment: Pick<Shipment, 'gateStatus' | 'status' | 'shippingBillNo'>,
  gateResult?: Pick<GateCheckResult, 'gate_status'>,
): string {
  const before = isBeforeCustoms(shipment)
  if (before && gateResult) {
    if (gateResult.gate_status === 'approved') return 'Gate approved.'
    if (gateResult.gate_status === 'blocked') return 'Gate blocked. Open to see why.'
    return 'Gate pending. Open to see the checks.'
  }
  if (shipment.gateStatus === 'approved') return 'Gate approved.'
  if (shipment.gateStatus === 'blocked') {
    return before ? 'Gate blocked. Run the check again to see why.' : 'Gate blocked. Reasons were not saved.'
  }
  return before ? 'Compliance check not run yet.' : 'Compliance check was not run before Customs.'
}

type Mark = 'done' | 'needs' | 'breach' | 'muted'

const MARK_COLOR: Record<Mark, string> = {
  done: ds.colors.status.done.text,
  needs: ds.colors.status.needs.mark,
  breach: ds.colors.status.breach.mark,
  muted: ds.colors.textMuted,
}

function CheckLine({
  icon, mark, title, tint, action, children,
}: { icon: LucideIcon; mark: Mark; title: string; tint?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm, padding: ds.spacing.sm,
        borderRadius: ds.radius.base, background: tint ?? ds.colors.surfaceMuted,
      }}
    >
      <span style={{ display: 'inline-flex', color: MARK_COLOR[mark], paddingTop: ds.spacing.xs }}>
        <DsIcon icon={icon} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong style={{ fontWeight: ds.fontWeight.strong }}>{title}</strong>
        {children}
      </div>
      {action}
    </div>
  )
}

function Sub({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <div style={{ fontSize: ds.fontSize.caption, color: color ?? ds.colors.textMuted, overflowWrap: 'anywhere' }}>
      {children}
    </div>
  )
}

const GATE_WORD: Record<GateStatus, string> = { approved: 'Approved', blocked: 'Blocked', pending: 'Pending' }
const GATE_TONE: Record<GateStatus, Tone> = { approved: 'success', blocked: 'danger', pending: 'warning' }

function GateResultView({ gate, shipment, companyProfile }: {
  gate: GateCheckResult
  shipment: Shipment
  companyProfile: CompanyProfile
}) {
  const fta = gate.fta_eligibility
  const sanctions = gate.sanctions_check
  const checklist = gate.checklist_progress
  return (
    <div style={{ display: 'grid', gap: ds.spacing.sm }}>
      {/* The result and its stamp */}
      <div
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: ds.spacing.md, padding: ds.spacing.md,
          borderRadius: ds.radius.base,
          background: gate.gate_status === 'approved' ? ds.colors.status.done.banner
            : gate.gate_status === 'blocked' ? ds.colors.status.breach.banner : ds.colors.status.needs.banner,
          border: `1px solid ${gate.gate_status === 'approved' ? ds.colors.status.done.border
            : gate.gate_status === 'blocked' ? ds.colors.status.breach.border : ds.colors.status.needs.border}`,
        }}
      >
        <div>
          <div style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted, marginBottom: ds.spacing.xs }}>
            Gate result
          </div>
          <Badge variant={GATE_TONE[gate.gate_status]}>{GATE_WORD[gate.gate_status]}</Badge>
        </div>
        <GateStamp
          status={gate.gate_status === 'approved' ? 'approved' : gate.gate_status === 'blocked' ? 'blocked' : 'conditional'}
          date={new Date().toISOString()}
          companyName={companyProfile.name}
        />
      </div>

      <CheckLine icon={gate.hs_validation?.valid ? CircleCheck : CircleX} mark={gate.hs_validation?.valid ? 'done' : 'breach'} title="HS code validation">
        <Sub>{gate.hs_validation?.description || NO_VALUE}</Sub>
      </CheckLine>

      <CheckLine icon={fta?.eligible ? CircleCheck : TriangleAlert} mark={fta?.eligible ? 'done' : 'needs'} title="FTA eligibility">
        {fta?.in_force ? (
          <Sub>
            {fta.agreement}
            {fta.mfn_rate != null && fta.preferential_rate != null
              ? ` — MFN: ${fta.mfn_rate}% → Pref: ${fta.preferential_rate}%`
              : ''}
          </Sub>
        ) : (
          <Sub>No FTA in force</Sub>
        )}
        {fta?.saving_note && <Sub>{fta.saving_note}</Sub>}
        {fta?.scheme_note && <Sub color={ds.colors.status.needs.text}>{fta.scheme_note}</Sub>}
      </CheckLine>

      {(fta?.potential_savings ?? 0) > 0 && (
        <div
          style={{
            padding: ds.spacing.sm, borderRadius: ds.radius.base, textAlign: 'center',
            background: ds.colors.status.done.banner, border: `1px solid ${ds.colors.status.done.border}`,
            color: ds.colors.status.done.text, fontWeight: ds.fontWeight.strong,
          }}
        >
          {`Potential savings: ${formatMoney(fta.potential_savings ?? 0, shipment.valueCurrency)}`}
        </div>
      )}

      <CheckLine
        icon={gate.coo_requirement?.required ? FileText : Minus}
        mark={gate.coo_requirement?.required ? 'done' : 'muted'}
        title="Certificate of origin"
      >
        <Sub>
          {gate.coo_requirement?.required
            ? `Required — ${gate.coo_requirement.issuing_authority} (${gate.coo_requirement.document_type})`
            : 'Not required'}
        </Sub>
        {/* 04-08: the worksheet is a tool of the Documents stage now. */}
        {gate.coo_requirement?.required && <Sub>The CoO application worksheet is under Documents.</Sub>}
      </CheckLine>

      <CheckLine icon={gate.rules_of_origin?.applicable ? CircleCheck : Minus} mark={gate.rules_of_origin?.applicable ? 'done' : 'muted'} title="Rules of origin">
        <Sub>{gate.rules_of_origin?.rule_text || NO_VALUE}</Sub>
      </CheckLine>

      {sanctions && (
        <CheckLine
          icon={sanctions.risk_level === 'block' ? Ban : sanctions.risk_level === 'flag' ? TriangleAlert : CircleCheck}
          mark={sanctions.risk_level === 'block' ? 'breach' : sanctions.risk_level === 'flag' ? 'needs' : 'done'}
          title="OFAC sanctions screen"
          tint={sanctions.risk_level === 'block' ? ds.colors.status.breach.banner
            : sanctions.risk_level === 'flag' ? ds.colors.status.needs.banner : undefined}
        >
          <Sub>
            {sanctions.risk_level === 'clear'
              ? `"${sanctions.query_name}" — No match on SDN list`
              : sanctions.risk_level === 'flag'
                ? `Possible match: ${sanctions.matches[0]?.name} [${sanctions.matches[0]?.program}] — verify before proceeding`
                : `Blocked: matches "${sanctions.matches[0]?.name}" [${sanctions.matches[0]?.program}]`}
          </Sub>
        </CheckLine>
      )}

      {gate.cbam_scope?.applies && (
        <div
          style={{
            padding: ds.spacing.sm, borderRadius: ds.radius.base,
            background: ds.colors.status.info.bg, border: `1px solid ${ds.colors.status.info.border}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, flexWrap: 'wrap' }}>
            <strong style={{ fontWeight: ds.fontWeight.strong }}>{`EU CBAM required — ${gate.cbam_scope.sector}`}</strong>
            {gate.cbam_scope.emissions_formatted && <Badge variant="success-soft">{gate.cbam_scope.emissions_formatted}</Badge>}
            {gate.cbam_scope.estimated_levy_eur !== undefined && (
              <Badge variant="warning-soft">{`≈ ${formatMoney(gate.cbam_scope.estimated_levy_eur, 'EUR', { maximumFractionDigits: 0 })} CBAM levy`}</Badge>
            )}
          </div>
          {gate.cbam_scope.estimated_levy_eur !== undefined && <Sub>{CBAM_LEVY_BASIS.label}</Sub>}
          <Sub color={ds.colors.status.info.text}>Non-compliance: penalty up to 3× carbon price per tCO₂e.</Sub>
        </div>
      )}

      <CheckLine
        icon={(checklist?.completion_percentage ?? 0) >= 100 ? CircleCheck : Clock}
        mark={(checklist?.completion_percentage ?? 0) >= 100 ? 'done' : 'needs'}
        title="Checklist completion"
      >
        <Sub>
          {checklist?.completed_items}/{checklist?.total_items} items ({checklist?.completion_percentage}%)
          {checklist?.critical_pending > 0 && (
            <span style={{ color: ds.colors.status.breach.text }}>{` — ${checklist.critical_pending} critical pending`}</span>
          )}
        </Sub>
      </CheckLine>

      {gate.blocking_reasons && gate.blocking_reasons.length > 0 && (
        <div
          style={{
            padding: ds.spacing.sm, borderRadius: ds.radius.base,
            background: ds.colors.status.breach.banner, border: `1px solid ${ds.colors.status.breach.border}`,
            color: ds.colors.status.breach.text,
          }}
        >
          <strong style={{ fontWeight: ds.fontWeight.strong }}>Blocking reasons:</strong>
          <ul style={{ margin: `${ds.spacing.xs} 0 0`, paddingLeft: ds.spacing.md }}>
            {gate.blocking_reasons.map((reason: string, i: number) => <li key={i}>{reason}</li>)}
          </ul>
        </div>
      )}
    </div>
  )
}

function gateBadge(shipment: Shipment, gate: GateCheckResult | undefined): ReactNode {
  const status: GateStatus | undefined = isBeforeCustoms(shipment) && gate ? gate.gate_status : shipment.gateStatus
  if (!status) return null
  return <Badge variant={GATE_TONE[status]}>{GATE_WORD[status]}</Badge>
}

function GateBody({ shipment, companyProfile, tools, current }: {
  shipment: Shipment
  companyProfile: CompanyProfile
  tools: ShipmentTools
  current: boolean
}) {
  const { gate } = tools
  if (!gate.canRun) {
    // Past Customs the stored result stands and the gate is not run again.
    const stored = shipment.gateStatus
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
        {stored === 'approved' || stored === 'blocked' ? (
          <div style={{ fontWeight: ds.fontWeight.strong }}>{`Gate status on file: ${GATE_WORD[stored]}`}</div>
        ) : (
          <div style={{ fontWeight: ds.fontWeight.strong }}>Compliance check was not run before Customs.</div>
        )}
        {stored === 'blocked' && <div>The stored result stands. The reasons were not saved.</div>}
        <Sub>Past Customs: the gate check is not run again.</Sub>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <Button
          variant={current ? 'primary' : 'secondary'}
          write
          loading={gate.loading}
          leftIcon={<DsIcon icon={Play} />}
          onClick={gate.run}
        >
          Run compliance check
        </Button>
        <ReadOnlyNote />
      </div>
      {gate.result ? (
        <GateResultView gate={gate.result} shipment={shipment} companyProfile={companyProfile} />
      ) : (
        <Sub>{shipment.gateStatus === 'approved' || shipment.gateStatus === 'blocked'
          ? 'Only the stored status is kept. Run the check to see every line.'
          : 'Run the check to see every line.'}
        </Sub>
      )}
    </div>
  )
}

const RISK_TONE = { high: 'danger', medium: 'warning', low: 'neutral' } as const

function HsCheckBody({ shipment, tools }: { shipment: Shipment; tools: ShipmentTools }) {
  const { hsMismatch, facts } = tools
  // True only once the invoice was looked up and nothing describes the product.
  const noDescription = !!shipment.hsCode && facts !== undefined && productDescriptionFor(shipment, facts) === null
  const r: HSMismatchResult | undefined = hsMismatch.result
  const tone: Tone = r ? (r.risk === 'high' || r.risk === 'medium' || r.risk === 'low' ? RISK_TONE[r.risk] : 'success') : 'neutral'
  const look = tone === 'danger' ? ds.colors.status.breach
    : tone === 'warning' ? ds.colors.status.needs
      : tone === 'success' ? ds.colors.status.done : ds.colors.status.info
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <Button
          variant="ghost"
          size="sm"
          onClick={hsMismatch.check}
          disabled={hsMismatch.loading || noDescription}
        >
          {hsMismatch.loading ? 'Analysing…' : r ? 'Re-check' : 'Check HS code'}
        </Button>
        <Sub>AI-powered CESTAT analysis</Sub>
      </div>

      {noDescription && <Sub>Add a product description on the shipment's invoice to run this check.</Sub>}

      {hsMismatch.failed && (
        <Banner kind="error" text="This check is unavailable right now." onRetry={hsMismatch.check} retryLabel="Retry HS code check" />
      )}

      {hsMismatch.loading && <Sub>Consulting CESTAT classification database…</Sub>}

      {r && (
        <div style={{ display: 'grid', gap: ds.spacing.sm }}>
          <div style={{ padding: ds.spacing.sm, borderRadius: ds.radius.base, background: look.bg, border: `1px solid ${look.border}`, color: look.text }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, flexWrap: 'wrap' }}>
              <strong style={{ fontWeight: ds.fontWeight.strong }}>
                {r.mismatch ? `Mismatch — ${r.risk} risk` : 'Code looks correct'}
              </strong>
              <span style={{ marginLeft: 'auto', fontSize: ds.fontSize.caption }}>{`${r.confidence}% confidence`}</span>
            </div>
            <div style={{ marginTop: ds.spacing.xs }}>{r.summary}</div>
          </div>

          <Sub><strong style={{ fontWeight: ds.fontWeight.strong }}>Declared:</strong> <Num>{r.currentCode.code}</Num> — {r.currentCode.description}</Sub>

          {r.findings.length > 0 && (
            <div>
              {r.findings.map((f, i) => (
                <div key={i} style={{ display: 'flex', gap: ds.spacing.sm, padding: `${ds.spacing.xs} 0` }}>
                  <span style={{ color: look.text, flexShrink: 0 }}>→</span>
                  <span>{f}</span>
                </div>
              ))}
            </div>
          )}

          {r.suggestedCodes.length > 0 && (
            <div>
              <div style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted, marginBottom: ds.spacing.xs }}>
                Suggested codes
              </div>
              {r.suggestedCodes.map((sc, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex', gap: ds.spacing.sm, alignItems: 'flex-start', padding: `${ds.spacing.xs} 0`,
                    borderBottom: `1px solid ${ds.colors.divider}`,
                  }}
                >
                  <span className="ds-id" style={{ flexShrink: 0 }}>{sc.code}</span>
                  <div>
                    <div>{sc.description}</div>
                    <Sub>{sc.reason}</Sub>
                  </div>
                </div>
              ))}
            </div>
          )}

          {r.mismatch && r.penaltyRisk && (
            <div
              style={{
                padding: ds.spacing.sm, borderRadius: ds.radius.base, background: ds.colors.status.breach.banner,
                color: ds.colors.status.breach.text,
              }}
            >
              <strong style={{ fontWeight: ds.fontWeight.strong }}>Penalty risk:</strong> {r.penaltyRisk}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function hsLine(shipment: Shipment, tools: ShipmentTools): string {
  const { hsMismatch, facts } = tools
  if (hsMismatch.loading) return 'Analysing…'
  if (hsMismatch.failed) return 'Could not check.'
  if (hsMismatch.result) return hsMismatch.result.mismatch ? 'Possible mismatch' : 'No mismatch found'
  return facts !== undefined && productDescriptionFor(shipment, facts) === null
    ? 'Needs a product description on the invoice'
    : 'Not checked yet'
}

/** The gate's FTA eligibility line when the gate ran this visit, else what the panel has not done yet. */
function ftaLine(gate: GateCheckResult | undefined): string {
  const fta = gate?.fta_eligibility
  if (!fta) return 'Not checked yet'
  if (!fta.in_force) return 'No FTA in force'
  const rates = fta.mfn_rate != null && fta.preferential_rate != null
    ? ` - MFN ${fta.mfn_rate}%, preferential ${fta.preferential_rate}%`
    : ''
  return `${fta.agreement}${rates}`
}

/**
 * The score the Label checker saved for this shipment, read from the key the screen itself writes
 * (label_validation_{id}, this browser only). A missing, damaged or foreign value reads as not checked.
 */
function labelLine(shipmentId: string): string {
  try {
    const raw = localStorage.getItem(`label_validation_${shipmentId}`)
    if (!raw) return 'Not checked yet'
    const saved = JSON.parse(raw) as { score?: unknown }
    return typeof saved.score === 'number' && Number.isFinite(saved.score)
      ? `Label score ${saved.score}%, saved in this browser`
      : 'Not checked yet'
  } catch {
    return 'Not checked yet'
  }
}

const CBAM_ACTIVE_LINE = 'This destination has active CBAM requirements.'
const CBAM_NONE_LINE = 'No CBAM requirement for this destination.'
const CBAM_EU_ONLY = 'CBAM and EU rules apply to EU destinations only.'

export function ChecksStage({ shipment, companyProfile, tools, current, toolOpen, onToggleTool }: ChecksStageProps) {
  const country = REGULATORY_DB[shipment.country as CountryCode]
  const cbamActive = !!country?.cbam?.active
  const productLabel = PRODUCT_CATEGORIES.find((p) => p.id === shipment.product)?.label ?? shipment.product
  const { ftaMeta } = useShipmentPageContext()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      {country?.cbam?.active && (
        <Banner kind="info" text="CBAM notice: This destination has active CBAM requirements. Ensure carbon emissions data is prepared." />
      )}
      {tools && (
        <>
          <ToolPanel
            id="gate"
            name="compliance gate"
            title="Pre-shipment compliance gate"
            result={checksLine(shipment, tools.gate.result)}
            badge={gateBadge(shipment, tools.gate.result)}
            open={toolOpen('gate')}
            onToggle={() => onToggleTool('gate', !toolOpen('gate'))}
          >
            <GateBody shipment={shipment} companyProfile={companyProfile} tools={tools} current={current} />
          </ToolPanel>
          {shipment.hsCode && (
            <ToolPanel
              id="hs-check"
              name="HS code check"
              title="HS code check"
              result={hsLine(shipment, tools)}
              open={toolOpen('hs-check')}
              onToggle={() => onToggleTool('hs-check', !toolOpen('hs-check'))}
            >
              <HsCheckBody shipment={shipment} tools={tools} />
            </ToolPanel>
          )}
          {/* 04-09: the check screens open here, filled from the shipment, with no page frame of their own. */}
          <ToolPanel
            id="fta-eligibility"
            feature="fta"
            name="FTA eligibility"
            title="FTA eligibility"
            result={ftaLine(tools.gate.result)}
            open={toolOpen('fta-eligibility')}
            onToggle={() => onToggleTool('fta-eligibility', !toolOpen('fta-eligibility'))}
          >
            <EmbeddedScope>
              <FTASchemes
                selectedCountries={[shipment.country as CountryCode]}
                selectedProduct={shipment.product as ProductCode}
                selectedHsCode={shipment.hsCode ?? null}
                selectedHsProductName={productLabel}
                ftaMeta={ftaMeta}
              />
            </EmbeddedScope>
          </ToolPanel>
          <ToolPanel
            id="contract-review"
            feature="contract-review"
            name="contract review"
            title="Contract review"
            result="Not reviewed yet"
            open={toolOpen('contract-review')}
            onToggle={() => onToggleTool('contract-review', !toolOpen('contract-review'))}
          >
            <EmbeddedScope>
              <ContractReview selectedProduct={shipment.product} selectedCountries={[country?.name ?? shipment.country]} />
            </EmbeddedScope>
          </ToolPanel>
          <ToolPanel
            id="cbam-eu"
            feature="eu-compliance"
            name="CBAM and EU rules"
            title="CBAM and EU rules"
            result={cbamActive ? CBAM_ACTIVE_LINE : CBAM_NONE_LINE}
            open={toolOpen('cbam-eu')}
            onToggle={() => onToggleTool('cbam-eu', !toolOpen('cbam-eu'))}
          >
            {cbamActive ? (
              <EmbeddedScope>
                <EUCompliance
                  companyProfile={companyProfile}
                  selectedProduct={productLabel}
                  selectedCountries={[shipment.country as CountryCode]}
                  shipments={[shipment]}
                />
              </EmbeddedScope>
            ) : (
              <div>{CBAM_EU_ONLY}</div>
            )}
          </ToolPanel>
          <ToolPanel
            id="label-check"
            feature="label-validator"
            name="label check"
            title="Label check"
            result={labelLine(shipment.id)}
            open={toolOpen('label-check')}
            onToggle={() => onToggleTool('label-check', !toolOpen('label-check'))}
          >
            <EmbeddedScope>
              <LabelValidator
                selectedProduct={shipment.product}
                selectedCountries={[shipment.country as CountryCode]}
                shipments={[{ id: shipment.id, name: shipment.name, country: shipment.country }]}
                initialLinkedShipmentId={shipment.id}
              />
            </EmbeddedScope>
          </ToolPanel>
        </>
      )}
    </div>
  )
}
