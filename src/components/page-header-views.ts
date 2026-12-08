import type { ViewType } from '@/types'

/**
 * Views whose content renders the ds PageHeader h1 (D-21). For these the TopBar
 * drops its own title, so the page has exactly one h1. Each Phase 2.2 batch adds
 * its restyled views here when their container starts rendering PageHeader.
 */
export const PAGE_HEADER_VIEWS: ReadonlySet<ViewType> = new Set<ViewType>(['dashboard', 'ca-dashboard', 'brc-firc', 'contract-review', 'doc-review', 'eu-compliance', 'fta', 'igst-tracker', 'invoices', 'label-validator', 'license-tracker', 'masters', 'risk', 'rodtep', 'shipments', 'upgrade', 'checklist', 'alerts', 'settings'])
