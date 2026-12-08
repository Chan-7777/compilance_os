// ============================================================================
// AccountRoleSetting - change the "What best describes you?" answer later. It
// writes companies.account_role on the user's own company. The role only
// chooses screens; access to client data is decided by row-level security.
// ============================================================================

import { useState } from 'react'
import { ds } from '@theme/ds'
import { supabase } from '@/lib/supabase'
import type { AccountRole } from '@/hooks/useAccountRole'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { TextField } from '@/components/ds/Field'
import { OptionCard } from '@/components/ds/OptionCard'
import { ACCOUNT_ROLES, MEMBERSHIP_LABEL, MEMBERSHIP_NOTE } from '@/components/account-roles'

export function AccountRoleSetting({ companyId, role, onSaved }: {
  companyId: string
  role: AccountRole
  onSaved: (role: AccountRole) => void
}) {
  const [picked, setPicked] = useState<AccountRole>(role)
  const [number, setNumber] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const save = async () => {
    setSaving(true)
    setFailed(false)
    // An empty box keeps whatever number is already saved.
    const membership = picked !== 'exporter' && number.trim()
    try {
      const { data, error } = await supabase
        .from('companies')
        .update({ account_role: picked, ...(membership && { ca_membership_no: membership }) })
        .eq('id', companyId)
        .select('id')
      // Row-level security drops an update with no error, so a changed row is the proof.
      if (!error && data?.length) onSaved(picked)
      else setFailed(true)
    } catch {
      setFailed(true)
    }
    setSaving(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      {failed && <Banner kind="error" text="Couldn't change your role." onRetry={save} retryLabel="Try again" />}
      {ACCOUNT_ROLES.map(r => (
        <OptionCard key={r.id} selected={picked === r.id} onSelect={() => setPicked(r.id)} title={r.label} description={r.description} />
      ))}
      {picked !== 'exporter' && picked !== role && (
        <div>
          <TextField id="ars-membership" label={MEMBERSHIP_LABEL} value={number} maxLength={40} onChange={e => setNumber(e.target.value)} />
          <p style={{ margin: `${ds.spacing.xs} 0 0`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{MEMBERSHIP_NOTE}</p>
        </div>
      )}
      <div>
        <Button write loading={saving} disabled={picked === role} onClick={save}>Save role</Button>
      </div>
    </div>
  )
}
