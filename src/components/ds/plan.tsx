import { useId, type ReactNode } from 'react'
import { Eye, Lock } from 'lucide-react'
import { ds } from '@theme/ds'
import { formatDate } from '@/lib/date'
import { PENDING } from '@/lib/glyphs'
import { Button } from './Button'
import { DsIcon } from './icons'
import { Num } from './Num'
import {
  ACCESS_PENDING_TEXT,
  READ_ONLY_TEXT,
  ReadOnlyContext,
  useReadOnly,
  useWriteLock,
} from './read-only-context'

// Plan and role components (DS-09). These only change what the user SEES: a
// greyed button, a note, a meter, a locked card. They decide nothing about
// access. Who may write, and what a plan allows, is enforced on the server and
// in the database in Phase 7 (TC-5). Anyone who bypasses the screen is still
// stopped there, so never treat anything in this file as a permission check.

interface ReadOnlyScopeProps {
  /** The signed-in role may view but not change. */
  readOnly?: boolean
  /** The role has not loaded yet; write controls stay greyed until it has. */
  pending?: boolean
  /** Replaces the read-only sentence. Never replaces the access-loading sentence. */
  reason?: string
  children: ReactNode
}

/**
 * Tells every ds Button with `write` inside it whether to grey itself. While the
 * role is loading (`pending`) controls are locked exactly as for a viewer, so a
 * button is never enabled first and locked later (UI-SPEC E8).
 */
export function ReadOnlyScope({ readOnly = false, pending = false, reason, children }: ReadOnlyScopeProps) {
  const noteId = useId()
  return (
    <ReadOnlyContext.Provider value={{ readOnly, pending, reason: reason ?? null, noteId }}>
      {children}
    </ReadOnlyContext.Provider>
  )
}

/**
 * The one visible sentence that says why write controls are greyed. Plain text
 * that wraps, never a tooltip alone (touch screens have none) and never cut off.
 * Renders nothing when the viewer may write.
 */
export function ReadOnlyNote() {
  const scope = useReadOnly()
  if (!scope.readOnly && !scope.pending) return null
  // While pending the read-only wording is never shown: the role is not known.
  const text = scope.pending ? ACCESS_PENDING_TEXT : (scope.reason ?? READ_ONLY_TEXT)
  return (
    <p
      id={scope.noteId ?? undefined}
      style={{
        display: 'flex',
        gap: ds.spacing.sm,
        alignItems: 'flex-start',
        background: ds.colors.status.info.bg,
        color: ds.colors.status.info.text,
        borderRadius: ds.radius.base,
        padding: `${ds.spacing.sm} 12px`,
        fontSize: ds.fontSize.body,
        fontFamily: ds.fontFamily.ui,
        margin: `0 0 ${ds.spacing.md}`,
      }}
    >
      <span style={{ display: 'inline-flex', flexShrink: 0, paddingTop: 2 }}>
        <DsIcon icon={Eye} size={16} />
      </span>
      <span>{text}</span>
    </p>
  )
}

// ---- UsageMeter ------------------------------------------------------------

type MeterTone = 'normal' | 'warn' | 'limit'

const FILL: Record<MeterTone, string> = {
  normal: ds.colors.meter.normal,
  warn: ds.colors.meter.warn,
  limit: ds.colors.meter.limit,
}

interface UsageMeterProps {
  /** What is being counted, for example "AI checks". */
  label: string
  /** Undefined until usage has loaded. */
  used: number | undefined
  /** Undefined until usage has loaded. */
  limit: number | undefined
  unit: { one: string; other: string }
  /** For example "this month". */
  period?: string
  /** ISO date (YYYY-MM-DD) the count starts again. */
  resetsOn?: string
  onUpgrade?: () => void
}

/**
 * Tone by meaning, in whole numbers so 4 of 5 is exactly 80% (EP-23): the limit
 * tone from the limit up (including a limit of 0), warn from 80%, else normal.
 */
function toneFor(used: number, limit: number): MeterTone {
  if (used >= limit) return 'limit'
  if (used * 100 >= limit * 80) return 'warn'
  return 'normal'
}

function isCount(n: number | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n)
}

function atLimitMessage(limit: number, unit: UsageMeterProps['unit'], period: string, resetsOn?: string) {
  const when = period ? ` ${period}` : ''
  if (limit === 0) return `Your plan has no ${unit.other}${when}.`
  const reset = resetsOn ? ` ${limit === 1 ? 'It resets' : 'They reset'} on ${formatDate(resetsOn)}.` : ''
  if (limit === 1) return `You've used your 1 ${unit.one}${when}.${reset}`
  return `You've used all ${limit} ${unit.other}${when}.${reset}`
}

/**
 * One usage count against a limit. While `used` or `limit` is undefined it shows
 * dashes and no colour, never "0 of 3" (the owner's "lock until loaded" rule).
 * Grey below 80%, amber from 80%, red at the limit; teal is for actions only.
 */
export function UsageMeter({ label, used, limit, unit, period, resetsOn, onUpgrade }: UsageMeterProps) {
  const labelId = useId()
  const loaded = isCount(used) && isCount(limit)
  const periodText = period ? ` ${period}` : ''

  const rowStyle = {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: ds.spacing.md,
    rowGap: ds.spacing.xs,
    marginBottom: ds.spacing.sm,
    fontFamily: ds.fontFamily.ui,
    color: ds.colors.text,
  } as const

  const trackStyle = {
    height: '4px',
    borderRadius: ds.radius.base,
    background: ds.colors.meter.track,
    overflow: 'hidden',
  } as const

  const labelNode = (
    <span id={labelId} style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong }}>
      {label}
    </span>
  )

  if (!loaded) {
    return (
      <div>
        <div style={rowStyle}>
          {labelNode}
          <span data-part="figures" style={{ fontSize: ds.fontSize.body }}>
            <Num>{PENDING}</Num>
            {' of '}
            <Num>{PENDING}</Num>
            {` ${unit.other}${periodText}`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-labelledby={labelId}
          aria-busy="true"
          aria-valuemin={0}
          aria-valuetext="Loading"
          style={trackStyle}
        >
          <div data-part="fill" style={{ width: '0%', height: '100%', borderRadius: ds.radius.base }} />
        </div>
      </div>
    )
  }

  const usedNow = Math.max(0, used)
  const max = Math.max(0, limit)
  const tone = toneFor(usedNow, max)
  const unitWord = max === 1 ? unit.one : unit.other
  const figuresText = `${usedNow} of ${max} ${unitWord}${periodText}`
  const percent = max === 0 ? 100 : Math.min(100, Math.floor((usedNow * 100) / max))

  return (
    <div>
      <div style={rowStyle}>
        {labelNode}
        <span data-part="figures" style={{ fontSize: ds.fontSize.body }}>
          <Num>{usedNow}</Num>
          {' of '}
          <Num>{max}</Num>
          {` ${unitWord}${periodText}`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(usedNow, max)}
        aria-valuetext={figuresText}
        style={trackStyle}
      >
        <div
          data-part="fill"
          data-tone={tone}
          style={{
            width: `${percent}%`,
            height: '100%',
            borderRadius: ds.radius.base,
            background: FILL[tone],
          }}
        />
      </div>
      {resetsOn && (
        <p style={{ margin: `${ds.spacing.xs} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
          {`Resets ${formatDate(resetsOn)}`}
        </p>
      )}
      {tone === 'limit' && (
        <div
          role="status"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: ds.spacing.md,
            marginTop: ds.spacing.sm,
            padding: `12px ${ds.spacing.md}`,
            borderRadius: ds.radius.base,
            background: ds.colors.status.breach.banner,
            border: `1px solid ${ds.colors.status.breach.border}`,
            color: ds.colors.status.breach.text,
            fontSize: ds.fontSize.body,
            fontFamily: ds.fontFamily.ui,
          }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>{atLimitMessage(max, unit, period ?? '', resetsOn)}</span>
          {onUpgrade && (
            <Button variant="primary" onClick={onUpgrade}>
              Upgrade plan
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// ---- LockedCard ------------------------------------------------------------

interface LockedCardProps {
  title: string
  /** One sentence on what the feature does. */
  description: string
  onUpgrade: () => void
  /**
   * An empty slot. Phase 7 fills it ("Included in {plan}") once the plan names
   * and prices are decided (D-15). Nothing about a plan or price is built in.
   */
  planLine?: ReactNode
  headingLevel?: 2 | 3 | 4
  /** The button text. Defaults to "Upgrade plan". */
  buttonLabel?: string
}

/** A locked feature shown, never hidden: what it does, plus a way to upgrade. */
export function LockedCard({ title, description, onUpgrade, planLine, headingLevel = 2, buttonLabel = 'Upgrade plan' }: LockedCardProps) {
  const Heading = `h${headingLevel}` as const
  return (
    <section
      style={{
        border: `1px solid ${ds.colors.divider}`,
        borderRadius: ds.radius.base,
        background: ds.colors.surface,
        padding: ds.spacing.lg,
        maxWidth: '560px',
        textAlign: 'left',
        fontFamily: ds.fontFamily.ui,
        color: ds.colors.text,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm }}>
        <span style={{ display: 'inline-flex', flexShrink: 0, color: ds.colors.textMuted, paddingTop: 4 }}>
          <DsIcon icon={Lock} size={16} />
        </span>
        <Heading
          style={{
            margin: 0,
            fontSize: ds.fontSize.heading,
            fontWeight: ds.fontWeight.strong,
            lineHeight: ds.lineHeight.tight,
            overflowWrap: 'anywhere',
          }}
        >
          {title}
        </Heading>
      </div>
      <p
        style={{
          margin: `${ds.spacing.sm} 0 ${ds.spacing.md}`,
          fontSize: ds.fontSize.body,
          lineHeight: ds.lineHeight.body,
          color: ds.colors.textMuted,
        }}
      >
        {description}
      </p>
      {planLine}
      <Button variant="primary" onClick={onUpgrade}>
        {buttonLabel}
      </Button>
    </section>
  )
}

/**
 * Greys every form control inside it for a viewer (or while the role loads), using the
 * browser's own fieldset behaviour. For plain inputs and selects that are not ds Buttons.
 * Presentation only: the database refuses a viewer's writes (07-08).
 */
export function WriteFence({ children }: { children: ReactNode }) {
  const locked = useWriteLock()
  const scope = useReadOnly()
  return (
    <fieldset
      disabled={locked}
      aria-describedby={locked ? (scope.noteId ?? undefined) : undefined}
      style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
    >
      {children}
    </fieldset>
  )
}
