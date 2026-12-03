import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { ds } from '@theme/ds'
import { ScreenHeading } from '@/components/ds/embedded'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { reviewRatingTone, reviewSeverityTone } from '@/components/ds/status-tone'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import type { ContractReviewResult as ContractReviewResultData } from '@/lib/api'
import { contractTabLabels } from './ContractReview.helpers'

// Result body of Contract review: RBI/FEMA and INCOTERMS sections, then the five
// tabs. Every contract sentence is plain text in the UI face (never the numbers
// face) and pre-wrapped where it is a quote or a clause. Colours only carry
// status, each with its word (D-01).

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

const h3: React.CSSProperties = {
  margin: `0 0 ${ds.spacing.sm}`,
  fontSize: ds.fontSize.body,
  fontWeight: ds.fontWeight.strong,
  color: ds.colors.text,
}
const body: React.CSSProperties = {
  margin: 0,
  fontSize: ds.fontSize.body,
  lineHeight: ds.lineHeight.body,
  color: ds.colors.text,
  overflowWrap: 'anywhere',
}
const muted: React.CSSProperties = { ...body, color: ds.colors.textMuted }
const caption: React.CSSProperties = {
  margin: `0 0 ${ds.spacing.xs}`,
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.strong,
  color: ds.colors.textMuted,
}
const card: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: ds.spacing.md,
  border: `1px solid ${ds.colors.divider}`,
  borderRadius: ds.radius.base,
  background: ds.colors.surface,
  minWidth: 0,
}
const block: React.CSSProperties = {
  margin: `${ds.spacing.xs} 0`,
  padding: ds.spacing.sm,
  background: ds.colors.surfaceMuted,
  borderRadius: ds.radius.base,
  fontSize: ds.fontSize.body,
  lineHeight: ds.lineHeight.body,
  color: ds.colors.text,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
}
const list: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: ds.spacing.sm,
}
const head: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, marginBottom: ds.spacing.xs }

function Empty({ text }: { text: string }) {
  return <p style={muted}>{text}</p>
}

export function ContractReviewResult({ result }: { result: ContractReviewResultData }) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const labels = contractTabLabels(result)
  const clauses = result.protective_clauses ?? []

  const copy = (language: string, i: number) => {
    navigator.clipboard.writeText(language).then(
      () => {
        setCopiedIdx(i)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setCopiedIdx(null), 2000)
      },
      (e: unknown) => console.error('Copy clause failed', e),
    )
  }

  return (
    <div>
      {result.rbi_fema_flags.length > 0 && (
        <section style={{ marginBottom: ds.spacing.lg }}>
          <ScreenHeading level={3} style={h3}>RBI / FEMA compliance flags</ScreenHeading>
          <ul style={{ margin: 0, paddingLeft: ds.spacing.md, display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
            {result.rbi_fema_flags.map((flag, i) => (
              <li key={i} style={body}>{flag}</li>
            ))}
          </ul>
        </section>
      )}

      {result.incoterms_notes && (
        <section style={{ marginBottom: ds.spacing.lg }}>
          <ScreenHeading level={3} style={h3}>INCOTERMS analysis</ScreenHeading>
          <p style={body}>{result.incoterms_notes}</p>
        </section>
      )}

      <Tabs variant="underline">
        <TabList>
          {labels.map(label => <Tab key={label}>{label}</Tab>)}
        </TabList>
        <TabPanels>
          <TabPanel>
            {result.red_flags.length === 0 ? <Empty text="No red flags identified." /> : (
              <ul style={list}>
                {result.red_flags.map((flag, i) => (
                  <li key={i} style={card}>
                    <div style={head}>
                      <Badge variant={reviewSeverityTone(flag.severity)}>{cap(flag.severity)}</Badge>
                      <span style={{ ...body, fontWeight: ds.fontWeight.strong }}>{flag.clause}</span>
                    </div>
                    {flag.current_text && <div style={{ ...block, color: ds.colors.textMuted }}>{flag.current_text}</div>}
                    <p style={body}>{flag.risk}</p>
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>

          <TabPanel>
            {result.key_terms.length === 0 ? <Empty text="No key terms extracted." /> : (
              <ul style={list}>
                {result.key_terms.map((term, i) => (
                  <li key={i} style={card}>
                    <dl style={{ margin: 0, display: 'flex', flexWrap: 'wrap', gap: ds.spacing.md, alignItems: 'baseline' }}>
                      <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                        <dt style={caption}>Term</dt>
                        <dd style={{ ...body, fontWeight: ds.fontWeight.strong }}>{term.term}</dd>
                      </div>
                      <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                        <dt style={caption}>Value</dt>
                        <dd style={{ ...body, margin: 0 }}>{term.value}</dd>
                      </div>
                      <div style={{ flex: '1 1 140px', minWidth: 0 }}>
                        <dt style={caption}>Market standard</dt>
                        <dd style={{ ...muted, margin: 0 }}>{term.market_standard}</dd>
                      </div>
                      <div>
                        <Badge variant={reviewRatingTone(term.rating)}>{cap(term.rating)}</Badge>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>

          <TabPanel>
            {result.missing_provisions.length === 0 ? <Empty text="No missing provisions identified." /> : (
              <ul style={list}>
                {result.missing_provisions.map((mp, i) => (
                  <li key={i} style={card}>
                    <div style={head}>
                      <Badge variant={mp.importance === 'critical' ? 'danger' : 'warning'}>{cap(mp.importance)}</Badge>
                      <span style={{ ...body, fontWeight: ds.fontWeight.strong }}>{mp.provision}</span>
                    </div>
                    <p style={muted}>{mp.why}</p>
                    {mp.suggested_language && (
                      <>
                        <p style={{ ...caption, marginTop: ds.spacing.sm }}>Suggested language</p>
                        <div style={block}>{mp.suggested_language}</div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>

          <TabPanel>
            {result.negotiability.length === 0 ? <Empty text="No negotiation suggestions." /> : (
              <ul style={list}>
                {result.negotiability.map((n, i) => (
                  <li key={i} style={card}>
                    <div style={{ ...head, justifyContent: 'space-between' }}>
                      <span style={{ ...body, fontWeight: ds.fontWeight.strong }}>{n.clause}</span>
                      <Badge variant="neutral">{`${n.realistic} chance`}</Badge>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.md }}>
                      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                        <p style={caption}>Current</p>
                        <p style={body}>{n.current}</p>
                      </div>
                      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                        <p style={caption}>Ask for</p>
                        <p style={body}>{n.suggested_change}</p>
                      </div>
                    </div>
                    {n.reason && <p style={{ ...muted, marginTop: ds.spacing.sm }}>{n.reason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>

          <TabPanel>
            <p style={{ ...body, marginBottom: ds.spacing.md }}>
              <strong style={{ fontWeight: ds.fontWeight.strong }}>Ready-to-paste protective clauses</strong> — drafted specifically for this contract type and counterparty. Copy any clause and add it to your contract before signing.
            </p>
            {clauses.length === 0 ? <Empty text="No protective clauses generated." /> : (
              <ul style={list}>
                {clauses.map((clause, i) => (
                  <li key={i} style={card}>
                    <div style={{ ...head, justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <span style={{ ...body, fontWeight: ds.fontWeight.strong }}>{clause.name}</span>
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={copiedIdx === i ? <DsIcon icon={Check} size={16} /> : undefined}
                        onClick={() => copy(clause.language, i)}
                      >
                        {copiedIdx === i ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <p style={muted}>{clause.purpose}</p>
                    <div style={block}>{clause.language}</div>
                  </li>
                ))}
              </ul>
            )}
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  )
}
