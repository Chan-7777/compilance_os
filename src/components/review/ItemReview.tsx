// Review of one item (06-08): the accountant's Sign off, Needs fix and Comment,
// or the exporter's view of every firm's answer with a reply. Comments are
// printed as React text only. Greying here is looks only; the database decides.
import { useState, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Button } from '@/components/ds/Button'
import { ReadOnlyScope } from '@/components/ds/plan'
import { formatDate } from '@/lib/date'
import {
  addComment, FIX_NEEDS_COMMENT, hasReview, itemSignoffs, reviewState, signOff,
  type Review, type ReviewItem, type SignOff,
} from '@/lib/ca-review'

export interface ReviewAccess {
  side: 'ca' | 'exporter'
  review: Review
  /** The signed-in user's role in their own company. */
  role?: string
  /** CA side: the firm's company id. */
  firmId?: string
  /** Reloads the review rows after a write. */
  onChanged: () => void
}

const day = (iso: string) => formatDate(iso.slice(0, 10))
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const muted = { margin: 0, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }
const line = { margin: 0, fontSize: ds.fontSize.body, overflowWrap: 'anywhere' as const, whiteSpace: 'pre-wrap' as const }
const row = { display: 'flex', flexWrap: 'wrap' as const, gap: ds.spacing.sm, alignItems: 'center' }
const column = { display: 'flex', flexDirection: 'column' as const, gap: ds.spacing.xs }

/** A text box with one send button. A failed send keeps the text and says why. */
function CommentForm({ label, send, required, onSend, onDone }: {
  label: string
  send: string
  required?: string
  onSend: (text: string) => Promise<void>
  onDone: () => void
}) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!text.trim()) { setError(required ?? 'Write a comment first.'); return }
    setBusy(true)
    setError(null)
    try {
      await onSend(text.trim())
      onDone()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div style={column}>
      <textarea
        aria-label={label}
        value={text}
        maxLength={2000}
        rows={2}
        onChange={e => setText(e.target.value)}
        style={{
          width: '100%', maxWidth: '480px', padding: ds.spacing.sm, fontFamily: ds.fontFamily.ui, fontSize: ds.fontSize.body,
          border: `1px solid ${ds.colors.inputBorder}`, borderRadius: ds.radius.base,
          background: ds.colors.surface, color: ds.colors.text,
        }}
      />
      {error && <p role="alert" style={{ ...line, color: ds.colors.status.breach.text }}>{error}</p>}
      <div style={row}>
        <Button size="sm" variant="secondary" loading={busy} onClick={submit}>{send}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDone}>Close</Button>
      </div>
    </div>
  )
}

function stateText(item: ReviewItem, latest: SignOff | undefined, state: string): string {
  if (state === 'signed') return `Signed off ${day(latest!.signed_at)}.`
  if (state === 'needs_fix') return `Needs fix: ${latest!.comment ?? ''}`
  if (state === 'changed') {
    return `Changed since sign-off by ${latest!.changed_by_name ?? 'someone'}, ${day(latest!.changed_at!)}`
  }
  return `Review: ${item.label} waits for your sign-off.`
}

function History({ rows }: { rows: SignOff[] }) {
  if (rows.length === 0) return null
  return (
    <details>
      <summary style={muted}>Earlier sign-offs</summary>
      {rows.map(s => (
        <p key={s.id} style={muted}>
          {`${s.status === 'signed' ? 'Signed off' : 'Needs fix'}, ${day(s.signed_at)}${s.comment ? `: ${s.comment}` : ''}`}
        </p>
      ))}
    </details>
  )
}

function Thread({ item, review, firmId }: { item: ReviewItem; review: Review; firmId: string }) {
  const rows = review.comments.filter(c => c.item_type === item.type && c.item_id === item.id && c.ca_company_id === firmId)
  return (
    <>
      {rows.map(c => <p key={c.id} style={line}>{`${c.author_name ?? 'Unknown'}, ${day(c.created_at)}: ${c.body}`}</p>)}
    </>
  )
}

function CaItem({ item, review, role, firmId = '', onChanged }: ReviewAccess & { item: ReviewItem }) {
  const [open, setOpen] = useState<'fix' | 'comment' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const history = itemSignoffs(item, review.signoffs, firmId)
  const state = reviewState(item, review.signoffs, firmId)
  const canSign = role === 'owner' || role === 'admin'

  const sign = async () => {
    setBusy(true)
    setError(null)
    try {
      await signOff(item, 'signed')
      onChanged()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const done = () => { setOpen(null); onChanged() }

  return (
    <div style={column}>
      {state !== 'to_sign_off' && <p style={muted}>{upper(item.label)}</p>}
      <p style={line}>{stateText(item, history[0], state)}</p>
      <Thread item={item} review={review} firmId={firmId} />
      <History rows={history.slice(1)} />
      {/* The client view around this is read only; sign-off is the firm's own record. */}
      <ReadOnlyScope readOnly={!canSign} reason="Only the firm's owner or admin can sign off.">
        <div style={row}>
          <Button size="sm" variant="ghost" onClick={() => setOpen('comment')}>Comment</Button>
          <Button size="sm" variant="secondary" write onClick={() => setOpen('fix')}>Needs fix</Button>
          {state !== 'signed' && <Button size="sm" write loading={busy} onClick={sign}>Sign off</Button>}
        </div>
      </ReadOnlyScope>
      {!canSign && <p style={muted}>Only the firm's owner or admin can sign off.</p>}
      {error && <p role="alert" style={{ ...line, color: ds.colors.status.breach.text }}>{error}</p>}
      {open === 'fix' && (
        <CommentForm key="fix" label={`What needs fixing on ${item.label}`} send="Send needs fix"
          required={FIX_NEEDS_COMMENT} onSend={t => signOff(item, 'needs_fix', t)} onDone={done} />
      )}
      {open === 'comment' && (
        <CommentForm key="comment" label={`Comment on ${item.label}`} send="Post comment"
          onSend={t => addComment(item, t)} onDone={done} />
      )}
    </div>
  )
}

/** Firms that signed or commented, with the name each one is known by. */
function firmsOf(item: ReviewItem, review: Review): [string, string][] {
  const firms = new Map<string, string>()
  const same = (r: { item_type: string; item_id: string }) => r.item_type === item.type && r.item_id === item.id
  for (const s of review.signoffs.filter(same)) {
    if (s.ca_display_name) firms.set(s.ca_company_id, s.ca_display_name)
  }
  for (const r of [...review.signoffs, ...review.comments].filter(same)) {
    if (firms.has(r.ca_company_id)) continue
    const own = review.comments.find(c => c.ca_company_id === r.ca_company_id && c.author_company_id === r.ca_company_id)
    firms.set(r.ca_company_id, own?.author_name ?? 'Your accountant')
  }
  return [...firms]
}

function ExporterFirm({ item, review, role, firmId, name, onChanged }: ReviewAccess & {
  item: ReviewItem
  firmId: string
  name: string
}) {
  const [replying, setReplying] = useState(false)
  const history = itemSignoffs(item, review.signoffs, firmId)
  const latest = history[0]
  let status: ReactNode = null
  if (latest?.changed_at) status = `Changed since sign-off by ${latest.changed_by_name ?? 'someone'}, ${day(latest.changed_at)}`
  else if (latest?.status === 'signed') status = `Signed off by ${name}, ${day(latest.signed_at)}`
  else if (latest) status = `${name}. Needs fix: ${latest.comment ?? ''}`
  const canReply = role === 'owner' || role === 'admin'
  return (
    <div style={column}>
      {status && <p style={line}>{status}</p>}
      <Thread item={item} review={review} firmId={firmId} />
      <History rows={history.slice(1)} />
      {canReply && !replying && (
        <div style={row}>
          <Button size="sm" variant="ghost" onClick={() => setReplying(true)}>{`Reply to ${name}`}</Button>
        </div>
      )}
      {replying && (
        <CommentForm label={`Reply to ${name} on ${item.label}`} send="Post comment"
          onSend={t => addComment(item, t, firmId)} onDone={() => { setReplying(false); onChanged() }} />
      )}
    </div>
  )
}

export function ItemReview({ item, ...access }: ReviewAccess & { item: ReviewItem }) {
  if (access.side === 'ca') return <CaItem item={item} {...access} />
  if (!hasReview(item, access.review)) return null
  return (
    <div style={column}>
      <p style={muted}>{upper(item.label)}</p>
      {firmsOf(item, access.review).map(([firmId, name]) => (
        <ExporterFirm key={firmId} {...access} item={item} firmId={firmId} name={name} />
      ))}
    </div>
  )
}
