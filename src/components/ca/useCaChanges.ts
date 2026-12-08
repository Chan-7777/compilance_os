// One change-history read per screen, once its rows are known (06-07, D-07).
import { useEffect, useState } from 'react'
import { loadCaChanges, type CaChange, type CaLogTable } from '@/lib/ca-write'

const NONE: Map<string, CaChange[]> = new Map()

export function useCaChanges(
  companyId: string | null, table: CaLogTable, rows: readonly { id: string }[],
): Map<string, CaChange[]> {
  const owner = `${companyId}|${table}`
  // Contents, not identity: a saved row is read again, a re-render is not.
  const stamp = JSON.stringify(rows)
  const [done, setDone] = useState<{ owner: string; map: Map<string, CaChange[]> } | null>(null)

  useEffect(() => {
    const ids = (JSON.parse(stamp) as { id: string }[]).map(r => r.id)
    if (!companyId || ids.length === 0) return
    let live = true
    loadCaChanges(companyId, table, ids).then(
      map => { if (live) setDone({ owner, map }) },
      error => { console.error('change history not shown', error) },
    )
    return () => { live = false }
  }, [companyId, table, owner, stamp])

  // A late answer for another company is never shown.
  return done?.owner === owner ? done.map : NONE
}
