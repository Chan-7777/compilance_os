// ============================================================================
// CA Dashboard — Multi-client compliance overview for Chartered Accountants
// ============================================================================

import { useState, useEffect, useCallback } from 'react'
import { Badge } from '@/components/Badge'
import { colors, spacing, borderRadius, shadow } from '@theme/index'
import { supabase } from '@/lib/supabase'
import { unclaimedRodtepInr } from '@/lib/rodtep-claims'
import { fetchShipmentLineFigures } from '@/lib/api'

interface ClientSummary {
  id: string
  companyId: string
  name: string
  label: string | null
  plan: string
  criticalAlerts: number
  overallRisk: 'high' | 'medium' | 'low' | null
  unclaimedRodtep: number
  unclaimedShipments: number
  pendingShipments: number
  lastActivity: string | null
}

export function CADashboard({ companyId }: { companyId: string | null }) {
  const [clients, setClients] = useState<ClientSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // A failed read shows an error, never "No clients linked yet" or ₹0
  // unclaimed for a client whose shipments could not be read.
  const loadFailed = useCallback(() => {
    setLoadError('Could not load your clients. Reload the page to try again.')
    setLoading(false)
  }, [])

  const loadClients = useCallback(async (caCompanyId: string) => {
    setLoadError(null)
    // Fetch all linked client companies
    const { data: rels, error: relsError } = await supabase
      .from('ca_relationships')
      .select('id, client_company_id, client_label')
      .eq('ca_company_id', caCompanyId)
    if (relsError || !rels) { loadFailed(); return }

    if (rels.length === 0) {
      setClients([])
      setLoading(false)
      return
    }

    const clientIds = rels.map((r: { client_company_id: string }) => r.client_company_id)

    // Fetch company names + plan
    const { data: companies, error: companiesError } = await supabase
      .from('companies')
      .select('id, name, plan')
      .in('id', clientIds)
    if (companiesError || !companies) { loadFailed(); return }

    // Fetch unclaimed RoDTEP per client
    const { data: rodtepData, error: rodtepError } = await supabase
      .from('shipments')
      .select('id, company_id, hs_code, shipping_bill_no, rodtep_rate, rodtep_match_type, shipment_value, value_currency, rodtep_claimed, rodtep_claim_status, status, date')
      .in('company_id', clientIds)
      .not('hs_code', 'is', null)
    if (rodtepError || !rodtepData) { loadFailed(); return }

    // Client shipments with an issued commercial invoice are valued per line.
    const lineFigures = await fetchShipmentLineFigures(
      (rodtepData ?? []).map((s: { id: string; date: string }) => ({ id: s.id, date: s.date }))
    ).catch(() => new Map<string, never>())

    const summaries: ClientSummary[] = (companies ?? []).map((co: { id: string; name: string; plan: string }) => {
      const rel = rels.find((r: { client_company_id: string; client_label: string | null }) => r.client_company_id === co.id)
      const coShipments = (rodtepData ?? []).filter((s: { company_id: string }) => s.company_id === co.id)

      // Same rule and function as the client's own Dashboard and RoDTEP
      // Recovery screen (src/lib/rodtep-claims.ts).
      const { totalInr: unclaimedRodtep, count: unclaimedCount } = unclaimedRodtepInr(coShipments, lineFigures)

      const pendingShipments = coShipments.filter(
        (s: { status: string }) => ['pending', 'preparing', 'in_progress'].includes(s.status)
      ).length

      const lastShipment = coShipments
        .map((s: { date: string }) => s.date)
        .sort()
        .reverse()[0] ?? null

      return {
        id: rel?.id ?? co.id,
        companyId: co.id,
        name: co.name,
        label: rel?.client_label ?? null,
        plan: co.plan ?? 'free',
        criticalAlerts: 0, // alerts come from fetchAlerts — keeping it lightweight here
        overallRisk: null,
        unclaimedRodtep,
        unclaimedShipments: unclaimedCount,
        pendingShipments,
        lastActivity: lastShipment,
      }
    })

    setClients(summaries)
    setLoading(false)
  }, [loadFailed])

  useEffect(() => {
    if (companyId) loadClients(companyId)
  }, [companyId, loadClients])

  async function handleRemoveClient(relationId: string) {
    await supabase.from('ca_relationships').delete().eq('id', relationId)
    setClients(prev => prev.filter(c => c.id !== relationId))
  }

  function formatINR(v: number): string {
    if (v >= 1_00_00_000) return `₹${(v / 1_00_00_000).toFixed(1)} Cr`
    if (v >= 1_00_000) return `₹${(v / 1_00_000).toFixed(1)} L`
    if (v === 0) return '—'
    return `₹${v.toLocaleString('en-IN')}`
  }

  const totalUnclaimed = clients.reduce((s, c) => s + c.unclaimedRodtep, 0)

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
      {clients.length > 0 && !loadError && (
        <div style={{
          display: 'flex', gap: spacing.md, flexWrap: 'wrap' as const,
          marginBottom: spacing.xl,
        }}>
          {[
            { label: 'Clients', value: String(clients.length), color: colors.accent },
            { label: 'Total unclaimed RoDTEP', value: formatINR(totalUnclaimed), color: colors.status.success },
            { label: 'Active shipments', value: String(clients.reduce((s, c) => s + c.pendingShipments, 0)), color: colors.primary },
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

      {/* Adding clients is paused (Run 3b): a link could name any company
          without its consent, and a link grants read access to the client's
          shipments and invoices. It returns once the client can approve. */}
      <div style={{
        padding: spacing.lg, backgroundColor: colors.surface,
        border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg,
        marginBottom: spacing.xl, boxShadow: shadow.sm,
        fontSize: '0.875rem', color: colors.textMuted,
      }}>
        <strong style={{ color: colors.text, display: 'block', marginBottom: spacing.xs }}>
          Adding clients is paused
        </strong>
        A client will soon approve each link from their own account before you can see their data.
        Until then no new clients can be added. Clients already linked are shown below, and you can remove them.
      </div>

      {/* Client cards */}
      {loadError ? (
        <div role="alert" style={{ color: colors.status.error, fontSize: '0.875rem' }}>{loadError}</div>
      ) : loading ? (
        <div style={{ color: colors.textMuted, fontSize: '0.875rem' }}>Loading clients…</div>
      ) : clients.length === 0 ? (
        <div style={{
          padding: spacing.xl, textAlign: 'center' as const,
          backgroundColor: colors.surface, border: `1px solid ${colors.border}`,
          borderRadius: borderRadius.lg, color: colors.textMuted, fontSize: '0.875rem',
        }}>
          <div style={{ fontSize: '1.5rem', marginBottom: spacing.sm }}>👥</div>
          <strong style={{ color: colors.text, display: 'block', marginBottom: spacing.xs }}>
            No clients linked yet
          </strong>
          Once clients can approve a link from their own account, you'll be able to add them here.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' as const, gap: spacing.md }}>
          {clients.map(client => (
            <div key={client.id} style={{
              padding: spacing.lg, backgroundColor: colors.white,
              border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg,
              boxShadow: shadow.sm,
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: spacing.md, flexWrap: 'wrap' as const }}>
                {/* Name + plan */}
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontWeight: 600, fontSize: '1rem', color: colors.text, marginBottom: 2 }}>
                    {client.label || client.name}
                  </div>
                  {client.label && (
                    <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>{client.name}</div>
                  )}
                  <Badge variant={client.plan === 'ca' || client.plan === 'professional' ? 'info-soft' : 'default'} size="sm">
                    {client.plan}
                  </Badge>
                </div>

                {/* Stats */}
                <div style={{ display: 'flex', gap: spacing.lg, flexWrap: 'wrap' as const }}>
                  <div style={{ textAlign: 'center' as const, minWidth: 80 }}>
                    <div style={{
                      fontSize: '1.25rem', fontWeight: 700,
                      color: client.unclaimedRodtep > 0 ? colors.status.success : colors.textMuted,
                      fontFamily: "'JetBrains Mono', monospace",
                    }}>
                      {formatINR(client.unclaimedRodtep)}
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

                {/* Remove button */}
                <button
                  onClick={() => handleRemoveClient(client.id)}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: colors.textMuted, fontSize: '0.75rem', padding: '4px',
                    flexShrink: 0, alignSelf: 'flex-start' as const,
                  }}
                  title="Remove client"
                  aria-label="Remove client"
                >
                  ✕
                </button>
              </div>

              {client.lastActivity && (
                <div style={{ marginTop: spacing.sm, fontSize: '0.72rem', color: colors.textMuted }}>
                  Last shipment: {new Date(client.lastActivity).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
