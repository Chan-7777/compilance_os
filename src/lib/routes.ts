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
const NESTED_VIEWS: ReadonlySet<ViewType> = new Set<ViewType>(['shipments', 'ca-dashboard'])

export function pathFor(view: ViewType): string {
  return VIEW_PATHS[view]
}

/** A tool's screen opened on one shipment: /rodtep?shipment=<id>. The id is only ever matched against the user's own list. */
export function toolPath(view: ViewType, shipmentId?: string | null): string {
  return shipmentId ? `${VIEW_PATHS[view]}?shipment=${encodeURIComponent(shipmentId)}` : VIEW_PATHS[view]
}

function cleanPath(pathname: string): string {
  return pathname.split(/[?#]/)[0].toLowerCase().replace(/\/+$/, '')
}

/** Pages anyone may open without signing in (D-03). Not screens: they never mount the app chrome. */
export const PUBLIC_PATHS: readonly string[] = ['/cbam-check']

/** True for a public page: /cbam-check, or any address carrying the old ?public=cbam key. */
export function isPublicLocation(pathname: string, search: string): boolean {
  if (PUBLIC_PATHS.includes(cleanPath(pathname))) return true
  return new URLSearchParams(search).get('public') === 'cbam'
}

/** An invite link, /invite#TOKEN. Not a public page: it signs the person in, then joins them to the company. */
export function isInviteLocation(pathname: string): boolean {
  return cleanPath(pathname) === '/invite'
}

export function viewForPath(pathname: string): ViewType | null {
  const clean = cleanPath(pathname)
  if (clean === '') return null
  for (const view of Object.keys(VIEW_PATHS) as ViewType[]) {
    const p = VIEW_PATHS[view]
    if (clean === p) return view
    if (NESTED_VIEWS.has(view) && clean.startsWith(p + '/')) return view
  }
  return null
}

/** The screens a CA may open for a client (CA-05). Masters and Settings are never among them. */
export const CLIENT_SCREENS = [
  'dashboard', 'shipments', 'invoices', 'checklist', 'risk', 'rodtep', 'eu-compliance',
  'label-validator', 'igst-tracker', 'brc-firc', 'license-tracker',
] as const satisfies readonly ViewType[]
export type ClientScreen = (typeof CLIENT_SCREENS)[number]

export function isClientScreen(view: ViewType): view is ClientScreen {
  return (CLIENT_SCREENS as readonly ViewType[]).includes(view)
}

export function clientPath(clientId: string, screen: ClientScreen, shipmentId?: string | null): string {
  const base = `${VIEW_PATHS['ca-dashboard']}/${encodeURIComponent(clientId)}`
  if (screen === 'dashboard') return base
  const path = base + VIEW_PATHS[screen]
  return shipmentId ? `${path}/${encodeURIComponent(shipmentId)}` : path
}

/** Null for the CA home; a null screen is an address that is not a client screen. */
export function clientPathParts(pathname: string): { clientId: string; screen: ClientScreen | null; shipmentId: string | null } | null {
  const [root, clientId, slug, shipmentId] = pathname.split(/[?#]/)[0].split('/').filter(Boolean)
  if (`/${root?.toLowerCase()}` !== VIEW_PATHS['ca-dashboard'] || !clientId) return null
  const screen = slug ? CLIENT_SCREENS.find((v) => VIEW_PATHS[v] === `/${slug.toLowerCase()}`) ?? null : 'dashboard'
  return { clientId: decodeURIComponent(clientId), screen, shipmentId: shipmentId ? decodeURIComponent(shipmentId) : null }
}
