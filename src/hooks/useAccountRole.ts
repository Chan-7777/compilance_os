// ============================================================================
// useAccountRole - which menu and home the signed-in company gets (CA-03, D-13).
//
// The role is companies.account_role. A 'both' account also has a mode, kept per
// company in localStorage. While the role is NULL (not asked yet, D-14) the old
// "holds CA links" check keeps the CA home in the menu.
//
// The role and mode only choose screens. Access to client data is decided by
// row-level security, never here.
// ============================================================================

import { useCallback, useState } from 'react'
import { useCaAccount } from '@/hooks/useCaAccount'

export type AccountRole = 'exporter' | 'ca' | 'both'
export type AccountMode = 'exporter' | 'ca'

type RoleProfile = {
  company_id: string
  role: string
  company: { account_role?: string | null } | null
} | null

const modeKey = (companyId: string) => `cos_mode_${companyId}`
const asRole = (v: unknown): AccountRole | null => (v === 'exporter' || v === 'ca' || v === 'both' ? v : null)

export function useAccountRole(profile: RoleProfile, enabled: boolean) {
  const companyId = profile?.company_id ?? null
  // A role answered this session; the cached profile still carries the old value.
  const [saved, setSaved] = useState<{ companyId: string; role: AccountRole } | null>(null)
  const [chosen, setChosen] = useState<{ companyId: string; mode: AccountMode } | null>(null)

  const role = saved && saved.companyId === companyId ? saved.role : asRole(profile?.company?.account_role)
  const { isCa: legacyCaLinks, refresh: refreshCaLinks } = useCaAccount(companyId, enabled && role === null)

  const mode: AccountMode =
    chosen && chosen.companyId === companyId ? chosen.mode
    : companyId && localStorage.getItem(modeKey(companyId)) === 'ca' ? 'ca' : 'exporter'
  const isCaMode = role === 'ca' || (role === 'both' && mode === 'ca')

  const setMode = useCallback((next: AccountMode) => {
    if (!companyId) return
    localStorage.setItem(modeKey(companyId), next)
    setChosen({ companyId, mode: next })
  }, [companyId])

  const saveRole = useCallback((next: AccountRole) => {
    if (companyId) setSaved({ companyId, role: next })
  }, [companyId])

  const canManageAccountants = (profile?.role === 'owner' || profile?.role === 'admin') && role !== 'ca'

  return { role, mode, isCaMode, setMode, saveRole, legacyCaLinks, refreshCaLinks, canManageAccountants }
}
