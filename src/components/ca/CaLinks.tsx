// The accountant's access requests (run 3c): ask a client by email, see each
// request's status, remove old ones. ca_relationships is private: every read
// and write goes through RPCs (migration 20260929000002_ca_consent.sql).
import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge, type BadgeVariant } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { TextField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { supabase } from '@/lib/supabase'
import { formatDate } from '@/lib/date'

type LinkStatus = 'pending' | 'accepted' | 'rejected' | 'revoked'

export interface CaLink {
  id: string
  client_label: string | null
  requested_email: string | null
  status: LinkStatus
  added_at: string
  decided_at: string | null
  client_company_id: string | null
  scope_version?: number | null
}

export interface LinkedClient {
  name: string
  plan: string
  activeShipments: number
  lastShipment: string | null
}

// Must match the cool-down in request_ca_link / remove_ca_link.
const COOL_DOWN_DAYS = 30

const STATUS: Record<LinkStatus, { text: string; variant: BadgeVariant }> = {
  pending: { text: 'Awaiting approval', variant: 'warning' },
  accepted: { text: 'Active', variant: 'success' },
  rejected: { text: 'Declined', variant: 'neutral' },
  revoked: { text: 'Revoked', variant: 'neutral' },
}

const REQUEST_SENT = "If that email has a ComplianceOS account, they'll see your request."

const muted = { margin: 0, fontSize: ds.fontSize.caption, color: ds.colors.textMuted } as const
const panel = {
  padding: ds.spacing.md, background: ds.colors.surface,
  border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base,
} as const
const heading = { margin: 0, fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong } as const

/** When a declined or revoked link may be removed, or null if it may be now. */
function removableFrom(link: CaLink): Date | null {
  if (link.status === 'pending' || link.status === 'accepted' || !link.decided_at) return null
  const from = new Date(new Date(link.decided_at).getTime() + COOL_DOWN_DAYS * 86_400_000)
  return from.getTime() > Date.now() ? from : null
}

export function RequestAccess({ onSent }: { onSent: () => void }) {
  const [email, setEmail] = useState('')
  const [label, setLabel] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || sending) return
    setSending(true)
    setSent(false)
    setError(null)
    const res = await supabase.rpc('request_ca_link', { p_email: email.trim(), p_label: label.trim() || null })
    setSending(false)
    if (res.error) {
      setError(`Could not send the request. ${res.error.message ?? ''}`.trim())
      return
    }
    // The same answer whatever the email: nobody can learn from here whether an address has an account.
    setSent(true)
    setEmail('')
    setLabel('')
    onSent()
  }

  return (
    <form onSubmit={submit} style={panel}>
      <h2 style={heading}>Request access to a client</h2>
      <p style={{ ...muted, marginBottom: ds.spacing.md }}>
        Your client approves the request from their own account. You see their data only after they accept, and they can revoke it at any time.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.md, alignItems: 'flex-end' }}>
        <div style={{ flex: '2 1 220px' }}>
          <TextField id="ca-request-email" label="Client email" type="email" placeholder="owner@exporter.com"
            value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" />
        </div>
        <div style={{ flex: '1 1 160px' }}>
          <TextField id="ca-request-label" label="Label (optional)" placeholder="e.g. Shah Exports"
            value={label} onChange={e => setLabel(e.target.value)} maxLength={100} />
        </div>
        <Button type="submit" disabled={sending || !email.trim()}>{sending ? 'Sending…' : 'Request access'}</Button>
      </div>
      {sent && <p role="status" style={{ margin: `${ds.spacing.md} 0 0` }}>{REQUEST_SENT}</p>}
      {error && <p role="alert" style={{ margin: `${ds.spacing.md} 0 0`, color: ds.colors.destructive }}>{error}</p>}
    </form>
  )
}

export function LinkList({ links, clients, onRemoved }: {
  links: CaLink[]
  /** Details of accepted clients that have loaded, by company id. */
  clients: ReadonlyMap<string, LinkedClient>
  onRemoved: (linkId: string) => void
}) {
  const [error, setError] = useState<string | null>(null)

  async function remove(linkId: string) {
    setError(null)
    const res = await supabase.rpc('remove_ca_link', { p_link_id: linkId })
    // An error, or 0 rows removed, is a failure: the row stays on screen.
    if (res.error || res.data !== 1) {
      setError('Could not remove this client. Reload the page and try again.')
      return
    }
    onRemoved(linkId)
  }

  if (links.length === 0) return null

  return (
    <section style={panel}>
      <h2 style={heading}>Access requests and links</h2>
      {error && <p role="alert" style={{ color: ds.colors.destructive }}>{error}</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {links.map(link => {
          const client = link.status === 'accepted' && link.client_company_id ? clients.get(link.client_company_id) : undefined
          const status = STATUS[link.status]
          const waitUntil = removableFrom(link)
          return (
            <li key={link.id} data-testid={`ca-link-${link.id}`} style={{
              display: 'flex', flexWrap: 'wrap', gap: ds.spacing.md, alignItems: 'flex-start',
              padding: `${ds.spacing.md} 0`, borderBottom: `1px solid ${ds.colors.divider}`,
            }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontWeight: ds.fontWeight.strong, overflowWrap: 'anywhere' }}>
                  {link.client_label || client?.name || link.requested_email || 'Client'}
                </div>
                {client && link.client_label && <p style={muted}>{client.name}</p>}
                {!client && link.requested_email && link.client_label && <p style={muted}>{link.requested_email}</p>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.xs, margin: `${ds.spacing.xs} 0` }}>
                  <Badge variant={status.variant}>{status.text}</Badge>
                  {client && <Badge>{client.plan}</Badge>}
                </div>
                <p style={muted}>Requested {formatDate(link.added_at)}</p>
                {client && <p style={muted}>Active shipments: {client.activeShipments}</p>}
                {client?.lastShipment && <p style={muted}>Last shipment: {formatDate(client.lastShipment)}</p>}
                {link.status === 'accepted' && link.scope_version === 1 && (
                  <p style={muted}>Waiting for the client to approve wider access</p>
                )}
              </div>
              {waitUntil ? (
                <p style={muted}>You can remove this after {formatDate(waitUntil.toISOString())}</p>
              ) : (
                <Button variant="ghost" size="sm" onClick={() => remove(link.id)} title="Remove client" aria-label="Remove client">
                  <DsIcon icon={X} size={16} />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
