import type { NavIconKey } from '../icon-map'

// The live sidebar labels in the live order (src/components/Sidebar.tsx), keyed
// by the same ids NAV_ICONS uses. Used by preview sections 1 and 11 only.
// Wording and order changes belong to Phase 3; the preview shows today's.

export interface NavItemSpec {
  key: NavIconKey
  label: string
}

/** The 18 navigation items, in the live order. */
export const NAV_ITEMS: readonly NavItemSpec[] = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'checklist', label: 'My Checklist' },
  { key: 'alerts', label: 'Regulatory Updates' },
  { key: 'risk', label: 'Risk Score' },
  { key: 'fta', label: 'Trade Deals' },
  { key: 'rodtep', label: 'RoDTEP Recovery' },
  { key: 'shipments', label: 'Shipments' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'masters', label: 'Masters' },
  { key: 'doc-review', label: 'Document Review' },
  { key: 'contract-review', label: 'Contract Review' },
  { key: 'eu-compliance', label: 'EU Compliance' },
  { key: 'ca-dashboard', label: 'CA Dashboard' },
  { key: 'label-validator', label: 'Label Checker' },
  { key: 'igst-tracker', label: 'IGST Refunds' },
  { key: 'brc-firc', label: 'BRC / FIRC' },
  { key: 'license-tracker', label: 'AA & EPCG' },
  { key: 'upgrade', label: 'Upgrade' },
]

export const SETTINGS_ITEM: NavItemSpec = { key: 'settings', label: 'Settings' }
export const LOGOUT_ITEM: NavItemSpec = { key: 'logout', label: 'Logout' }
