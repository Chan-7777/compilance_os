// ============================================================================
// Indian Export Schemes - Government incentives and benefits for exporters
// ============================================================================

import type { ExportScheme } from '@/types'

export const INDIAN_EXPORT_SCHEMES: ExportScheme[] = [
  {
    name: 'RoDTEP',
    desc: 'Remission of Duties and Taxes on Exported Products',
    status: 'Active',
  },
  {
    name: 'PLI Scheme',
    desc: 'Production Linked Incentive for eligible sectors',
    status: 'Sector-specific',
  },
  {
    name: 'MEIS',
    desc: 'Merchandise Exports from India Scheme',
    status: 'Replaced by RoDTEP',
    replacedBy: 'RoDTEP',
    // RoDTEP takes effect for exports from 1 Jan 2021 (Notification 19/2015-2020, para 4.54(x));
    // MEIS benefits run only to 31.12.2020 (Trade Notice 03/2020-21). Both read on dgft.gov.in's
    // content server 29 Oct 2026. Re-read and move `retrieved` forward if this entry is touched.
    replacedOn: '2021-01-01',
    source: {
      title: 'DGFT Notification No. 19/2015-2020, 17 August 2021: Scheme Guidelines for RoDTEP, para 4.54(x)',
      url: 'https://content.dgft.gov.in/Website/dgftprod/ee052ba4-d026-4e3b-a100-20fdd0daeba2/Notification%20No.%2019%20English.pdf',
      retrieved: '2026-10-29',
      quote: 'The Scheme will take effect for exports from 1st January 2021.',
    },
    supportingSource: {
      title: 'DGFT Trade Notice No. 03/2020-21, 15 April 2020: Manner of Continuation of MEIS and Introduction of RoDTEP',
      url: 'https://content.dgft.gov.in/Website/Trade%20Notice%2003%2015%20April%202020.pdf',
      retrieved: '2026-10-29',
      quote:
        'With approval of the RoDTEP scheme by Cabinet on 13th March 2020, to replace the ongoing MEIS scheme [...] ' +
        'Benefits under MEIS for any item/tariff line /HS Code currently listed in Appendix 3B, Table 2 (MEIS Schedule) ' +
        'will be available only up to 31.12.2020',
    },
  },
  {
    name: 'RoSCTL',
    desc: 'Rebate of State and Central Taxes and Levies',
    status: 'Check current rates',
  },
  {
    name: 'Advance Authorization',
    desc: 'Duty-free import of inputs for export production',
    status: 'Active',
  },
  {
    name: 'EPCG Scheme',
    desc: 'Export Promotion Capital Goods at zero/reduced duty',
    status: 'Active',
  },
  {
    name: 'SEZ/EOU Benefits',
    desc: 'Special Economic Zone / Export Oriented Unit tax benefits',
    status: 'Active',
  },
  {
    name: 'ECGC Insurance',
    desc: 'Export Credit Guarantee Corporation coverage',
    status: 'Active',
  },
  {
    name: 'Market Access Initiative',
    desc: 'Financial assistance for export promotion activities',
    status: 'Active',
  },
]

/**
 * Get all schemes with Active status
 */
export function getActiveSchemes(): ExportScheme[] {
  return INDIAN_EXPORT_SCHEMES.filter(scheme => scheme.status === 'Active')
}

/**
 * Get a scheme by its exact name
 */
export function getSchemeByName(name: string): ExportScheme | undefined {
  return INDIAN_EXPORT_SCHEMES.find(scheme => scheme.name === name)
}

/**
 * Get all scheme names
 */
export function getSchemeNames(): string[] {
  return INDIAN_EXPORT_SCHEMES.map(s => s.name)
}

/**
 * Check if a scheme exists
 */
export function isValidScheme(name: string): boolean {
  return INDIAN_EXPORT_SCHEMES.some(s => s.name === name)
}

/**
 * Get schemes by status
 */
export function getSchemesByStatus(status: string): ExportScheme[] {
  return INDIAN_EXPORT_SCHEMES.filter(s => s.status === status)
}
