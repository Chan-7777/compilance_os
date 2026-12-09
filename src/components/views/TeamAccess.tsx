// ============================================================================
// Team — members, roles and invite links (Settings, 07-12, PLAN-12, D-13, D-24)
// ============================================================================
//
// Owner and admin invite by link: the link is shown once, right after it is made, and
// the token is kept nowhere else. A viewer sees the member list only. The database
// refuses everything else (migration 20261208000006); this screen only shows the result.

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { SelectField, TextField } from '@/components/ds/Field'
import { LockedCard } from '@/components/ds/plan'
import { formatDate } from '@/lib/date'
import {
  createInvite, inviteLink, listInvites, listTeam, removeMember, revokeInvite, setMemberRole,
  type InviteRole, type PendingInvite, type TeamMember,
} from '@/lib/team'

export interface TeamAccessProps {
  myId: string
  myRole: string
  /** The paywall flag is on. */
  billingOn: boolean
  /** The account has bought credits at least once; undefined while unknown. */
  everBought?: boolean
  onBuyCredits: () => void
}

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', viewer: 'Viewer' }
const LOCKED_TITLE = 'Add team members after your first credit purchase'

export function TeamAccess({ myId, myRole, billingOn, everBought, onBuyCredits }: TeamAccessProps) {
  const canManage = myRole === 'owner' || myRole === 'admin'
  const [members, setMembers] = useState<TeamMember[] | null>(null)
  const [invites, setInvites] = useState<PendingInvite[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<InviteRole>('viewer')
  const [issued, setIssued] = useState<{ email: string; link: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [needsPurchase, setNeedsPurchase] = useState(false)

  const locked = needsPurchase || (billingOn && everBought === false)

  const load = useCallback(async () => {
    const team = await listTeam()
    if (!team.ok) { setLoadError(team.text); return }
    setLoadError(null)
    setMembers(team.data ?? [])
    if (canManage) {
      const pending = await listInvites()
      if (pending.ok) setInvites(pending.data ?? [])
    }
  }, [canManage])

  useEffect(() => { void load() }, [load])

  async function run(key: string, action: () => Promise<{ ok: boolean; text?: string }>) {
    setBusy(key)
    setError(null)
    const res = await action()
    setBusy(null)
    if (!res.ok) { setError(res.text ?? null); return false }
    await load()
    return true
  }

  async function invite(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || busy) return
    setBusy('invite')
    setError(null)
    setIssued(null)
    setCopied(false)
    const res = await createInvite(email.trim(), role)
    setBusy(null)
    if (!res.ok) {
      if (res.buyCredits) setNeedsPurchase(true)
      else setError(res.text)
      return
    }
    setIssued({ email: email.trim().toLowerCase(), link: inviteLink(res.data) })
    setEmail('')
    await load()
  }

  async function copy() {
    if (!issued) return
    try {
      await navigator.clipboard.writeText(issued.link)
      setCopied(true)
    } catch {
      setError('Could not copy. Select the link and copy it by hand.')
    }
  }

  const headingStyle: React.CSSProperties = {
    fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted,
    textTransform: 'uppercase', letterSpacing: '0.5px', margin: `${ds.spacing.lg} 0 ${ds.spacing.sm}`,
  }
  const rowStyle: React.CSSProperties = {
    display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm, alignItems: 'center',
    padding: ds.spacing.md, border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base,
    background: ds.colors.surface,
  }
  const muted: React.CSSProperties = { fontSize: ds.fontSize.caption, color: ds.colors.textMuted }

  if (loadError) return <Banner kind="error" text={loadError} />
  if (!members) return <div style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.body }}>Loading…</div>

  return (
    <div>
      {error && <Banner kind="error" text={error} />}

      <h3 style={headingStyle}>Members</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        {members.map(m => {
          const isOwner = m.role === 'owner'
          return (
            <div key={m.id} data-testid={`member-${m.id}`} style={rowStyle}>
              <div style={{ flex: 1, minWidth: 180, overflowWrap: 'anywhere' }}>
                <div style={{ fontWeight: ds.fontWeight.strong }}>{m.full_name || m.email}{m.id === myId ? ' (you)' : ''}</div>
                {m.full_name && <div style={muted}>{m.email}</div>}
              </div>
              {canManage && !isOwner ? (
                <>
                  <select
                    className="ds-control"
                    aria-label={`Role for ${m.email}`}
                    value={m.role}
                    disabled={busy === m.id}
                    onChange={e => { void run(m.id, () => setMemberRole(m.id, e.target.value as InviteRole)) }}
                    style={{ width: 'auto' }}
                  >
                    <option value="admin">Admin</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <Button variant="secondary" size="sm" write disabled={busy === m.id} onClick={() => { void run(m.id, () => removeMember(m.id)) }}>
                    Remove
                  </Button>
                </>
              ) : (
                <span style={muted}>{ROLE_LABEL[m.role] ?? m.role}</span>
              )}
            </div>
          )
        })}
      </div>

      {canManage && invites.length > 0 && (
        <>
          <h3 style={headingStyle}>Invites waiting</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
            {invites.map(i => (
              <div key={i.id} data-testid={`invite-${i.id}`} style={rowStyle}>
                <div style={{ flex: 1, minWidth: 180, overflowWrap: 'anywhere' }}>
                  <div style={{ fontWeight: ds.fontWeight.strong }}>{i.email}</div>
                  <div style={muted}>{ROLE_LABEL[i.role] ?? i.role}, expires {formatDate(i.expires_at)}</div>
                </div>
                <Button variant="secondary" size="sm" write disabled={busy === i.id} onClick={() => { void run(i.id, () => revokeInvite(i.id)) }}>
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        </>
      )}

      {canManage && (
        <>
          <h3 style={headingStyle}>Invite someone</h3>
          {locked ? (
            <LockedCard
              title={LOCKED_TITLE}
              description="Team members share your credits. This opens for good after your first purchase."
              onUpgrade={onBuyCredits}
              buttonLabel="Buy credits"
              headingLevel={4}
            />
          ) : (
            <form onSubmit={invite} style={{ ...rowStyle, alignItems: 'flex-end' }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <TextField id="invite-email" label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
              </div>
              <div style={{ minWidth: 140 }}>
                <SelectField id="invite-role" label="Role" value={role} onChange={e => setRole(e.target.value as InviteRole)}>
                  <option value="viewer">Viewer</option>
                  <option value="admin">Admin</option>
                </SelectField>
              </div>
              <Button type="submit" variant="primary" write disabled={busy === 'invite' || !email.trim()}>
                {busy === 'invite' ? 'Creating…' : 'Create invite link'}
              </Button>
            </form>
          )}
          {issued && (
            <div role="status" style={{ ...rowStyle, marginTop: ds.spacing.md, flexDirection: 'column', alignItems: 'stretch' }}>
              <div>Copy this link and send it to {issued.email}. It works once, for 7 days.</div>
              <input className="ds-control" readOnly aria-label="Invite link" value={issued.link} onFocus={e => e.currentTarget.select()} />
              <div>
                <Button variant="secondary" size="sm" onClick={() => { void copy() }}>{copied ? 'Copied' : 'Copy'}</Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
