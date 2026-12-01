import type { ViewType } from '@/types'

/** One flat URL per screen (D-02). Typed over ViewType so a new view without a URL fails tsc. */
export const VIEW_PATHS: Readonly<Record<ViewType, string>> = {
  dashboard: '/dashboard',
  risk: '/risk',
  checklist: '/checklist',
  alerts: '/alerts',
  fta: '/fta',
  shipments: '/shipments',
  'doc-review': '/doc-review',
  'ca-dashboard': '/ca-dashboard',
  settings: '/settings',
  'label-validator': '/label-validator',
  'eu-compliance': '/eu-compliance',
  invoices: '/invoices',
  masters: '/masters',
  rodtep: '/rodtep',
  'igst-tracker': '/igst-tracker',
  'brc-firc': '/brc-firc',
  'license-tracker': '/license-tracker',
  'contract-review': '/contract-review',
  upgrade: '/upgrade',
}

export const HOME_PATH = VIEW_PATHS.dashboard

/** Views that own a sub-path (Phase 4 puts the shipment page under /shipments/<id>). */
const NESTED_VIEWS: ReadonlySet<ViewType> = new Set<ViewType>(['shipments'])

export function pathFor(view: ViewType): string {
  return VIEW_PATHS[view]
}

export function viewForPath(pathname: string): ViewType | null {
  const clean = pathname.split(/[?#]/)[0].toLowerCase().replace(/\/+$/, '')
  if (clean === '') return null
  for (const view of Object.keys(VIEW_PATHS) as ViewType[]) {
    const p = VIEW_PATHS[view]
    if (clean === p) return view
    if (NESTED_VIEWS.has(view) && clean.startsWith(p + '/')) return view
  }
  return null
}
