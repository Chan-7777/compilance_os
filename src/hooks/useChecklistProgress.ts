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
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { translateLegacyKeys } from '@/lib/checklist-keys'
import type { SaveState } from '@/components/Banner'

export type ChecklistLoadState = 'loading' | 'ready' | 'failed'

const SAVE_DEBOUNCE_MS = 400

interface Options {
  companyId: string | null
  countryCode: string
  product: string
  /** False when there is no signed-in company or no database: ticks stay in memory only. */
  enabled: boolean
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

export function useChecklistProgress({ companyId, countryCode, product, enabled }: Options) {
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({})
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [loadState, setLoadState] = useState<ChecklistLoadState>(enabled && companyId ? 'loading' : 'ready')

  // The latest map lives in a ref so a toggle never reads a stale closure and
  // never has to send a request from inside a state updater.
  const latestRef = useRef<Record<string, boolean>>({})
  // Ticks made before the saved ones were read; laid over them once they are.
  const unsyncedRef = useRef<Record<string, boolean>>({})
  const loadStateRef = useRef<ChecklistLoadState>(loadState)
  const optionsRef = useRef({ companyId, countryCode, product, enabled })

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlightRef = useRef(false)
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)
  const loadSeqRef = useRef(0)
  const loadedCompanyRef = useRef<string | null>(companyId)

  const setLoad = useCallback((next: ChecklistLoadState) => {
    loadStateRef.current = next
    setLoadState(next)
  }, [])

  const runSave = useCallback(async () => {
    if (!optionsRef.current.enabled || !optionsRef.current.companyId || loadStateRef.current !== 'ready') return
    if (inFlightRef.current) {
      pendingRef.current = true
      return
    }
    inFlightRef.current = true
    let saved = false
    // A map that arrived while a save was out is sent after it settles; only the
    // last request's result decides the state.
    do {
      pendingRef.current = false
      setSaveState('saving')
      const { companyId: company, countryCode: country, product: prod } = optionsRef.current
      saved = await sendProgress(company as string, country, prod, latestRef.current)
    } while (pendingRef.current && mountedRef.current)
    inFlightRef.current = false
    if (mountedRef.current) setSaveState(saved ? 'saved' : 'failed')
  }, [])

  const scheduleSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void runSave()
    }, SAVE_DEBOUNCE_MS)
  }, [runSave])

  const load = useCallback(async () => {
    const { companyId: company, enabled: on } = optionsRef.current
    if (loadedCompanyRef.current !== company) {
      // A different company signed in: nothing of the previous one carries over.
      loadedCompanyRef.current = company
      latestRef.current = {}
      unsyncedRef.current = {}
      setCheckedItems({})
    }
    if (!on || !company) {
      setLoad('ready')
      return
    }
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
    const merged: Record<string, boolean> = {}
    for (const row of ordered) {
      Object.assign(merged, translateLegacyKeys(row.checked_items ?? {}, row.product ?? '', row.country_code ?? ''))
    }
    const unsynced = unsyncedRef.current
    const hadUnsynced = Object.keys(unsynced).length > 0
    unsyncedRef.current = {}
    const next = { ...merged, ...unsynced }
    latestRef.current = next
    setCheckedItems(next)
    setLoad('ready')
    if (hadUnsynced) {
      setSaveState('saving')
      scheduleSave()
    }
  }, [setLoad, scheduleSave])

  // Declared before the load effect so a load always sees the current options.
  useEffect(() => {
    optionsRef.current = { companyId, countryCode, product, enabled }
  }, [companyId, countryCode, product, enabled])

  useEffect(() => {
    mountedRef.current = true
    // Started on the next tick: load sets state, which an effect body should not do directly.
    void Promise.resolve().then(load)
    return () => {
      mountedRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [load, enabled, companyId])

  const toggle = useCallback((key: string) => {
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
    scheduleSave()
  }, [scheduleSave])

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
