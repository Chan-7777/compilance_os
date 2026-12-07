// ============================================================================
// CA Dashboard — Multi-client compliance overview for Chartered Accountants
// ============================================================================
//
// A CA requests access by email; the client accepts or rejects it from
// Settings -> Accountant access and can revoke it later. ca_relationships is
// private: every read and write goes through RPCs (migration
// 20260929000002_ca_consent.sql). Client data is shown only for accepted
// links, and RLS enforces the same.

import { ds } from '@theme/ds'
import { useState, useEffect, useCallback } from 'react'
import { Badge } from '@/components/Badge'
import type { BadgeVariant } from '@/components/Badge'
import { Input } from '@/components/Input'
import { Button } from '@/components/Button'
import { X } from 'lucide-react'
import { DsIcon } from '@/components/ds/icons'
import { colors, spacing, borderRadius, shadow } from '@theme/index'
import { supabase } from '@/lib/supabase'
import { unclaimedRodtepInr } from '@/lib/rodtep-claims'
import { formatMoneyCompact } from '@/lib/money'
import { NO_VALUE } from '@/lib/glyphs'
import { fetchShipmentLineFigures } from '@/lib/api'

type LinkStatus = 'pending' | 'accepted' | 'rejected' | 'revoked'

interface CaLink {
  id: string
  client_label: string | null
  requested_email: string | null
  status: LinkStatus
  added_at: string
  decided_at: string | null
  client_company_id: string | null
  scope_version?: number | null
}

interface ClientSummary {
  name: string
  plan: string
  criticalAlerts: number
  unclaimedRodtep: number
  unclaimedShipments: number
  pendingShipments: number
  lastActivity: string | null
}

// Must match the cool-down in request_ca_link / remove_ca_link.
const COOL_DOWN_DAYS = 30

const STATUS_LABEL: Record<LinkStatus, { text: string; variant: BadgeVariant }> = {
  pending: { text: 'Awaiting approval', variant: 'warning-soft' },
  accepted: { text: 'Active', variant: 'success-soft' },
  rejected: { text: 'Declined', variant: 'default' },
  revoked: { text: 'Revoked', variant: 'default' },
}

const REQUEST_SENT = "If that email has a ComplianceOS account, they'll see your request."

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** When a declined/revoked link may be removed, or null if it may be now. */
function removableFrom(link: CaLink): Date | null {
  if (link.status === 'pending' || link.status === 'accepted' || !link.decided_at) return null
  const from = new Date(new Date(link.decided_at).getTime() + COOL_DOWN_DAYS * 86_400_000)
  return from.getTime() > Date.now() ? from : null
}

export function CADashboard({ companyId, onLinksChange }: { companyId: string | null; onLinksChange?: () => void }) {
  const [links, setLinks] = useState<CaLink[]>([])
  const [summaries, setSummaries] = useState<Map<string, ClientSummary>>(new Map())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [label, setLabel] = useState('')
  const [sending, setSending] = useState(false)
  const [requestSent, setRequestSent] = useState(false)

  // A failed read shows an error, never "No clients linked yet" or ₹0
  // unclaimed for a client whose shipments could not be read.
  const loadFailed = useCallback(() => {
    setLoadError('Could not load your clients. Reload the page to try again.')
    setLoading(false)
  }, [])

  const loadClients = useCallback(async () => {
    setLoadError(null)
    const { data: rels, error: relsError } = await supabase.rpc('list_ca_links')
    if (relsError || !rels) { loadFailed(); return }
    const all = rels as CaLink[]

    const clientIds = all
      .filter(l => l.status === 'accepted' && l.client_company_id)
      .map(l => l.client_company_id as string)

    const next = new Map<string, ClientSummary>()
    if (clientIds.length > 0) {
      const { data: companies, error: companiesError } = await supabase
        .from('companies')
        .select('id, name, plan')
        .in('id', clientIds)
      if (companiesError || !companies) { loadFailed(); return }

      const { data: rodtepData, error: rodtepError } = await supabase
        .from('shipments')
        .select('id, company_id, hs_code, shipping_bill_no, rodtep_rate, rodtep_match_type, shipment_value, value_currency, rodtep_claimed, rodtep_claim_status, status, date')
        .in('company_id', clientIds)
        .not('hs_code', 'is', null)
      if (rodtepError || !rodtepData) { loadFailed(); return }

      // Client shipments with an issued commercial invoice are valued per line.
      const lineFigures = await fetchShipmentLineFigures(
        rodtepData.map((s: { id: string; date: string }) => ({ id: s.id, date: s.date }))
      ).catch(() => new Map<string, never>())

      for (const co of companies as Array<{ id: string; name: string; plan: string }>) {
        const coShipments = rodtepData.filter((s: { company_id: string }) => s.company_id === co.id)

        // Same rule and function as the client's own Dashboard and RoDTEP
        // Recovery screen (src/lib/rodtep-claims.ts).
        const { totalInr: unclaimedRodtep, count: unclaimedCount } = unclaimedRodtepInr(coShipments, lineFigures)

        next.set(co.id, {
          name: co.name,
          plan: co.plan ?? 'free',
          criticalAlerts: 0, // alerts come from fetchAlerts — keeping it lightweight here
          unclaimedRodtep,
          unclaimedShipments: unclaimedCount,
          pendingShipments: coShipments.filter(
            (s: { status: string }) => ['pending', 'preparing', 'in_progress'].includes(s.status)
          ).length,
          lastActivity: coShipments.map((s: { date: string }) => s.date).sort().reverse()[0] ?? null,
        })
      }
    }

    setLinks(all)
    setSummaries(next)
    setLoading(false)
  }, [loadFailed])

  useEffect(() => {
    if (companyId) loadClients()
  }, [companyId, loadClients])

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || sending) return
    setSending(true)
    setRequestSent(false)
    setActionError(null)
    const { error } = await supabase.rpc('request_ca_link', {
      p_email: email.trim(),
      p_label: label.trim() || null,
    })
    setSending(false)
    if (error) {
      setActionError(`Could not send the request. ${error.message ?? ''}`.trim())
      return
    }
    // The same answer whatever the email: nobody can learn from here
    // whether an address has an account.
    setRequestSent(true)
    setEmail('')
    setLabel('')
    await loadClients()
    onLinksChange?.()
  }

  async function handleRemove(linkId: string) {
    setActionError(null)
    const { data, error } = await supabase.rpc('remove_ca_link', { p_link_id: linkId })
    // An error, or 0 rows removed, is a failure: the row stays on screen.
    if (error || data !== 1) {
      setActionError('Could not remove this client. Reload the page and try again.')
      return
    }
    setLinks(prev => prev.filter(l => l.id !== linkId))
    onLinksChange?.()
  }

  const active = links
    .map(l => (l.status === 'accepted' && l.client_company_id ? summaries.get(l.client_company_id) : undefined))
    .filter((s): s is ClientSummary => Boolean(s))
  const totalUnclaimed = active.reduce((s, c) => s + c.unclaimedRodtep, 0)

  if (!companyId) {
    return (
      <div style={{ padding: spacing.lg, maxWidth: 900 }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, marginBottom: spacing.md, color: colors.text }}>
          CA Dashboard
        </h2>
        <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>Sign in and complete your company profile to see your clients.</div>
      </div>
    )
  }

  return (
    <div style={{ padding: spacing.lg, maxWidth: 900 }}>
      {/* Header */}
      <div style={{ marginBottom: spacing.xl }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0, marginBottom: spacing.xs, color: colors.text }}>
          CA Dashboard
        </h2>
        <p style={{ color: colors.textMuted, fontSize: '0.875rem', margin: 0 }}>
          All your client exporters in one view. Spot compliance gaps, unclaimed RoDTEP, and urgent alerts before they call you.
        </p>
      </div>

      {/* Summary bar */}
      {active.length > 0 && !loadError && (
        <div style={{
          display: 'flex', gap: spacing.md, flexWrap: 'wrap' as const,
          marginBottom: spacing.xl,
        }}>
          {[
            { label: 'Clients', value: String(active.length), color: colors.accent },
            { label: 'Total unclaimed RoDTEP', value: totalUnclaimed === 0 ? NO_VALUE : formatMoneyCompact(totalUnclaimed, 'INR', { maximumFractionDigits: 0 }), color: colors.status.success },
            { label: 'Active shipments', value: String(active.reduce((s, c) => s + c.pendingShipments, 0)), color: colors.primary },
          ].map(stat => (
            <div key={stat.label} style={{
              flex: '1 1 180px', padding: spacing.lg,
              backgroundColor: colors.white, border: `1px solid ${colors.border}`,
              borderTop: `2px solid ${stat.color}`,
              borderRadius: borderRadius.lg, boxShadow: shadow.sm,
            }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, textTransform: 'uppercase' as const, letterSpacing: '0.5px', color: colors.textMuted, marginBottom: spacing.xs }}>
                {stat.label}
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: stat.color, fontFamily: "'JetBrains Mono', monospace" }}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Request access */}
      <form onSubmit={handleRequest} style={{
        padding: spacing.lg, backgroundColor: colors.surface,
        border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg,
        marginBottom: spacing.xl, boxShadow: shadow.sm,
      }}>
        <strong style={{ color: colors.text, display: 'block', marginBottom: spacing.xs, fontSize: '0.875rem' }}>
          Request access to a client
        </strong>
        <p style={{ color: colors.textMuted, fontSize: '0.8rem', margin: 0, marginBottom: spacing.md }}>
          Your client approves the request from their own account. You see their data only after they accept, and they can revoke it at any time.
        </p>
        <div style={{ display: 'flex', gap: spacing.md, flexWrap: 'wrap' as const, alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 220px' }}>
            <Input
              id="ca-request-email"
              label="Client email"
              type="email"
              placeholder="owner@exporter.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              autoComplete="off"
            />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <Input
              id="ca-request-label"
              label="Label (optional)"
              placeholder="e.g. Shah Exports"
              value={label}
              onChange={e => setLabel(e.target.value)}
              maxLength={100}
            />
          </div>
          <Button type="submit" variant="primary" disabled={sending || !email.trim()}>
            {sending ? 'Sending…' : 'Request access'}
          </Button>
        </div>
        {requestSent && (
          <div role="status" style={{ marginTop: spacing.md, fontSize: '0.85rem', color: colors.text }}>
            {REQUEST_SENT}
          </div>
        )}
      </form>

      {actionError && (
        <div role="alert" style={{ color: colors.status.error, fontSize: '0.875rem', marginBottom: spacing.md }}>
          {actionError}
        </div>
      )}

      {/* Client cards */}
      {loadError ? (
        <div role="alert" style={{ color: colors.status.error, fontSize: '0.875rem' }}>{loadError}</div>
      ) : loading ? (
        <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>Loading clients…</div>
      ) : links.length === 0 ? (
        <div style={{
          padding: spacing.xl, textAlign: 'center' as const,
          backgroundColor: colors.surface, border: `1px solid ${colors.border}`,
          borderRadius: borderRadius.lg, color: colors.textMuted, fontSize: '0.875rem',
        }}>
          <strong style={{ color: colors.text, display: 'block', marginBottom: spacing.xs }}>
            No clients linked yet
          </strong>
          Request access above. Your client's data appears here once they accept.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' as const, gap: spacing.md }}>
          {links.map(link => {
            const client = link.status === 'accepted' && link.client_company_id
              ? summaries.get(link.client_company_id)
              : undefined
            const status = STATUS_LABEL[link.status]
            const waitUntil = removableFrom(link)
            const title = link.client_label || client?.name || link.requested_email || 'Client'
            return (
              <div key={link.id} data-testid={`ca-link-${link.id}`} style={{
                padding: spacing.lg, backgroundColor: colors.white,
                border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg,
                boxShadow: shadow.sm,
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: spacing.md, flexWrap: 'wrap' as const }}>
                  {/* Name + status */}
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontWeight: 600, fontSize: '1rem', color: colors.text, marginBottom: 2 }}>
                      {title}
                    </div>
                    {client && link.client_label && (
                      <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>{client.name}</div>
                    )}
                    {!client && link.requested_email && link.client_label && (
                      <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>{link.requested_email}</div>
                    )}
                    <div style={{ display: 'flex', gap: spacing.xs, marginTop: spacing.xs, flexWrap: 'wrap' as const }}>
                      <Badge variant={status.variant} size="sm">{status.text}</Badge>
                      {client && (
                        <Badge variant={client.plan === 'ca' || client.plan === 'professional' ? 'info-soft' : 'default'} size="sm">
                          {client.plan}
                        </Badge>
                      )}
                    </div>
                    <div style={{ marginTop: spacing.xs, fontSize: '0.72rem', color: colors.textMuted }}>
                      Requested {formatDate(link.added_at)}
                    </div>
                    {link.status === 'accepted' && link.scope_version === 1 && (
                      <div style={{ marginTop: spacing.xs, fontSize: ds.fontSize.caption, color: colors.textMuted }}>
                        Waiting for the client to approve wider access
                      </div>
                    )}
                  </div>

                  {/* Stats: accepted links only */}
                  {client && (
                    <div style={{ display: 'flex', gap: spacing.lg, flexWrap: 'wrap' as const }}>
                      <div style={{ textAlign: 'center' as const, minWidth: 80 }}>
                        <div style={{
                          fontSize: '1.25rem', fontWeight: 700,
                          color: client.unclaimedRodtep > 0 ? colors.status.success : colors.textMuted,
                          fontFamily: "'JetBrains Mono', monospace",
                        }}>
                          {client.unclaimedRodtep === 0 ? NO_VALUE : formatMoneyCompact(client.unclaimedRodtep, 'INR', { maximumFractionDigits: 0 })}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: colors.textMuted, marginTop: 2 }}>unclaimed RoDTEP</div>
                      </div>
                      <div style={{ textAlign: 'center' as const, minWidth: 60 }}>
                        <div style={{
                          fontSize: '1.25rem', fontWeight: 700,
                          color: client.pendingShipments > 0 ? colors.accent : colors.textMuted,
                          fontFamily: "'JetBrains Mono', monospace",
                        }}>
                          {client.pendingShipments || '—'}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: colors.textMuted, marginTop: 2 }}>active shipments</div>
                      </div>
                      <div style={{ textAlign: 'center' as const, minWidth: 60 }}>
                        <div style={{
                          fontSize: '1.25rem', fontWeight: 700,
                          color: client.criticalAlerts > 0 ? colors.risk.high : colors.textMuted,
                          fontFamily: "'JetBrains Mono', monospace",
                        }}>
                          {client.criticalAlerts || '—'}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: colors.textMuted, marginTop: 2 }}>critical alerts</div>
                      </div>
                    </div>
                  )}

                  {/* Remove: a declined or revoked link stays until its cool-down ends */}
                  {waitUntil ? (
                    <div style={{ fontSize: '0.72rem', color: colors.textMuted, alignSelf: 'flex-start' as const }}>
                      You can remove this after {formatDate(waitUntil.toISOString())}
                    </div>
                  ) : (
                    <button
                      onClick={() => handleRemove(link.id)}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        color: colors.textMuted, fontSize: '0.75rem', padding: '4px',
                        flexShrink: 0, alignSelf: 'flex-start' as const,
                      }}
                      title="Remove client"
                      aria-label="Remove client"
                    >
                      <DsIcon icon={X} size={16} />
                    </button>
                  )}
                </div>

                {client?.lastActivity && (
                  <div style={{ marginTop: spacing.sm, fontSize: '0.72rem', color: colors.textMuted }}>
                    Last shipment: {formatDate(client.lastActivity)}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
