import { useState } from 'react'
import { getCBAMSector, isCBAMScope } from '@/data/cbam-hs-codes'
import { ds } from '@theme/ds'
import { Button } from '@/components/ds/Button'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import { TextField } from '@/components/ds/Field'

const CBAM_TIMELINE = [
  { date: 'Oct 2023 – Dec 2025', label: 'Transitional phase', detail: 'Report embedded emissions — no levy yet' },
  { date: 'Jan 2026',            label: 'CBAM levy begins',   detail: 'Pay for carbon certificates on covered imports' },
  { date: 'Jan 2034',            label: 'Full phase-in',      detail: 'Free EU ETS allowances fully phased out' },
]

interface HSResult {
  code: string
  sector: string | null
  inScope: boolean
}

type Step = 'input' | 'gate' | 'results'

export function PublicCBAMChecker() {
  const [step, setStep] = useState<Step>('input')
  const [inputs, setInputs] = useState(['', '', ''])
  const [pending, setPending] = useState<HSResult[]>([])
  const [results, setResults] = useState<HSResult[] | null>(null)

  // Gate form state
  const [email, setEmail] = useState('')
  const [company, setCompany] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [gateError, setGateError] = useState<string | null>(null)

  function handleCheck() {
    const checked = inputs
      .map(c => c.trim())
      .filter(c => c.replace(/\D/g, '').length >= 4)
      .map(code => ({
        code,
        sector: getCBAMSector(code),
        inScope: isCBAMScope(code, 'EU'),
      }))
    if (checked.length > 0) {
      setPending(checked)
      setStep('gate')
    }
  }

  async function handleGateSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) { setGateError('Email is required'); return }
    setGateError(null)
    setSubmitting(true)

    try {
      const { supabase } = await import('@/lib/supabase')
      if (supabase) {
        await supabase.from('cbam_leads').insert({
          email: email.trim().toLowerCase(),
          company: company.trim() || null,
          hs_codes: pending.map(r => r.code),
          any_in_scope: pending.some(r => r.inScope),
          sectors: pending.filter(r => r.sector).map(r => r.sector as string),
        })
      }
    } catch {
      // Don't block the user if lead capture fails — results still show
    }

    setResults(pending)
    setStep('results')
    setSubmitting(false)
  }


  const anyInScope = results?.some(r => r.inScope)

  const panel: React.CSSProperties = {
    background: ds.colors.surface, border: `1px solid ${ds.colors.divider}`,
    borderRadius: ds.radius.base, padding: ds.spacing.lg,
  }
  const label: React.CSSProperties = { fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted, marginBottom: ds.spacing.md }
  const code: React.CSSProperties = { fontFamily: ds.fontFamily.code, fontWeight: ds.fontWeight.strong }

  return (
    <div style={{ minHeight: '100vh', background: ds.colors.page, fontFamily: ds.fontFamily.ui, color: ds.colors.text, fontSize: ds.fontSize.body }}>
      <div style={{ background: ds.colors.surfaceMuted, borderBottom: `1px solid ${ds.colors.divider}`, padding: `${ds.spacing.md} ${ds.spacing.lg}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, fontWeight: ds.fontWeight.strong }}>
          <img src="/emblem.png" alt="" width={24} height={24} />
          ComplianceOS
        </div>
      </div>

      <div style={{ maxWidth: 640, margin: '0 auto', padding: `${ds.spacing.xl} ${ds.spacing.md}` }}>
        {/* Hero */}
        <div style={{ marginBottom: ds.spacing.xl }}>
          <div style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.accent, marginBottom: ds.spacing.xs }}>
            Free CBAM Exposure Check
          </div>
          <h1 style={{ fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong, margin: `0 0 ${ds.spacing.sm}`, lineHeight: ds.lineHeight.tight }}>
            Is your EU export subject to CBAM?
          </h1>
          <p style={{ color: ds.colors.textMuted, margin: 0, lineHeight: ds.lineHeight.body }}>
            The EU Carbon Border Adjustment Mechanism (CBAM) started levying carbon costs in Jan 2026.
            Enter up to 3 HS codes to check exposure instantly — no login required.
          </p>
        </div>

        {/* Step 1 — HS code input */}
        {step === 'input' && (
          <div style={panel}>
            <div style={label}>Enter HS Codes (4–8 digits)</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm, marginBottom: ds.spacing.md }}>
              {inputs.map((val, i) => (
                <TextField
                  key={i}
                  id={`cbam-hs-${i}`}
                  label={`HS Code ${i + 1}`}
                  type="text"
                  placeholder="e.g. 72081000"
                  value={val}
                  onChange={e => {
                    const next = [...inputs]
                    next[i] = e.target.value
                    setInputs(next)
                  }}
                  maxLength={10}
                  style={{ fontFamily: ds.fontFamily.code }}
                />
              ))}
            </div>
            <Button onClick={handleCheck}>Check CBAM Exposure →</Button>
          </div>
        )}

        {/* Step 2 — Email gate */}
        {step === 'gate' && (
          <div style={panel}>
            <div style={{ background: ds.colors.surfaceMuted, border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, padding: ds.spacing.md, marginBottom: ds.spacing.lg }}>
              <div style={{ fontWeight: ds.fontWeight.strong, marginBottom: ds.spacing.xs }}>Your results are ready</div>
              <div style={{ display: 'flex', gap: ds.spacing.sm, flexWrap: 'wrap' }}>
                {pending.map(r => (
                  <Badge key={r.code} variant={r.inScope ? 'danger' : 'success'}>{r.code}</Badge>
                ))}
              </div>
              <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, marginTop: ds.spacing.xs }}>
                {pending.some(r => r.inScope)
                  ? 'One or more of your codes fall under CBAM — see the full breakdown below.'
                  : 'Your codes appear out of CBAM scope — confirm by viewing the full report.'}
              </div>
            </div>

            <div style={label}>Where should we send your CBAM report?</div>

            <form onSubmit={handleGateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
              <TextField id="cbam-email" label="Work email *" type="email" required placeholder="you@company.com"
                value={email} onChange={e => setEmail(e.target.value)} autoFocus />
              <TextField id="cbam-company" label="Company name (optional)" type="text" placeholder="ABC Exports Pvt Ltd"
                value={company} onChange={e => setCompany(e.target.value)} />

              {gateError && <Banner kind="error" text={gateError} />}

              <div style={{ display: 'flex', gap: ds.spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
                <Button type="submit" loading={submitting}>View my CBAM results →</Button>
                <Button variant="ghost" onClick={() => setStep('input')}>← Change codes</Button>
              </div>

              <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, lineHeight: ds.lineHeight.body }}>
                No spam. We'll send you a one-time CBAM summary for these HS codes. Your data is stored securely under DPDP Act 2023.
              </div>
            </form>
          </div>
        )}

        {/* Step 3 — Results */}
        {step === 'results' && results && (
          <div style={{ marginBottom: ds.spacing.xl }}>
            <h2 style={{ ...label, fontSize: ds.fontSize.body, margin: `0 0 ${ds.spacing.md}` }}>Results</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm, marginBottom: ds.spacing.lg }}>
              {results.map(r => (
                <div key={r.code} style={{
                  ...panel, padding: ds.spacing.md,
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: ds.spacing.md,
                }}>
                  <div>
                    <div style={code}>{r.code}</div>
                    {r.inScope && r.sector && (
                      <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, marginTop: 2 }}>Sector: {r.sector}</div>
                    )}
                    {!r.inScope && (
                      <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, marginTop: 2 }}>Not in CBAM Annex I scope</div>
                    )}
                  </div>
                  <Badge variant={r.inScope ? 'danger' : 'success'}>{r.inScope ? 'Covered' : 'Not covered'}</Badge>
                </div>
              ))}
            </div>

            {anyInScope && (
              <div style={{ marginBottom: ds.spacing.lg }}>
                <Banner kind="warn" text="Reporting obligation active: you must report embedded emissions for CBAM-covered goods exported to the EU. CBAM levy applies from Jan 2026 — unclaimed exemptions and under-reporting carry financial penalties." />
              </div>
            )}

            {/* Timeline */}
            <div style={{ ...panel, marginBottom: ds.spacing.lg }}>
              <h2 style={{ ...label, fontSize: ds.fontSize.body, margin: `0 0 ${ds.spacing.md}` }}>CBAM 2026 Timeline</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
                {CBAM_TIMELINE.map(t => (
                  <div key={t.date} style={{ display: 'flex', gap: ds.spacing.md, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    <div style={{ ...code, fontSize: ds.fontSize.caption, minWidth: 140, flexShrink: 0 }}>{t.date}</div>
                    <div>
                      <div style={{ fontWeight: ds.fontWeight.strong }}>{t.label}</div>
                      <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{t.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* CTA */}
            <div style={{ ...panel, textAlign: 'center' }}>
              <div style={{ fontWeight: ds.fontWeight.strong, marginBottom: ds.spacing.xs }}>
                Get your full RoDTEP entitlement estimate
              </div>
              <div style={{ color: ds.colors.textMuted, marginBottom: ds.spacing.md }}>
                Indian exporters leave ₹ crores in RoDTEP rebates unclaimed every year. Sign up free to see yours.
              </div>
              <a
                href="/"
                className="ds-tap"
                style={{
                  display: 'inline-flex', alignItems: 'center', padding: `0 ${ds.spacing.md}`,
                  background: ds.colors.accent, color: ds.colors.onAccent, borderRadius: ds.radius.base,
                  fontWeight: ds.fontWeight.strong, textDecoration: 'none',
                }}
              >
                Sign up free — see my RoDTEP estimate →
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
