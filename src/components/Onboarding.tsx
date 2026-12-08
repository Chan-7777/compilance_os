// ============================================================================
// Onboarding — setup flow shown to first-time users. Step 1 picks the account role
// (D-12): exporters get steps 2-6, a CA or CHA gets firm name and number, 'both' gets all.
// Step 1: Who are you? (role)
// Step 2: Company profile (name, designation, city, whatsapp, turnover, years)
// Step 3: What do you trade? (product + HS code)
// Step 4: Which markets?
// Step 5: Compliance self-assessment
// Step 6: Export credentials (IEC + GSTIN)
// ============================================================================

import { useState, useRef, useEffect } from 'react'
import { useMobile } from '@/hooks/useMobile'
import { ds } from '@theme/ds'
import { ArrowLeftRight, ArrowRight, Briefcase } from 'lucide-react'
import { CountryChip } from '@/components/ds/Chip'
import { Button } from '@/components/ds/Button'
import { Dialog } from '@/components/ds/Dialog'
import { TextField, SelectField } from '@/components/ds/Field'
import { OptionCard } from '@/components/ds/OptionCard'
import { ProgressBar } from '@/components/ds/ProgressBar'
import { DsIcon } from '@/components/ds/icons'
import type { CountryCode } from '@/types'
import { searchHSProducts } from '@/data/hs-product-db'
import { fetchHSLookup } from '@/lib/api'
import type { HSLookupResult } from '@/lib/api'
import type { AccountRole } from '@/hooks/useAccountRole'
import { ACCOUNT_ROLES, MEMBERSHIP_LABEL, MEMBERSHIP_NOTE } from '@/components/account-roles'

export type TradeRole = 'exporter' | 'importer' | 'both'

export interface OnboardingDetails {
  accountRole?: AccountRole
  caMembershipNo?: string | null
  tradeRole?: TradeRole
  iec?: string
  gstin?: string
  name?: string
  designation?: string
  city?: string
  whatsapp?: string
  turnoverRange?: string
  yearsExporting?: string
  knownRegulations?: string[]
  complianceConfidence?: number
  pastComplianceIssues?: string[]
  painPoints?: string[]
}

interface OnboardingProps {
  onComplete: (
    product: string,
    countries: CountryCode[],
    companyDetails?: OnboardingDetails,
    hsCode?: string,
    hsProductName?: string
  ) => void
}

const PRODUCTS = [
  { id: 'food', label: 'Food & Agriculture', hint: 'Grains, spices, processed food' },
  { id: 'textiles', label: 'Textiles & Apparel', hint: 'Fabric, garments, yarn' },
  { id: 'chemicals', label: 'Chemicals & Fertilizers', hint: 'Industrial chemicals, dyes' },
  { id: 'electronics', label: 'Electronics & Electricals', hint: 'Consumer electronics, cables' },
  { id: 'steel', label: 'Steel & Iron Products', hint: 'Rolled steel, pipes, structural' },
  { id: 'pharma', label: 'Pharmaceuticals', hint: 'Medicines, APIs, medical devices' },
  { id: 'automotive', label: 'Automotive & Parts', hint: 'Vehicles, spare parts' },
  { id: 'machinery', label: 'Machinery & Equipment', hint: 'Industrial machinery, tools' },
  { id: 'general', label: 'Other / General', hint: 'Handicrafts, gems, leather' },
]

const MARKETS = [
  { code: 'EU' as CountryCode, name: 'European Union', note: 'CBAM + EUDR rules' },
  { code: 'US' as CountryCode, name: 'United States', note: 'Large volume market' },
  { code: 'UK' as CountryCode, name: 'United Kingdom', note: 'Post-Brexit ruleset' },
  { code: 'UAE' as CountryCode, name: 'UAE / GCC', note: 'CEPA with India' },
  { code: 'Japan' as CountryCode, name: 'Japan', note: 'IJCEPA with India' },
  { code: 'Australia' as CountryCode, name: 'Australia', note: 'ECTA with India' },
]

const ROLE_ICONS = { exporter: ArrowRight, ca: Briefcase, both: ArrowLeftRight }

type StepId = 'role' | 'company' | 'product' | 'markets' | 'assessment' | 'credentials' | 'firm' | 'membership'

const EXPORTER_STEPS: readonly StepId[] = ['role', 'company', 'product', 'markets', 'assessment', 'credentials']
const STEPS: Record<AccountRole, readonly StepId[]> = {
  exporter: EXPORTER_STEPS,
  ca: ['role', 'firm', 'membership'],
  both: [...EXPORTER_STEPS, 'membership'],
}

const STEP_TITLES: Record<StepId, string> = {
  role: 'Welcome to ComplianceOS',
  company: 'About your company',
  product: 'What do you trade?',
  markets: 'Which markets do you target?',
  assessment: 'Your compliance situation',
  credentials: 'Your export credentials',
  firm: 'About your firm',
  membership: 'Your professional number',
}

const TURNOVER_OPTIONS = ['< ₹1 Crore', '₹1–5 Crore', '₹5–25 Crore', '₹25–100 Crore', '₹100 Crore+']
const YEARS_OPTIONS = ['Less than 1 year', '1–3 years', '3–10 years', '10+ years']

const KNOWN_REGULATIONS = [
  'CBAM (Carbon Tax)', 'EUDR (Deforestation)', 'REACH / Chemicals',
  'UFLPA (Forced Labour)', 'FDA FSMA', 'Rules of Origin (FTA)',
  'None — I am not sure',
]

const PAST_ISSUES = [
  'Shipment detained', 'Order cancelled', 'Penalty / fine paid',
  'Bank rejected financing', 'No problem so far',
]

const PAIN_POINTS = [
  'Fear of shipment seizure',
  'Buyer demanding docs I don\'t have',
  'Not knowing which FTA tariff I qualify for',
  'Capital locked for too long',
  'Don\'t know where to start',
  'Lack of CA / advisor who understands export compliance',
]

const DESIGNATIONS = [
  'Owner / Proprietor', 'Export Manager', 'CFO / Finance Head',
  'Compliance Officer', 'Director', 'Other',
]

// Multi-select toggle (step 5). Selected = 2px dark border like OptionCard, so a
// selection never reads as an action.
function ToggleChip({ selected, onToggle, children }: { selected: boolean; onToggle: () => void; children: string }) {
  return (
    <button
      type="button"
      className="ds-tap"
      aria-pressed={selected}
      onClick={onToggle}
      style={{
        padding: selected ? '3px 11px' : '4px 12px',
        margin: `${ds.spacing.xs} ${ds.spacing.xs} ${ds.spacing.xs} 0`,
        borderRadius: ds.radius.base,
        background: ds.colors.surface,
        color: ds.colors.text,
        fontFamily: ds.fontFamily.ui,
        fontSize: ds.fontSize.body,
        fontWeight: selected ? ds.fontWeight.strong : ds.fontWeight.regular,
        cursor: 'pointer',
        border: selected ? `2px solid ${ds.colors.selected}` : `1px solid ${ds.colors.divider}`,
      }}
    >
      {children}
    </button>
  )
}

export function Onboarding({ onComplete }: OnboardingProps) {
  const isMobile = useMobile()
  const [step, setStep] = useState(1)

  // Step 1
  const [role, setRole] = useState<AccountRole | null>(null)
  const steps = STEPS[role ?? 'exporter']
  const stepId = steps[step - 1]
  const [membershipNo, setMembershipNo] = useState('')

  // Step 2
  const [companyName, setCompanyName] = useState('')
  const [designation, setDesignation] = useState('')
  const [city, setCity] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [turnoverRange, setTurnoverRange] = useState('')
  const [yearsExporting, setYearsExporting] = useState('')

  // Step 3
  const [product, setProduct] = useState<string | null>(null)
  const [hsQuery, setHsQuery] = useState('')
  const [hsResults, setHsResults] = useState<HSLookupResult[]>([])
  const [hsLoading, setHsLoading] = useState(false)
  const [selectedHsProduct, setSelectedHsProduct] = useState<HSLookupResult | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Step 4
  const [countries, setCountries] = useState<CountryCode[]>([])

  // Step 5
  const [knownRegulations, setKnownRegulations] = useState<string[]>([])
  const [complianceConfidence, setComplianceConfidence] = useState(3)
  const [pastIssues, setPastIssues] = useState<string[]>([])
  const [painPoints, setPainPoints] = useState<string[]>([])

  // Step 6
  const [iec, setIec] = useState('')
  const [gstin, setGstin] = useState('')

  const toggleCountry = (code: CountryCode) =>
    setCountries(prev => prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code])

  const toggleChip = (arr: string[], setArr: (v: string[]) => void, val: string) =>
    setArr(arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val])

  const canProceed =
    (stepId === 'role' && role !== null) ||
    ((stepId === 'company' || stepId === 'firm') && companyName.trim().length > 1) ||
    (stepId === 'product' && product !== null) ||
    (stepId === 'markets' && countries.length > 0) ||
    stepId === 'assessment' ||
    stepId === 'credentials' ||
    stepId === 'membership'

  const handleHsQueryChange = (q: string) => {
    setHsQuery(q)
    setSelectedHsProduct(null)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (q.trim().length < 2) { setHsResults([]); setHsLoading(false); return }
    const local = searchHSProducts(q, product ?? undefined).map(p => ({
      hsCode: p.hsCode, name: p.name, confidence: 'high' as const, reason: '', source: 'local' as const,
    }))
    setHsResults(local)
    setHsLoading(true)
    debounceRef.current = setTimeout(async () => {
      try {
        const apiResults = await fetchHSLookup(q, product ?? undefined)
        const apiCodes = new Set(apiResults.map(r => r.hsCode))
        setHsResults([...apiResults, ...local.filter(l => !apiCodes.has(l.hsCode))].slice(0, 8))
      } catch {
        // Lookup failed. Keep the local matches already on screen rather than
        // leaving the spinner running forever.
      } finally {
        setHsLoading(false)
      }
    }, 600)
  }

  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current) }, [])

  const handleSelectHsProduct = (p: HSLookupResult) => {
    setSelectedHsProduct(p); setHsQuery(p.name); setHsResults([]); setHsLoading(false)
    if (debounceRef.current) clearTimeout(debounceRef.current)
  }

  const handleFinish = () => {
    if (role === 'ca') {
      onComplete('', [], { accountRole: 'ca', caMembershipNo: membershipNo.trim() || null, name: companyName })
      return
    }
    if (product && countries.length > 0) {
      onComplete(product, countries, {
        accountRole: role ?? undefined,
        ...(role === 'both' && { caMembershipNo: membershipNo.trim() || null }),
        tradeRole: 'exporter',
        iec: iec || undefined,
        gstin: gstin || undefined,
        name: companyName,
        designation: designation || undefined,
        city: city || undefined,
        whatsapp: whatsapp || undefined,
        turnoverRange: turnoverRange || undefined,
        yearsExporting: yearsExporting || undefined,
        knownRegulations: knownRegulations.length > 0 ? knownRegulations : undefined,
        complianceConfidence,
        pastComplianceIssues: pastIssues.length > 0 ? pastIssues : undefined,
        painPoints: painPoints.length > 0 ? painPoints : undefined,
      }, selectedHsProduct?.hsCode, selectedHsProduct?.name)
    }
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  const intro: React.CSSProperties = { margin: `0 0 ${ds.spacing.md}`, color: ds.colors.textMuted, lineHeight: ds.lineHeight.body }
  const heading: React.CSSProperties = { margin: `0 0 ${ds.spacing.sm}`, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted }
  const stack: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }
  const row: React.CSSProperties = { display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: ds.spacing.md }
  const group: React.CSSProperties = { marginBottom: ds.spacing.md }
  const hint: React.CSSProperties = { fontSize: ds.fontSize.caption, color: ds.colors.textMuted }

  const confidenceLabels = ['Not at all', 'Somewhat', 'Moderate', 'Confident', 'Very confident']

  const footer = (
    <>
      {step > 1 && <Button variant="ghost" onClick={() => setStep(s => s - 1)}>← Back</Button>}
      {step < steps.length ? (
        <Button onClick={() => setStep(s => s + 1)} disabled={!canProceed}>Next →</Button>
      ) : (
        <Button onClick={handleFinish}>{role === 'ca' ? 'Finish' : 'Set up my dashboard →'}</Button>
      )}
    </>
  )

  return (
    <Dialog open title={STEP_TITLES[stepId]} onClose={() => {}} closeDisabled footer={footer}>
      <ProgressBar label="Setup progress" percent={Math.round((step / steps.length) * 100)} valueText={`Step ${step} of ${steps.length}`} />
      <div style={{ marginTop: ds.spacing.md }}>

        {/* ── Step 1: Role ──────────────────────────────────────────────────── */}
        {stepId === 'role' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: ds.spacing.md }}>
              <img src="/logo.png" alt="ComplianceOS" style={{ height: 44, width: 'auto' }} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
            </div>
            <p style={intro}>
              Let's set up your compliance profile in a few quick steps so we only show you what's relevant to your business.
            </p>
            <p style={heading}>What best describes you?</p>
            <div style={stack}>
              {ACCOUNT_ROLES.map(r => (
                <OptionCard key={r.id} selected={role === r.id} onSelect={() => setRole(r.id)}
                  title={r.label} description={r.description} leading={<DsIcon icon={ROLE_ICONS[r.id]} size={16} />} />
              ))}
            </div>
          </>
        )}

        {stepId === 'firm' && (
          <TextField id="ob-firm" label="Firm name *" value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="Rao & Co" />
        )}

        {stepId === 'membership' && (
          <>
            <TextField id="ob-membership" label={MEMBERSHIP_LABEL} value={membershipNo} maxLength={40} onChange={e => setMembershipNo(e.target.value)} />
            <p style={{ ...intro, marginTop: ds.spacing.sm }}>{MEMBERSHIP_NOTE}</p>
          </>
        )}

        {/* ── Step 2: Company Profile ───────────────────────────────────────── */}
        {stepId === 'company' && (
          <>
            <p style={intro}>This helps us personalise your compliance dashboard.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
              <div style={row}>
                <TextField id="ob-company" label="Company Name *" value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="ABC Exports Pvt Ltd" />
                <SelectField id="ob-designation" label="Your Designation" value={designation} onChange={e => setDesignation(e.target.value)}>
                  <option value="">Select role</option>
                  {DESIGNATIONS.map(d => <option key={d} value={d}>{d}</option>)}
                </SelectField>
              </div>
              <div style={row}>
                <TextField id="ob-city" label="City / State" value={city} onChange={e => setCity(e.target.value)} placeholder="Tirupur, Tamil Nadu" />
                <TextField id="ob-whatsapp" label="WhatsApp Number" value={whatsapp} onChange={e => setWhatsapp(e.target.value)} placeholder="+91 98400 00000" />
              </div>
              <div style={row}>
                <SelectField id="ob-turnover" label="Annual Export Turnover" value={turnoverRange} onChange={e => setTurnoverRange(e.target.value)}>
                  <option value="">Select range</option>
                  {TURNOVER_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                </SelectField>
                <SelectField id="ob-years" label="Years in Exporting" value={yearsExporting} onChange={e => setYearsExporting(e.target.value)}>
                  <option value="">Select</option>
                  {YEARS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
                </SelectField>
              </div>
            </div>
          </>
        )}

        {/* ── Step 3: Product ───────────────────────────────────────────────── */}
        {stepId === 'product' && (
          <>
            <p style={intro}>Choose your product category, then search for the exact product for HS code-specific compliance.</p>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: ds.spacing.sm, maxHeight: 220, overflowY: 'auto' }}>
              {PRODUCTS.map(p => (
                <OptionCard key={p.id} selected={product === p.id} title={p.label} description={p.hint}
                  onSelect={() => { setProduct(p.id); setSelectedHsProduct(null); setHsQuery(''); setHsResults([]) }} />
              ))}
            </div>
            {product && (
              <div style={{ marginTop: ds.spacing.md, borderTop: `1px solid ${ds.colors.divider}`, paddingTop: ds.spacing.md }}>
                <TextField id="ob-hs" label="Specific product (optional)" type="text" value={hsQuery}
                  onChange={e => handleHsQueryChange(e.target.value)} placeholder={`e.g. "Basmati Rice", "SS 304 coil"…`} />
                {selectedHsProduct && (
                  <Button variant="ghost" size="sm" onClick={() => { setSelectedHsProduct(null); setHsQuery(''); setHsResults([]) }}>
                    Clear product
                  </Button>
                )}
                {hsLoading && hsResults.length === 0 && (
                  <div style={{ padding: `${ds.spacing.sm} 0`, ...hint }}>Searching…</div>
                )}
                {hsResults.length > 0 && (
                  <div style={{ marginTop: ds.spacing.xs, border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, background: ds.colors.surface, overflow: 'hidden', maxHeight: 200, overflowY: 'auto' }}>
                    {hsResults.map(r => (
                      <button key={r.hsCode} type="button" className="ds-tap" onClick={() => handleSelectHsProduct(r)}
                        style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, width: '100%', padding: `${ds.spacing.sm} ${ds.spacing.md}`, border: 'none', borderBottom: `1px solid ${ds.colors.divider}`, background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: ds.fontFamily.ui, fontSize: ds.fontSize.body, color: ds.colors.text }}>
                        <span style={{ fontFamily: ds.fontFamily.code, whiteSpace: 'nowrap' }}>{r.hsCode}</span>
                        <span style={{ flex: 1 }}>{r.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                {selectedHsProduct && (
                  <div style={{ marginTop: ds.spacing.sm, color: ds.colors.textMuted }}>
                    <strong>{selectedHsProduct.hsCode}</strong> — {selectedHsProduct.name}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ── Step 4: Markets ───────────────────────────────────────────────── */}
        {stepId === 'markets' && (
          <>
            <p style={intro}>Select all countries you sell to. We'll show compliance rules only for your chosen markets.</p>
            <div style={stack}>
              {MARKETS.map(m => (
                <OptionCard key={m.code} selected={countries.includes(m.code)} onSelect={() => toggleCountry(m.code)}
                  title={m.name} description={m.note} leading={<CountryChip code={m.code} name={m.name} />} />
              ))}
            </div>
            {countries.length > 0 && (
              <div style={{ marginTop: ds.spacing.sm, ...hint }}>
                {countries.length} market{countries.length !== 1 ? 's' : ''} selected
              </div>
            )}
          </>
        )}

        {/* ── Step 5: Compliance Assessment ────────────────────────────────── */}
        {stepId === 'assessment' && (
          <>
            <p style={intro}>Help us understand your current setup so we can flag what matters most.</p>

            <div style={group}>
              <p style={heading}>Which regulations are you aware of but not yet compliant with?</p>
              {KNOWN_REGULATIONS.map(r => (
                <ToggleChip key={r} selected={knownRegulations.includes(r)} onToggle={() => toggleChip(knownRegulations, setKnownRegulations, r)}>{r}</ToggleChip>
              ))}
            </div>

            <div style={group}>
              <label htmlFor="ob-confidence" style={{ ...heading, display: 'block' }}>
                How confident are you in your current compliance setup?
                <span style={{ fontWeight: ds.fontWeight.regular, color: ds.colors.text, marginLeft: ds.spacing.sm }}>{confidenceLabels[complianceConfidence - 1]}</span>
              </label>
              <input id="ob-confidence" type="range" min={1} max={5} value={complianceConfidence}
                onChange={e => setComplianceConfidence(Number(e.target.value))}
                style={{ width: '100%', accentColor: ds.colors.accent }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', ...hint }}>
                <span>Not at all</span><span>Very confident</span>
              </div>
            </div>

            <div style={group}>
              <p style={heading}>Have you ever faced a compliance-related problem?</p>
              {PAST_ISSUES.map(i => (
                <ToggleChip key={i} selected={pastIssues.includes(i)} onToggle={() => toggleChip(pastIssues, setPastIssues, i)}>{i}</ToggleChip>
              ))}
            </div>

            <div>
              <p style={heading}>What's keeping you up at night about your exports?</p>
              {PAIN_POINTS.map(p => (
                <ToggleChip key={p} selected={painPoints.includes(p)} onToggle={() => toggleChip(painPoints, setPainPoints, p)}>{p}</ToggleChip>
              ))}
            </div>
          </>
        )}

        {/* ── Step 6: Credentials ──────────────────────────────────────────── */}
        {stepId === 'credentials' && (
          <>
            <p style={intro}>Used for customs filing and document generation. You can add these later in Settings.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
              <TextField id="ob-iec" label="IEC Code (Import Export Code)" type="text" value={iec} onChange={e => setIec(e.target.value)} placeholder="e.g. 0388277364" maxLength={10} />
              <TextField id="ob-gstin" label="GSTIN" type="text" value={gstin} onChange={e => setGstin(e.target.value)} placeholder="e.g. 27AABCU9603R1Z5" maxLength={15} />
              <div style={hint}>Both fields are optional — you can skip and add them later.</div>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
