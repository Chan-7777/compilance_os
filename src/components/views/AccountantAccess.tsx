// ============================================================================
// Accountant access — the client side of CA consent (Settings, owner/admin)
// ============================================================================
//
// A CA's request appears here; an owner or admin accepts or rejects it, and
// can revoke an accountant at any time. The database enforces the same rules
// (respond_ca_link / revoke_ca_link, migration 20260929000002_ca_consent.sql).

import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/Button'
import { colors, spacing, borderRadius } from '@theme/index'
import { supabase } from '@/lib/supabase'

interface IncomingLink {
  id: string
  ca_display_name: string
  status: 'pending' | 'accepted'
  added_at: string
  decided_at: string | null
}

type Action = 'accept' | 'reject' | 'revoke'

const FAILED: Record<Action, string> = {
  accept: 'Could not accept the request. Reload the page and try again.',
  reject: 'Could not reject the request. Reload the page and try again.',
  revoke: 'Could not revoke access. Reload the page and try again.',
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function AccountantAccess({ onChange }: { onChange?: () => void }) {
  const [links, setLinks] = useState<IncomingLink[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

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
    const { error } = action === 'revoke'
      ? await supabase.rpc('revoke_ca_link', { p_link_id: link.id })
      : await supabase.rpc('respond_ca_link', { p_link_id: link.id, p_accept: action === 'accept' })
    setBusy(null)
    if (error) {
      setActionError(FAILED[action])
      return
    }
    await load()
    onChange?.()
  }

  const rowStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap',
    padding: spacing.md, border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.md, backgroundColor: colors.white,
  }
  const headingStyle: React.CSSProperties = {
    fontSize: '0.8rem', fontWeight: 600, color: colors.textMuted,
    textTransform: 'uppercase', letterSpacing: '0.5px', margin: `${spacing.lg} 0 ${spacing.sm}`,
  }

  if (loadError) {
    return <div role="alert" style={{ color: colors.status.error, fontSize: '0.875rem' }}>{loadError}</div>
  }
  if (!links) {
    return <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>Loading…</div>
  }

  const pending = links.filter(l => l.status === 'pending')
  const active = links.filter(l => l.status === 'accepted')

  return (
    <div>
      <p style={{ color: colors.textMuted, fontSize: '0.875rem', marginTop: 0 }}>
        Your accountant (CA) can ask to see your shipments and invoices. Nothing is shared until you accept.
      </p>

      {actionError && (
        <div role="alert" style={{ color: colors.status.error, fontSize: '0.875rem', marginBottom: spacing.md }}>
          {actionError}
        </div>
      )}

      {pending.length === 0 && active.length === 0 && (
        <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>
          No accountant has access to your data, and no requests are waiting.
        </div>
      )}

      {pending.length > 0 && (
        <>
          <h4 style={headingStyle}>Requests waiting for you</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm }}>
            {pending.map(l => (
              <div key={l.id} data-testid={`incoming-${l.id}`} style={rowStyle}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontWeight: 600, color: colors.text }}>{l.ca_display_name}</div>
                  <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>{formatDate(l.added_at)}</div>
                </div>
                <Button variant="primary" size="sm" disabled={busy === l.id} onClick={() => act(l, 'accept')}>
                  Accept
                </Button>
                <Button variant="secondary" size="sm" disabled={busy === l.id} onClick={() => act(l, 'reject')}>
                  Reject
                </Button>
              </div>
            ))}
          </div>
        </>
      )}

      {active.length > 0 && (
        <>
          <h4 style={headingStyle}>Accountants with access</h4>
          <p style={{ color: colors.textMuted, fontSize: '0.8rem', marginTop: 0 }}>
            If you revoke access, the accountant immediately loses access to your shipments and invoices.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm }}>
            {active.map(l => (
              <div key={l.id} data-testid={`incoming-${l.id}`} style={rowStyle}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontWeight: 600, color: colors.text }}>{l.ca_display_name}</div>
                  <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                    Access since {formatDate(l.decided_at ?? l.added_at)}
                  </div>
                </div>
                <Button variant="secondary" size="sm" disabled={busy === l.id} onClick={() => act(l, 'revoke')}>
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
