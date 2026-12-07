// First run (Phase 5, plan 05-01, HOME-04, D-03): every account with no
// shipping bills, on every plan. Zero-token.
import { ds } from '@theme/ds'
import { Button } from '@/components/ds/Button'

interface Props {
  onImport: () => void
  onSkip: () => void
}

export function FirstRun({ onImport, onSkip }: Props) {
  return (
    <section
      aria-labelledby="home-first-run"
      style={{ border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, padding: ds.spacing.lg, marginBottom: ds.spacing.lg }}
    >
      <h2 id="home-first-run" style={{ fontSize: ds.fontSize.heading, margin: `0 0 ${ds.spacing.sm}` }}>Import your shipping bills</h2>
      <p style={{ margin: `0 0 ${ds.spacing.md}` }}>
        Import your shipping bills to see your unclaimed RoDTEP total. It takes about two minutes.
      </p>
      <div style={{ display: 'flex', gap: ds.spacing.sm, flexWrap: 'wrap' }}>
        <Button variant="primary" onClick={onImport}>Import shipping bills</Button>
        <Button variant="ghost" onClick={onSkip}>Skip for now</Button>
      </div>
    </section>
  )
}
