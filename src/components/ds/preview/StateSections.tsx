import { useState } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '../Banner'
import { Button } from '../Button'
import { EmptyState } from '../EmptyState'
import { TextField } from '../Field'
import { LockedCard, ReadOnlyNote, ReadOnlyScope, UsageMeter } from '../plan'
import { SaveStatus } from '../SaveStatus'
import { Skeleton } from '../Skeleton'
import { Caption, PreviewSection, Sub } from './parts'
import { BARE_LIST, ROW } from './styles'

// Sections 8 and 9 of the preview: every shared state, and the plan and role
// components working. Controls that would act on real data only set a note on
// the page; nothing here loads, saves or navigates.

function PressedNote({ text }: { text: string }) {
  if (!text) return null
  return (
    <p
      role="status"
      style={{
        margin: `${ds.spacing.md} 0 0`,
        padding: `${ds.spacing.sm} 12px`,
        background: ds.colors.status.info.bg,
        color: ds.colors.status.info.text,
        borderRadius: ds.radius.base,
      }}
    >
      {text}
    </p>
  )
}

const TWO_COLUMNS = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
  gap: ds.spacing.lg,
} as const

export function StatesSection() {
  const [note, setNote] = useState('')
  return (
    <PreviewSection id="states" title="States">
      <Sub>Loading: grey bars in the shape of the content, no words</Sub>
      <div style={TWO_COLUMNS}>
        <div>
          <Skeleton variant="rows" rows={3} />
          <Caption>Table rows</Caption>
        </div>
        <div>
          <Skeleton variant="cards" rows={2} />
          <Caption>Phone cards</Caption>
        </div>
      </div>

      <Sub>Empty: what to do next</Sub>
      <div style={TWO_COLUMNS}>
        <EmptyState
          headingLevel={3}
          title="No BRC / FIRC records yet"
          description="Add a record for each shipment your bank has certified. The tracker then shows what is still waiting to be realised."
          actionLabel="Add BRC / FIRC record"
          onAction={() => setNote('Add BRC / FIRC record pressed (the preview does not add anything).')}
        />
        <EmptyState
          headingLevel={3}
          title="No records match these filters."
          description="Change the filters, or clear them to see all your records."
          actionLabel="Clear filters"
          actionVariant="secondary"
          onAction={() => setNote('Clear filters pressed (the preview has no filters).')}
        />
      </div>

      <Sub>Error: what failed, with a way to try again</Sub>
      <Banner
        kind="error"
        text="Couldn't load your BRC / FIRC records."
        retryLabel="Retry loading"
        onRetry={() => setNote('Retry loading pressed (the preview does not load anything).')}
      />

      <Sub>Saving, saved, failed</Sub>
      <div style={{ ...ROW, gap: ds.spacing.lg }}>
        <SaveStatus state="saving" />
        <SaveStatus state="saved" />
        <SaveStatus
          state="failed"
          onRetry={() => setNote('Retry saving pressed (the preview does not save anything).')}
        />
      </div>

      <Sub>Banners: done, something to do, a plain note</Sub>
      <Banner kind="ok" text="Your BRC / FIRC record was saved." />
      <Banner kind="warn" text="Two records are past their realisation deadline." />
      <Banner kind="info" text="Sample - not for filing." />

      <Sub>Inline field error</Sub>
      <div style={{ maxWidth: '320px' }}>
        <TextField id="preview-states-invoice" label="Invoice no" defaultValue="" error="Enter the invoice number." />
      </div>

      <PressedNote text={note} />
    </PreviewSection>
  )
}

// ---- Section 9 ---------------------------------------------------------------

const AI_UNIT = { one: 'AI check', other: 'AI checks' }
const SHIPMENT_UNIT = { one: 'active shipment', other: 'active shipments' }
const RESETS_ON = '2026-11-01'
const UPGRADE_NOTE = 'Upgrade plan pressed (the preview does not navigate).'
const RETRY_NOTE = 'Retry loading pressed (the preview does not load anything).'

// The usage control steps through the five looks. 0%, 50% and 80% use a limit of
// 10 so each lands on its tone; 100% uses the 3-check limit from the copy
// contract, so the at-limit sentence reads "all 3 AI checks".
const USAGE_STEPS: { name: string; used: number | undefined; limit: number | undefined }[] = [
  { name: 'Loading', used: undefined, limit: undefined },
  { name: '0%', used: 0, limit: 10 },
  { name: '50%', used: 5, limit: 10 },
  { name: '80%', used: 8, limit: 10 },
  { name: '100%', used: 3, limit: 3 },
]

type Role = 'pending' | 'viewer' | 'owner'

const ROLES: { value: Role; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'owner', label: 'Owner' },
]

function WriteButtons() {
  return (
    <div style={ROW}>
      <Button write>Save record</Button>
      <Button write variant="danger">Delete record</Button>
      <Button variant="secondary">Export CSV</Button>
    </div>
  )
}

export function PlanRoleSection() {
  const [note, setNote] = useState('')
  const [step, setStep] = useState(0)
  const [role, setRole] = useState<Role>('viewer')
  const upgrade = () => setNote(UPGRADE_NOTE)
  const current = USAGE_STEPS[step]

  return (
    <PreviewSection id="plan-role" title="Plan and role">
      <Sub>Locked card: what the feature does, and a way to upgrade</Sub>
      <div role="group" aria-label="Locked card example">
        <LockedCard
          headingLevel={3}
          title="Contract review"
          description="Checks a contract against your shipment and lists the clauses to look at."
          onUpgrade={upgrade}
        />
      </div>

      <Sub>Usage meter: at the limit, and with a reset date</Sub>
      <div style={TWO_COLUMNS}>
        <div role="group" aria-label="Usage at the limit">
          <UsageMeter label="Active shipments" used={1} limit={1} unit={SHIPMENT_UNIT} onUpgrade={upgrade} />
        </div>
        <div role="group" aria-label="Usage with a reset date">
          <UsageMeter
            label="AI checks"
            used={2}
            limit={3}
            unit={AI_UNIT}
            period="this month"
            resetsOn={RESETS_ON}
            onUpgrade={upgrade}
          />
        </div>
      </div>

      <Sub>Usage meter: drag through loading, 0%, 50%, 80% and 100%</Sub>
      <div role="group" aria-label="Usage slider example" style={{ maxWidth: '560px' }}>
        <div style={{ ...ROW, marginBottom: ds.spacing.md }}>
          <input
            type="range"
            min={0}
            max={USAGE_STEPS.length - 1}
            step={1}
            value={step}
            aria-label="Usage example"
            onChange={event => setStep(Number(event.target.value))}
          />
          <span>{`Step: ${current.name}`}</span>
        </div>
        <UsageMeter
          label="AI checks"
          used={current.used}
          limit={current.limit}
          unit={AI_UNIT}
          period="this month"
          resetsOn={RESETS_ON}
          onUpgrade={upgrade}
        />
      </div>

      <Sub>Usage failed to load: nothing is claimed about the count</Sub>
      <div role="group" aria-label="Usage failed example" style={{ maxWidth: '560px' }}>
        <Banner kind="error" text="Couldn't load your usage." retryLabel="Retry loading" onRetry={() => setNote(RETRY_NOTE)} />
        <UsageMeter label="AI checks" used={undefined} limit={undefined} unit={AI_UNIT} period="this month" />
      </div>

      <Sub>Read-only: write buttons are greyed, never removed</Sub>
      <fieldset style={{ border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base, padding: ds.spacing.md, margin: 0, maxWidth: '560px' }}>
        <legend style={{ fontWeight: ds.fontWeight.strong }}>Role example</legend>
        <ul style={{ ...BARE_LIST, ...ROW, gap: ds.spacing.lg, marginBottom: ds.spacing.md }}>
          {ROLES.map(item => (
            <li key={item.value}>
              <label
                className="ds-tap"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: ds.spacing.xs,
                  minHeight: '44px',
                  fontSize: ds.fontSize.body,
                }}
              >
                <input
                  type="radio"
                  style={{ width: '16px', height: '16px', margin: 0 }}
                  name="preview-role"
                  value={item.value}
                  checked={role === item.value}
                  onChange={() => setRole(item.value)}
                />
                {item.label}
              </label>
            </li>
          ))}
        </ul>
        <ReadOnlyScope pending={role === 'pending'} readOnly={role === 'viewer'}>
          <ReadOnlyNote />
          <WriteButtons />
        </ReadOnlyScope>
      </fieldset>

      <Sub>Role failed to load: write buttons stay locked</Sub>
      <div role="group" aria-label="Role failed example" style={{ maxWidth: '560px' }}>
        <Banner kind="error" text="Couldn't load your access." retryLabel="Retry loading" onRetry={() => setNote(RETRY_NOTE)} />
        <ReadOnlyScope pending>
          <ReadOnlyNote />
          <WriteButtons />
        </ReadOnlyScope>
      </div>

      <PressedNote text={note} />
    </PreviewSection>
  )
}
