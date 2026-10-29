// ============================================================================
// FTA Database - Free Trade Agreement status for India's export destinations
//
// Every entry carries `source`: the official government or EU page the status
// was read from, the date it was read and the line that was read (HR-9). Only
// primary sources are accepted - no news, consultancy or blog pages. Re-read the
// page and move `retrieved` forward whenever a status is touched. A database
// row (fta_agreements) that changes a status drops the citation, see applyFTARows.
// ============================================================================

import type { CountryCode, FTAStatus, FTADatabase } from '@/types'
import { EU_FTA_NOTE, UK_TRADE_NOTE, US_GSP_NOTE } from '@/lib/gsp'

export const FTA_DATABASE: FTADatabase = {
  EU: {
    name: 'India-EU FTA',
    // Concluded 27 Jan 2026, not in force: nothing applies yet, so 'No FTA'
    // (owner decided the display, 6 Oct 2026). The status enum has no "Concluded";
    // round says it. Re-read 29 Oct 2026: the Commission's latest item on the page
    // (11 Sep 2026) only asks the Council to authorise signature and conclusion.
    status: 'No FTA',
    round: 'Concluded, not in force',
    preferentialTariff: false,
    notes: EU_FTA_NOTE,
    source: {
      title: 'EU trade relations with India (European Commission, DG Trade and Economic Security)',
      url: 'https://policy.trade.ec.europa.eu/eu-trade-relationships-country-and-region/countries-and-regions/india_en',
      retrieved: '2026-10-29',
      quote:
        'On 27 January 2026, the EU and India concluded negotiations for a Free Trade Agreement. [...] ' +
        'Press release 11 September 2026: Today, the European Commission has put forward its proposals to the Council ' +
        'for the signature and conclusion of Free Trade Agreement (FTA) between the European Union and India, ' +
        'seeking authorisation for its signature and conclusion.',
    },
  },
  US: {
    name: 'India-US Trade Relations',
    // No FTA with India: India is absent from the USTR list of FTAs in force.
    status: 'No FTA',
    preferentialTariff: false,
    notes: US_GSP_NOTE,
    source: {
      title: 'Free Trade Agreements (Office of the United States Trade Representative)',
      url: 'https://ustr.gov/trade-agreements/free-trade-agreements',
      retrieved: '2026-10-29',
      quote:
        'The United States has comprehensive free trade agreements in force with 20 countries. Australia Bahrain Canada ' +
        'Chile Colombia Costa Rica Dominican Republic El Salvador Guatemala Honduras Israel Jordan Korea Mexico Morocco ' +
        'Nicaragua Oman Panama Peru Singapore',
    },
  },
  UK: {
    name: 'India-UK CETA',
    status: 'Active',
    effectiveDate: '2026-07-15',
    // false on purpose: true makes api.ts estimate "MFN - 3.5" for every
    // product, which is not a CETA rate. Set it when CETA rates are loaded.
    preferentialTariff: false,
    notes: UK_TRADE_NOTE,
    source: {
      title: 'UK-India trade deal (GOV.UK, Department for Business and Trade)',
      url: 'https://www.gov.uk/government/collections/uk-india-trade-deal',
      retrieved: '2026-10-29',
      quote: 'Page updated to reflect that the agreement entered in to force on 15 July 2026.',
    },
  },
  UAE: {
    name: 'India-UAE CEPA',
    status: 'Active',
    effectiveDate: '2022-05-01',
    preferentialTariff: true,
    notes:
      'Covers 90%+ tariff lines. Certificate of Origin required for preferential rates',
    source: {
      title: 'UAE-India Comprehensive Economic Partnership Agreement (UAE Ministry of Economy)',
      url: 'https://www.moet.gov.ae/en/cepa_india',
      retrieved: '2026-10-29',
      quote: 'The UAE-India CEPA entered into force on May 1, 2022.',
    },
  },
  Japan: {
    // India is not a party to RCEP (the Australian Government's RCEP page lists the
    // parties and India is not among them; austrade.gov.au, read 29 Oct 2026), so the
    // earlier "+ RCEP" in the name and notes was wrong and is gone.
    name: 'India-Japan CEPA',
    status: 'Active',
    // Open item: this date predates the citation. The Japanese government pages that
    // state it (mofa.go.jp, emb-japan.go.jp) refuse automated access, so it was not
    // re-read on 29 Oct 2026. The citation below backs the status, not the date.
    effectiveDate: '2011-08-01',
    preferentialTariff: true,
    notes: 'Bilateral CEPA benefits. Rules of Origin compliance critical',
    source: {
      title: "Japan's FTAs/EPAs and related initiatives (Japan Customs, Ministry of Finance)",
      url: 'https://www.customs.go.jp/english/epa/index.htm',
      retrieved: '2026-10-29',
      quote: 'In force Japan-Singapore EPA [...] Japan-Viet Nam EPA Japan-India EPA Japan-Peru EPA [...]',
    },
  },
  Australia: {
    name: 'India-Australia ECTA',
    status: 'Active',
    effectiveDate: '2022-12-29',
    preferentialTariff: true,
    notes:
      'Interim agreement; CECA (comprehensive) under negotiation. 85% tariff lines covered',
    source: {
      title: 'Australia-India Economic Cooperation and Trade Agreement (Austrade, Australian Government)',
      url: 'https://www.austrade.gov.au/en/how-we-can-help-you/australian-exporters/free-trade-agreements/india',
      retrieved: '2026-10-29',
      quote:
        'The Australia-India Economic Cooperation and Trade Agreement (ECTA) benefits, including tariff reductions, started 29 December 2022.',
    },
  },
}

// ----------------------------------------------------------------------------
// Runtime source of truth
//
// The table above is the built-in fallback. fta_agreements in the database is
// authoritative when it can be read, so a trade deal can be corrected without
// shipping a new build. Consumers read FTA_DATABASE at call time, so patching
// it in place updates every caller without changing their signatures.
// ----------------------------------------------------------------------------

export interface FTAAgreementRow {
  country_code: string
  name?: string | null
  status?: string | null
  effective_date?: string | null
  round?: string | null
  preferential_tariff?: boolean | null
  notes?: string | null
  updated_at?: string | null
}

export interface FTASourceMeta {
  source: 'database' | 'built-in'
  /** Newest updated_at across the rows actually applied. */
  updatedAt: string | null
}

/** Confirmations older than this are shown as stale. */
export const FTA_STALE_AFTER_DAYS = 90

let ftaMeta: FTASourceMeta = { source: 'built-in', updatedAt: null }

export function getFTAMeta(): FTASourceMeta {
  return ftaMeta
}

/** Whole days since the data was last confirmed, or null when unknown. */
export function ftaAgeDays(meta: FTASourceMeta = ftaMeta): number | null {
  if (!meta.updatedAt) return null
  const ms = Date.now() - new Date(meta.updatedAt).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : null
}

/** Overlay database rows onto the built-in table. Returns how many applied. */
export function applyFTARows(rows: FTAAgreementRow[]): number {
  let applied = 0
  let newest: string | null = null

  for (const row of rows) {
    const code = row.country_code as CountryCode
    const current = FTA_DATABASE[code]
    if (!current) continue

    const status = (row.status as FTAStatus['status']) ?? current.status
    FTA_DATABASE[code] = {
      name: row.name ?? current.name,
      status,
      effectiveDate: row.effective_date ?? current.effectiveDate,
      round: row.round ?? current.round,
      preferentialTariff: row.preferential_tariff ?? current.preferentialTariff,
      notes: row.notes ?? current.notes,
      // The citation backs the built-in status only; a row that changes it is no longer covered.
      source: status === current.status ? current.source : undefined,
    }
    applied++
    if (row.updated_at && (!newest || row.updated_at > newest)) newest = row.updated_at
  }

  if (applied > 0) ftaMeta = { source: 'database', updatedAt: newest }
  return applied
}

/**
 * Get list of countries with active preferential tariff agreements
 */
export function getActiveFTAs(): CountryCode[] {
  return (Object.keys(FTA_DATABASE) as CountryCode[]).filter(
    country => FTA_DATABASE[country].preferentialTariff
  )
}

/**
 * Get FTA status for a specific country
 */
export function getFTAByCountry(countryCode: CountryCode): FTAStatus | undefined {
  return FTA_DATABASE[countryCode]
}

/**
 * Check if a country has preferential tariff available
 */
export function hasPreferentialTariff(countryCode: CountryCode): boolean {
  return FTA_DATABASE[countryCode]?.preferentialTariff ?? false
}

/**
 * Get countries with FTAs under negotiation
 */
export function getFTAsUnderNegotiation(): CountryCode[] {
  return (Object.keys(FTA_DATABASE) as CountryCode[]).filter(
    country => FTA_DATABASE[country].status === 'Under Negotiation'
  )
}

/**
 * Get FTA summary for display
 */
export function getFTASummary(countryCode: CountryCode): string {
  const fta = FTA_DATABASE[countryCode]
  if (!fta) return 'Unknown'

  if (fta.preferentialTariff) {
    return `${fta.name} (Active since ${fta.effectiveDate})`
  } else if (fta.status === 'Under Negotiation') {
    return `${fta.name} (${fta.round || 'Ongoing'})`
  }
  return fta.status
}
