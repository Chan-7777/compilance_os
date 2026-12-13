// ============================================================================
// useChecklistProgress - saved checklist ticks (FIX-24)
//
// Loads the company's ticks, applies a tick locally at once, and saves the
// latest map with one awaited upsert. The save is debounced and only one is in
// flight at a time: a tick made meanwhile is sent after it settles, always as
// the latest map, so an older save can never overwrite a newer one.
//
// A save counts only when the database returns the row. A failed load or save
// is reported through loadState / saveState so the screen can say so and offer
// Retry. While the saved ticks could not be read, nothing is saved: writing the
// whole map then would replace ticks the user already has.
//
// A save that is still waiting on the debounce is flushed when the page is
// hidden or unloaded (pagehide), so a tick made a moment before a refresh or a
// tab close is not lost. That send is a keepalive request, which the browser
// lets finish after the page is gone; it uses the same row, the same conflict
// columns and the same "saved only when the row returns" rule as the normal save.
// A waiting save is also sent when the hook goes away (unmount, sign-out, a change
// of company), for the company it was made for.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { translateLegacyKeys } from '@/lib/checklist-keys'
import type { SaveState } from '@/components/Banner'

export type ChecklistLoadState = 'loading' | 'ready' | 'failed'

const SAVE_DEBOUNCE_MS = 400
// Browsers refuse a keepalive request whose body is over 64 KiB; stay under it.
const KEEPALIVE_MAX_BYTES = 60000

interface Options {
  companyId: string | null
  countryCode: string
  product: string
  /** False when there is no signed-in company or no database: ticks stay in memory only. */
  enabled: boolean
  /** Load the ticks and never write them (the accountant's client view). */
  readOnly?: boolean
  /** This country's row wins over newer ticks in other rows: for screens holding one store per destination. */
  ownRowWins?: boolean
}

interface ProgressRow {
  checked_items: Record<string, boolean> | null
  product: string | null
  country_code: string | null
  updated_at: string | null
}

/** One awaited upsert of the whole map. Saved only when the database returns the row. */
async function sendProgress(
  companyId: string,
  countryCode: string,
  product: string,
  checkedItems: Record<string, boolean>
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('checklist_progress')
      .upsert(
        { company_id: companyId, shipment_id: null, country_code: countryCode, product, checked_items: checkedItems },
        { onConflict: 'company_id,shipment_id,country_code' }
      )
      .select('id')
    const saved = !error && Array.isArray(data) && data.length > 0
    if (!saved) console.error('Checklist save failed:', error ?? 'no row returned')
    return saved
  } catch (err) {
    console.error('Checklist save failed:', err)
    return false
  }
}

interface ProgressWrite {
  company_id: string
  shipment_id: null
  country_code: string
  product: string
  checked_items: Record<string, boolean>
}

/**
 * The same upsert sendProgress makes, as a plain keepalive request so it can
 * outlive the page. Returns null without sending when the URL, the key or the
 * user's token is missing or the body is too large for keepalive; the caller
 * then uses the normal save. Otherwise resolves true only when the database
 * returns the row. Only the project's own Supabase URL is contacted, and
 * nothing here logs the token.
 */
function sendProgressKeepalive(row: ProgressWrite, accessToken: string | null): Promise<boolean> | null {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!baseUrl || !anonKey || !accessToken) return null
  const body = JSON.stringify(row)
  if (new TextEncoder().encode(body).length > KEEPALIVE_MAX_BYTES) return null
  const url = `${String(baseUrl).replace(/\/+$/, '')}/rest/v1/checklist_progress?on_conflict=company_id,shipment_id,country_code&select=id`
  return (async () => {
    try {
      const res = await fetch(url, {
        method: 'POST',
        keepalive: true,
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body,
      })
      if (!res.ok) {
        console.error('Checklist save failed:', res.status ?? 'request not ok')
        return false
      }
      const data: unknown = await res.json()
      const saved = Array.isArray(data) && data.length > 0
      if (!saved) console.error('Checklist save failed:', 'no row returned')
      return saved
    } catch (err) {
      console.error('Checklist save failed:', err)
      return false
    }
  })()
}

export function useChecklistProgress({ companyId, countryCode, product, enabled, readOnly = false, ownRowWins = false }: Options) {
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({})
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [loadState, setLoadState] = useState<ChecklistLoadState>(enabled && companyId ? 'loading' : 'ready')

  // The latest map lives in a ref so a toggle never reads a stale closure and
  // never has to send a request from inside a state updater.
  const latestRef = useRef<Record<string, boolean>>({})
  // Ticks made before the saved ones were read; laid over them once they are.
  const unsyncedRef = useRef<Record<string, boolean>>({})
  const loadStateRef = useRef<ChecklistLoadState>(loadState)
  const optionsRef = useRef({ companyId, countryCode, product, enabled, ownRowWins })

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlightRef = useRef(false)
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)
  const loadSeqRef = useRef(0)
  const loadedCompanyRef = useRef<string | null>(companyId)
  // The signed-in user's access token, for the keepalive request only. A ref, never state, never logged.
  const tokenRef = useRef<string | null>(null)
  // The map object last confirmed saved, and the one last handed to a keepalive
  // request: a hide event sends neither of them again.
  const confirmedMapRef = useRef<Record<string, boolean> | null>(null)
  const keepaliveMapRef = useRef<Record<string, boolean> | null>(null)

  const setLoad = useCallback((next: ChecklistLoadState) => {
    loadStateRef.current = next
    setLoadState(next)
  }, [])

  // Keeps the previous token when the session cannot be read; never throws into toggle or load.
  const refreshToken = useCallback(() => {
    void Promise.resolve()
      .then(() => supabase.auth.getSession())
      .then(({ data }) => { tokenRef.current = data?.session?.access_token ?? null })
      .catch(() => {})
  }, [])

  const runSave = useCallback(async () => {
    for (;;) {
      const { companyId: startCompany, enabled: startEnabled } = optionsRef.current
      if (!startEnabled || !startCompany || loadStateRef.current !== 'ready') {
        // Nothing can be saved now: do not leave the status on 'saving'. An earlier 'failed' keeps its Retry.
        if (mountedRef.current) setSaveState(prev => (prev === 'saving' ? 'idle' : prev))
        return
      }
      if (inFlightRef.current) {
        pendingRef.current = true
        return
      }
      inFlightRef.current = true
      let saved = false
      // A map that arrived while a save was out is sent after it settles; only the
      // last request's result decides the state. The loop belongs to the company it
      // started for: a map is never sent under another company (it still goes out
      // after an unmount, which is what lets cleanup flush a waiting tick).
      do {
        pendingRef.current = false
        if (mountedRef.current) setSaveState('saving')
        const { countryCode: country, product: prod } = optionsRef.current
        const map = latestRef.current
        saved = await sendProgress(startCompany, country, prod, map)
        if (saved && optionsRef.current.companyId === startCompany) confirmedMapRef.current = map
      } while (pendingRef.current && optionsRef.current.enabled && optionsRef.current.companyId === startCompany)
      inFlightRef.current = false
      if (!pendingRef.current) {
        if (mountedRef.current) setSaveState(saved ? 'saved' : 'failed')
        return
      }
      // The company (or the enabled flag) changed while a save was asked for behind
      // this one. Go round once more: the guards above read the current options, so
      // it is sent under the new company, or not at all, and never under the old one.
      pendingRef.current = false
    }
  }, [])

  // Sends the newest unsaved map at once, for when the page is hidden or unloaded.
  const flushOnHide = useCallback(() => {
    const { companyId: company, countryCode: country, product: prod, enabled: on } = optionsRef.current
    if (!on || !company || loadStateRef.current !== 'ready') return
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const map = latestRef.current
    if (map === confirmedMapRef.current || map === keepaliveMapRef.current) return
    keepaliveMapRef.current = map
    // A page that stays alive must still end with the newest map written last.
    if (inFlightRef.current) pendingRef.current = true
    const sent = sendProgressKeepalive(
      { company_id: company, shipment_id: null, country_code: country, product: prod, checked_items: map },
      tokenRef.current
    )
    if (!sent) {
      // No token, URL or room for keepalive: the normal save is the best that is left.
      void runSave()
      return
    }
    void sent.then(saved => {
      if (saved && optionsRef.current.companyId === company) confirmedMapRef.current = map
      if (!mountedRef.current || latestRef.current !== map) return
      setSaveState(saved ? 'saved' : 'failed')
    })
  }, [runSave])

  const scheduleSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void runSave()
    }, SAVE_DEBOUNCE_MS)
  }, [runSave])

  const load = useCallback(async () => {
    const { companyId: company, enabled: on, countryCode: own, ownRowWins: ownWins } = optionsRef.current
    if (loadedCompanyRef.current !== company) {
      // A different company signed in: nothing of the previous one carries over.
      loadedCompanyRef.current = company
      latestRef.current = {}
      unsyncedRef.current = {}
      confirmedMapRef.current = null
      setCheckedItems({})
    }
    if (!on || !company) {
      setLoad('ready')
      return
    }
    refreshToken()
    const seq = ++loadSeqRef.current
    setLoad('loading')
    let rows: ProgressRow[] | null = null
    try {
      const { data, error } = await supabase
        .from('checklist_progress')
        .select('checked_items, product, country_code, updated_at')
        .eq('company_id', company)
        .order('updated_at', { ascending: true })
      if (error) console.error('Checklist load failed:', error)
      else rows = (data ?? []) as ProgressRow[]
    } catch (err) {
      console.error('Checklist load failed:', err)
    }
    if (!mountedRef.current || seq !== loadSeqRef.current) return
    if (!rows) {
      setLoad('failed')
      return
    }
    // Oldest first, so the newest value of a key wins. Sorted here as well as in
    // the query so the rule does not depend on the database's row order.
    const ordered = [...rows].sort((a, b) => String(a.updated_at ?? '').localeCompare(String(b.updated_at ?? '')))
    // A stable sort: the other rows stay oldest first, this country's row is laid on last.
    if (ownWins) ordered.sort((a, b) => Number(a.country_code === own) - Number(b.country_code === own))
    const merged: Record<string, boolean> = {}
    for (const row of ordered) {
      Object.assign(merged, translateLegacyKeys(row.checked_items ?? {}, row.product ?? '', row.country_code ?? ''))
    }
    const unsynced = unsyncedRef.current
    const hadUnsynced = Object.keys(unsynced).length > 0
    unsyncedRef.current = {}
    const next = { ...merged, ...unsynced }
    latestRef.current = next
    if (!hadUnsynced) confirmedMapRef.current = next
    setCheckedItems(next)
    setLoad('ready')
    if (hadUnsynced) {
      setSaveState('saving')
      scheduleSave()
    }
  }, [setLoad, scheduleSave, refreshToken])

  // Declared before the load effect so a load always sees the current options.
  useEffect(() => {
    optionsRef.current = { companyId, countryCode, product, enabled, ownRowWins }
  }, [companyId, countryCode, product, enabled, ownRowWins])

  useEffect(() => {
    mountedRef.current = true
    // Started on the next tick: load sets state, which an effect body should not do directly.
    void Promise.resolve().then(load)
    return () => {
      mountedRef.current = false
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
        // A waiting save is sent now, not dropped. This runs before the options
        // effect updates optionsRef, so it goes to the company the tick was made for.
        void runSave()
      }
    }
  }, [load, runSave, enabled, companyId])

  // A save still waiting on the debounce must not be lost when the page goes away.
  // pagehide and visibilitychange are the reliable unload signals and, unlike
  // beforeunload, do not stop the back/forward cache.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushOnHide()
    }
    window.addEventListener('pagehide', flushOnHide)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('pagehide', flushOnHide)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [flushOnHide])

  const toggle = useCallback((key: string) => {
    if (readOnly) return
    const next = { ...latestRef.current, [key]: !latestRef.current[key] }
    latestRef.current = next
    setCheckedItems(next)
    const { companyId: company, enabled: on } = optionsRef.current
    if (!on || !company) return
    if (loadStateRef.current !== 'ready') {
      unsyncedRef.current = { ...unsyncedRef.current, [key]: next[key] }
      return
    }
    setSaveState('saving')
    refreshToken()
    scheduleSave()
  }, [scheduleSave, refreshToken, readOnly])

  const retrySave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    void runSave()
  }, [runSave])

  const reload = useCallback(() => { void load() }, [load])

  return { checkedItems, toggle, saveState, loadState, retrySave, reload }
}
