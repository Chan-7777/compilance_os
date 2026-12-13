// The exporter's checklist, grouped by shipment (D-09, D-10). Ticks are stored per
// destination country, never per shipment, so a requirement shared by several
// shipments of one destination has one tick.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { EmptyState } from '@/components/ds/EmptyState'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { PAGE_TITLES } from '@/components/page-titles'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { useChecklistProgress } from '@/hooks/useChecklistProgress'
import { fetchChecklist } from '@/lib/api'
import { groupTitle, type ShipmentGroup } from '@/lib/shipment-groups'
import type { ChecklistItem, CountryCode } from '@/types'
import type { LoadStatus } from './Dashboard'
import { Checklist } from './Checklist'

interface Count { done: number; total: number }

interface Shared {
  companyId: string | null
  enabled: boolean
  /** AI items already paid for, keyed `${hsCode}|${destination}`. */
  aiItems: Record<string, ChecklistItem[]>
  /** Left out where no AI items can be bought (an accountant's client view). */
  onGenerateAi?: (hsCode: string, destination: CountryCode, requestKey: string) => Promise<void>
  /** Show the saved ticks and never write them. */
  readOnly?: boolean
}

export interface ChecklistByShipmentProps extends Shared {
  groups: ShipmentGroup[]
  loadStatus?: LoadStatus
  onRetryLoad?: () => void
  onGoShipments: () => void
}

function DestinationChecklist({ country, groups, companyId, enabled, aiItems, onGenerateAi, readOnly, onCount }: Shared & {
  country: CountryCode
  groups: ShipmentGroup[]
  onCount: (country: string, count: Count) => void
}) {
  const { checkedItems, toggle, saveState, loadState, retrySave, reload } = useChecklistProgress({
    companyId, countryCode: country, product: groups[0].product, enabled, readOnly, ownRowWins: true,
  })
  const [lists, setLists] = useState<ChecklistItem[][] | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all(groups.map(g => fetchChecklist(
      g.product, country, g.hsCode ?? undefined, undefined, [country], aiItems[`${g.hsCode}|${country}`] ?? [],
    )))
      .then(data => { if (!cancelled) setLists(data.map(d => (d.items ?? []) as ChecklistItem[])) })
      .catch(() => { if (!cancelled) setLists(groups.map(() => [])) })
    return () => { cancelled = true }
  }, [groups, country, aiItems])

  const { shared, appliesTo, own, ids } = useMemo(() => {
    const seen = new Map<string, { item: ChecklistItem; names: string[]; count: number }>()
    lists?.forEach((items, i) => {
      for (const item of items) {
        const entry = seen.get(String(item.id)) ?? { item, names: [], count: 0 }
        entry.count += 1
        entry.names.push(...(groups[i]?.shipmentNames ?? []))
        seen.set(String(item.id), entry)
      }
    })
    const both = [...seen].filter(([, e]) => e.count > 1)
    return {
      shared: both.map(([, e]) => e.item),
      appliesTo: Object.fromEntries(both.map(([id, e]) => [id, e.names.join(', ')])),
      own: (lists ?? []).map(items => items.filter(item => seen.get(String(item.id))?.count === 1)),
      ids: [...seen.keys()],
    }
  }, [lists, groups])

  const done = ids.filter(id => checkedItems[id]).length
  useEffect(() => { onCount(country, { done, total: ids.length }) }, [country, done, ids.length, onCount])

  if (!lists) return <StateLoading />
  const section = { selectedCountries: [country], checkedItems, onToggleItem: (id: string | number) => toggle(String(id)) }
  return (
    <>
      {loadState === 'failed' && <Banner kind="error" text="Couldn't load your saved ticks." onRetry={reload} />}
      {saveState === 'failed' && <Banner kind="error" text="Couldn't save your last change." onRetry={retrySave} />}
      {shared.length > 0 && (
        <Checklist
          {...section}
          heading={`Shared by several shipments to ${country}`}
          selectedProduct={`Shipments to ${country}`}
          checklist={shared}
          appliesTo={appliesTo}
        />
      )}
      {groups.map((g, i) => (
        <Checklist
          {...section}
          key={g.key}
          heading={`${groupTitle(g)}: ${g.shipmentNames.join(', ')}`}
          selectedProduct={PRODUCT_CATEGORIES.find(p => p.id === g.product)?.label ?? g.product}
          selectedHsCode={g.hsCode}
          checklist={own[i] ?? []}
          onGenerateAi={onGenerateAi && g.hsCode ? key => onGenerateAi(g.hsCode as string, country, key) : undefined}
          aiGenerated={Boolean(aiItems[`${g.hsCode}|${country}`])}
        />
      ))}
    </>
  )
}

export function ChecklistByShipment({ groups, loadStatus = 'ready', onRetryLoad, onGoShipments, ...shared }: ChecklistByShipmentProps) {
  const [counts, setCounts] = useState<Record<string, Count>>({})
  const onCount = useCallback((country: string, count: Count) => {
    setCounts(prev => (prev[country]?.done === count.done && prev[country]?.total === count.total ? prev : { ...prev, [country]: count }))
  }, [])
  const destinations = useMemo(() => {
    const map = new Map<string, ShipmentGroup[]>()
    for (const g of groups) map.set(g.destination, [...(map.get(g.destination) ?? []), g])
    return [...map]
  }, [groups])

  const done = destinations.reduce((n, [c]) => n + (counts[c]?.done ?? 0), 0)
  const total = destinations.reduce((n, [c]) => n + (counts[c]?.total ?? 0), 0)

  let body: React.ReactNode
  if (loadStatus === 'loading') body = <StateLoading />
  else if (loadStatus === 'failed') body = <Banner kind="error" text="Couldn't load your shipments." onRetry={onRetryLoad} />
  else if (groups.length === 0) {
    body = <EmptyState title="Add a shipment to see its checklist" description="The checklist follows each shipment's HS code and destination." actionLabel="Go to Shipments" onAction={onGoShipments} />
  } else {
    body = (
      <>
        <p style={{ margin: `0 0 ${ds.spacing.lg}`, color: ds.colors.text, fontSize: ds.fontSize.body }}>
          {done} of {total} items done across your open shipments
        </p>
        {destinations.map(([country, own]) => (
          <DestinationChecklist key={country} {...shared} country={country as CountryCode} groups={own} onCount={onCount} />
        ))}
      </>
    )
  }

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES.checklist} />
      {body}
    </PageShell>
  )
}
