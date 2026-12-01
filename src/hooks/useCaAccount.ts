// ============================================================================
// useCaAccount - is the signed-in account a CA account? (D-06)
//
// Until Phase 6 adds the CA sign-up role, a CA account is one that holds or has
// requested CA links: list_ca_links returns the caller's own links (every status),
// so any row means yes. No migration; Phase 6 replaces this with the role.
//
// Fails closed for visibility: while the read is loading, failed or rejected,
// isCa is false. The answer is stored with the company id it answered for, so a
// late answer for a previous company can never apply to the current one.
// ============================================================================

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

export function useCaAccount(companyId: string | null, enabled: boolean): { isCa: boolean; refresh: () => void } {
  const [answer, setAnswer] = useState<{ companyId: string; isCa: boolean } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!enabled || !companyId) return
    let cancelled = false
    supabase.rpc('list_ca_links').then(
      ({ data, error }) => {
        // A failed read leaves the previous answer as it was.
        if (cancelled || error || !Array.isArray(data)) return
        setAnswer({ companyId, isCa: data.length > 0 })
      },
      () => {},
    )
    return () => { cancelled = true }
  }, [companyId, enabled, reloadKey])

  const refresh = useCallback(() => setReloadKey(k => k + 1), [])
  const isCa = enabled && companyId !== null && answer?.companyId === companyId && answer.isCa
  return { isCa, refresh }
}
