// ============================================================================
// The one navigation list (D-04, D-05). The sidebar draws from this and nothing
// else, so the order the owner confirms at the mockup review is a one-file change.
// Icons stay keyed by view in ds/icon-map.ts; only types are imported here.
// ============================================================================

import type { ViewType } from '@/types'

/** An item shows only when its condition holds: the EU market is selected, or the account is a CA. */
export type NavCondition = 'eu-market' | 'ca-account'

export interface NavItemConfig {
  view: ViewType
  label: string
  condition?: NavCondition
}

export interface NavSection {
  id: string
  /** Written uppercase here, not styled to uppercase by CSS. */
  heading: string
  items: readonly NavItemConfig[]
}

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: 'home',
    heading: 'HOME',
    items: [
      { view: 'dashboard', label: 'Dashboard' },
      { view: 'checklist', label: 'My Checklist' },
      // Only for a company not yet asked its role that holds CA links (D-14).
      { view: 'ca-dashboard', label: 'CA Dashboard', condition: 'ca-account' },
    ],
  },
  {
    id: 'pipeline',
    heading: 'PIPELINE',
    items: [
      { view: 'shipments', label: 'Shipments' },
      { view: 'invoices', label: 'Invoices' },
      { view: 'masters', label: 'Masters' },
    ],
  },
  {
    id: 'checks',
    heading: 'CHECKS',
    items: [
      { view: 'risk', label: 'Risk Score' },
      { view: 'fta', label: 'Trade Deals' },
      { view: 'eu-compliance', label: 'EU Compliance', condition: 'eu-market' },
      { view: 'label-validator', label: 'Label Checker' },
      { view: 'contract-review', label: 'Contract Review' },
      { view: 'doc-review', label: 'Document Review' },
    ],
  },
  {
    id: 'recoveries',
    heading: 'RECOVERIES',
    items: [
      { view: 'rodtep', label: 'RoDTEP Recovery' },
      { view: 'igst-tracker', label: 'IGST Refunds' },
      { view: 'brc-firc', label: 'BRC / FIRC' },
      { view: 'license-tracker', label: 'AA & EPCG' },
    ],
  },
  {
    id: 'updates',
    heading: 'UPDATES',
    items: [{ view: 'alerts', label: 'Regulatory Updates' }],
  },
]

/** Pinned to the bottom of the sidebar, above Logout. Buy credits sits beside Settings so it stays reachable. */
export const NAV_PINNED: readonly NavItemConfig[] = [
  { view: 'settings', label: 'Settings' },
  { view: 'upgrade', label: 'Buy credits' },
]

/** The menu of a CA account, or of a 'both' account in CA mode (CA-03). */
export const CA_NAV_SECTIONS: readonly NavSection[] = [
  { id: 'home', heading: 'HOME', items: [{ view: 'ca-dashboard', label: 'Clients' }] },
  {
    id: 'checks',
    heading: 'CHECKS',
    items: [
      { view: 'fta', label: 'Trade Deals' },
      { view: 'label-validator', label: 'Label Checker' },
      { view: 'contract-review', label: 'Contract Review' },
      { view: 'doc-review', label: 'Document Review' },
    ],
  },
  { id: 'recoveries', heading: 'RECOVERIES', items: [{ view: 'rodtep', label: 'RoDTEP Recovery' }] },
  { id: 'updates', heading: 'UPDATES', items: [{ view: 'alerts', label: 'Regulatory Updates' }] },
]

export function navFor(mode: 'exporter' | 'ca'): { sections: readonly NavSection[]; pinned: readonly NavItemConfig[] } {
  return { sections: mode === 'ca' ? CA_NAV_SECTIONS : NAV_SECTIONS, pinned: NAV_PINNED }
}

/** Every view in navigation order: the sections' items, then the pinned items. */
export function navViewsInOrder(
  sections: readonly NavSection[] = NAV_SECTIONS,
  pinned: readonly NavItemConfig[] = NAV_PINNED,
): ViewType[] {
  return [...sections.flatMap(s => s.items), ...pinned].map(i => i.view)
}
