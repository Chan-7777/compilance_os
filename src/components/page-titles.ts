import type { ViewType } from '@/types'

/**
 * The one list of screen titles (D-27). The TopBar reads it for every view, and every
 * screen that renders the ds PageHeader passes PAGE_TITLES[view], so a title is written
 * in this file and nowhere else.
 */
// Exhaustive: adding a ViewType without a title here is a compile error.
export const PAGE_TITLES: Readonly<Record<ViewType, string>> = {
  dashboard: 'Compliance Dashboard',
  risk: 'Compliance Risk Analysis',
  checklist: 'My Compliance Checklist',
  alerts: 'Regulatory Updates',
  fta: 'Trade Deals & Savings',
  shipments: 'Shipments',
  invoices: 'Invoices',
  masters: 'Buyers, Products, Banks & Signatories',
  'doc-review': 'Document Review',
  'ca-dashboard': 'CA Dashboard',
  'label-validator': 'Label Checker',
  settings: 'Settings',
  'eu-compliance': 'EU Compliance',
  rodtep: 'RoDTEP Recovery',
  'igst-tracker': 'IGST Refunds',
  'brc-firc': 'BRC / FIRC',
  'license-tracker': 'AA & EPCG',
  'contract-review': 'Contract Review',
  upgrade: 'Plans',
}

/** Title of the page shown for a path that is no screen (D-03, D-27). */
export const NOT_FOUND_TITLE = 'Page not found'

/** The title for a view id, or the given text itself when it is not a known view. */
export function pageTitle(view: string): string {
  return (PAGE_TITLES as Record<string, string>)[view] || view
}
