// ============================================================================
// RolePrompt - the one-time role question for existing accounts (D-14). It
// writes companies.account_role on the user's own company and cannot be closed
// without an answer: once answered the role is no longer NULL, so it never
// returns.
// ============================================================================

import { useState } from 'react'
import { ds } from '@theme/ds'
import { supabase } from '@/lib/supabase'
import type { AccountRole } from '@/hooks/useAccountRole'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { Dialog } from '@/components/ds/Dialog'
import { TextField } from '@/components/ds/Field'
import { OptionCard } from '@/components/ds/OptionCard'
import { ACCOUNT_ROLES, MEMBERSHIP_LABEL, MEMBERSHIP_NOTE } from '@/components/account-roles'

export function RolePrompt({ companyId, holdsCaLinks, onSaved }: {
  companyId: string
  holdsCaLinks: boolean
  onSaved: (role: AccountRole) => void
}) {
  const [picked, setPicked] = useState<AccountRole | null>(null)
  const [number, setNumber] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const role = picked ?? (holdsCaLinks ? 'ca' : null)

  const save = async () => {
    if (!role) return
    setSaving(true)
    setFailed(false)
    try {
      const { data, error } = await supabase
        .from('companies')
        .update({ account_role: role, ...(role !== 'exporter' && { ca_membership_no: number.trim() || null }) })
        .eq('id', companyId)
        .select('id')
      // Row-level security drops an update with no error, so a changed row is the proof.
      if (!error && data?.length) {
        onSaved(role)
        return
      }
    } catch {
      // Told to the user below.
    }
    setSaving(false)
    setFailed(true)
  }

  return (
    <Dialog
      open
      title="What best describes you?"
      onClose={() => {}}
      closeDisabled
      footer={<Button write loading={saving} disabled={!role} onClick={save}>Save</Button>}
    >
      {failed && <Banner kind="error" text="Couldn't save your answer." onRetry={save} retryLabel="Try again" />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
        {ACCOUNT_ROLES.map(r => (
          <OptionCard key={r.id} selected={role === r.id} onSelect={() => setPicked(r.id)} title={r.label} description={r.description} />
        ))}
        {role !== null && role !== 'exporter' && (
          <div>
            <TextField id="rp-membership" label={MEMBERSHIP_LABEL} value={number} maxLength={40} onChange={e => setNumber(e.target.value)} />
            <p style={{ margin: `${ds.spacing.xs} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{MEMBERSHIP_NOTE}</p>
          </div>
        )}
      </div>
    </Dialog>
  )
}
