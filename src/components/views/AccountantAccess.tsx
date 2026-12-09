// ============================================================================
// Accountant access — the client side of CA consent (Settings, owner/admin)
// ============================================================================
//
// A CA's request appears here; an owner or admin accepts or rejects it, and
// can revoke an accountant at any time, widen an older link and allow data
// entry. The database enforces the same rules (migrations 20260929000002 and
// 20261207000001). Consent sentences are verbatim from
// docs/ca-consent-design.md "Phase 6 design (D3)".

import { useState, useEffect, useCallback } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { useReadOnly } from '@/components/ds/read-only-context'
import { acceptCaLink, approveCaScope, setCaWrite, CA_LINK_FAILED } from '@/lib/ca-links'
import { formatDate } from '@/lib/date'
import { supabase } from '@/lib/supabase'

interface IncomingLink {
  id: string
  ca_display_name: string
  status: 'pending' | 'accepted'
  added_at: string
  decided_at: string | null
  scope_version: number
  can_write: boolean
  ca_membership_no: string | null
}

type Action = 'accept' | 'reject' | 'revoke' | 'approve' | 'write'

const FAILED: Record<Action, string> = {
  ...CA_LINK_FAILED,
  reject: 'Could not reject the request. Reload the page and try again.',
  revoke: 'Could not revoke access. Reload the page and try again.',
}

const acceptSentence = (firm: string) =>
  `${firm} will be able to see your company profile, shipments, invoices and invoice lines, IGST refund claims, BRC/FIRC and payment records, Advance Authorisation and EPCG licences, checklist ticks, your product and export markets, and the history of changes it makes. It can review, comment on and sign off these records. It cannot see your buyers, products, bank accounts, signatories or settings. You can remove access at any time.`

const approveSentence = (firm: string) =>
  `${firm} can now see your company profile, shipments and invoices. If you approve, it will also see IGST refund claims, BRC/FIRC and payment records, Advance Authorisation and EPCG licences, checklist ticks, your product and export markets, and the history of changes it makes, and it can review, comment on and sign off your records. Nothing changes unless you approve.`

const writeSentence = (firm: string) =>
  `Let ${firm} add and edit your IGST claims, BRC/FIRC and payment records, RoDTEP claim status and Advance Authorisation and EPCG entries, and add new shipments for you, paid by ${firm}. It cannot delete anything or change existing shipments, invoices or your company profile. Every change is recorded. You can turn this off at any time.`

export function AccountantAccess({ onChange }: { onChange?: () => void }) {
  const [links, setLinks] = useState<IncomingLink[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const scope = useReadOnly()
  const locked = scope.readOnly || scope.pending

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_incoming_ca_links')
    if (error || !data) {
      setLoadError('Could not load accountant access. Reload the page to try again.')
      return
    }
    setLoadError(null)
    setLinks(data as IncomingLink[])
  }, [])

  useEffect(() => { load() }, [load])

  async function act(link: IncomingLink, action: Action) {
    setBusy(link.id)
    setActionError(null)
    try {
      if (action === 'accept') await acceptCaLink(link.id)
      else if (action === 'approve') await approveCaScope(link.id)
      else if (action === 'write') await setCaWrite(link.id, !link.can_write)
      else {
        const { error } = action === 'revoke'
          ? await supabase.rpc('revoke_ca_link', { p_link_id: link.id })
          : await supabase.rpc('respond_ca_link', { p_link_id: link.id, p_accept: false })
        if (error) throw error
      }
    } catch {
      setActionError(FAILED[action])
      return
    } finally {
      setBusy(null)
    }
    await load()
    onChange?.()
  }

  const rowStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: ds.spacing.md, flexWrap: 'wrap',
    padding: ds.spacing.md, border: `1px solid ${ds.colors.divider}`,
    borderRadius: ds.radius.base, backgroundColor: ds.colors.surface,
  }
  const headingStyle: React.CSSProperties = {
    fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted,
    textTransform: 'uppercase', letterSpacing: '0.5px', margin: `${ds.spacing.lg} 0 ${ds.spacing.sm}`,
  }

  const noteStyle: React.CSSProperties = {
    flexBasis: '100%', fontSize: ds.fontSize.caption, color: ds.colors.textMuted,
  }
  const membership = (l: IncomingLink) => l.ca_membership_no && (
    <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
      ICAI/CHA no. {l.ca_membership_no} (not verified)
    </div>
  )

  if (loadError) {
    return <Banner kind="error" text={loadError} />
  }
  if (!links) {
    return <div style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.body }}>Loading…</div>
  }

  const pending = links.filter(l => l.status === 'pending')
  const active = links.filter(l => l.status === 'accepted')

  return (
    <div>
      <p style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.body, marginTop: 0 }}>
        Your accountant (CA) can ask to see your export records. Nothing is shared until you accept.
      </p>

      {actionError && (
        <Banner kind="error" text={actionError} />
      )}

      {pending.length === 0 && active.length === 0 && (
        <div style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.body }}>
          No accountant has access to your data, and no requests are waiting.
        </div>
      )}

      {pending.length > 0 && (
        <>
          <h3 style={headingStyle}>Requests waiting for you</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
            {pending.map(l => (
              <div key={l.id} data-testid={`incoming-${l.id}`} style={rowStyle}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>{l.ca_display_name}</div>
                  <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{formatDate(l.added_at)}</div>
                  {membership(l)}
                </div>
                <Button variant="primary" size="sm" write disabled={busy === l.id} onClick={() => act(l, 'accept')}>
                  Accept
                </Button>
                <Button variant="secondary" size="sm" write disabled={busy === l.id} onClick={() => act(l, 'reject')}>
                  Reject
                </Button>
                <div style={noteStyle}>{acceptSentence(l.ca_display_name)}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {active.length > 0 && (
        <>
          <h3 style={headingStyle}>Accountants with access</h3>
          <p style={{ color: ds.colors.textMuted, fontSize: ds.fontSize.caption, marginTop: 0 }}>
            If you revoke access, the accountant immediately loses all access to your data.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
            {active.map(l => (
              <div key={l.id} data-testid={`incoming-${l.id}`} style={rowStyle}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>{l.ca_display_name}</div>
                  <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
                    Access since {formatDate(l.decided_at ?? l.added_at)}
                  </div>
                  {membership(l)}
                </div>
                <Button variant="secondary" size="sm" write disabled={busy === l.id} onClick={() => act(l, 'revoke')}>
                  Revoke
                </Button>
                {l.scope_version === 2 ? (
                  <div style={{ flexBasis: '100%' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm, fontSize: ds.fontSize.body, color: ds.colors.text }}>
                      <input
                        type="checkbox"
                        role="switch"
                        checked={l.can_write}
                        disabled={busy === l.id}
                        aria-disabled={locked || undefined}
                        aria-describedby={`ca-write-${l.id}`}
                        onChange={() => { if (!locked) act(l, 'write') }}
                      />
                      Can enter data
                    </label>
                    <div id={`ca-write-${l.id}`} style={noteStyle}>{writeSentence(l.ca_display_name)}</div>
                  </div>
                ) : (
                  <>
                    <div style={noteStyle}>{approveSentence(l.ca_display_name)}</div>
                    <Button variant="primary" size="sm" write disabled={busy === l.id} onClick={() => act(l, 'approve')}>
                      Approve wider access
                    </Button>
                  </>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
