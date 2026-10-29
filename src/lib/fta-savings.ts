// ============================================================================
// Duty savings from loaded tariff rows only
//
// A saving is shown only when hs_tariff_rates has a row for the HS line and
// market. Without one there is no number: the app names the official tariff
// tool instead. (Before Run 8, "MFN - 3.5" was used as the preferential rate
// for any FTA marked preferential: not a rate from any schedule.)
//
// Official tools (URLs checked 6 Oct 2026):
// - EU: Access2Markets (European Commission)
// - UK: UK Integrated Online Tariff (GOV.UK)
// - US: Harmonized Tariff Schedule (USITC)
// - UAE: UAE-India CEPA market access dashboard (UAE Ministry of Economy)
// - Japan: Japan Customs tariff schedule
// - Australia: Australian Border Force current tariff
// - Otherwise: ICEGATE
// ============================================================================

export interface TariffTool { name: string; url: string }

export const OFFICIAL_TARIFF_TOOLS: Record<string, TariffTool> = {
  EU: { name: 'Access2Markets (European Commission)', url: 'https://trade.ec.europa.eu/access-to-markets/en/home' },
  UK: { name: 'the UK Trade Tariff (GOV.UK)', url: 'https://www.trade-tariff.service.gov.uk/' },
  US: { name: 'the Harmonized Tariff Schedule (USITC)', url: 'https://hts.usitc.gov/' },
  UAE: { name: 'UAE-India CEPA market access (UAE Ministry of Economy)', url: 'https://www.moet.gov.ae/en/cepa_india' },
  Japan: { name: 'the Japan Customs tariff schedule', url: 'https://www.customs.go.jp/english/tariff/index.htm' },
  Australia: { name: 'the Australian Border Force current tariff', url: 'https://www.abf.gov.au/importing-exporting-and-manufacturing/tariff-classification/current-tariff' },
}

const ICEGATE: TariffTool = { name: 'ICEGATE', url: 'https://www.icegate.gov.in/' }

/**
 * Per-market MFN rates used when no tariff row is loaded. A rough figure for
 * the market, not the HS line: it prices MFN duty only and never a saving.
 */
export const INDICATIVE_MFN_RATES: Record<string, number> = {
  EU: 7.5, US: 5.0, UK: 6.0, UAE: 5.0, Japan: 4.0, Australia: 5.0,
}

export function indicativeMfnRate(country: string): number {
  return INDICATIVE_MFN_RATES[country] ?? 5.0
}

export function tariffToolFor(country: string): TariffTool {
  return OFFICIAL_TARIFF_TOOLS[country] ?? ICEGATE
}

export function savingCheckNote(country: string): string {
  const tool = tariffToolFor(country)
  return `Saving depends on the HS line — check ${tool.name}: ${tool.url}`
}

export interface TariffRow {
  mfn_rate: number
  preferential_rate: number
  /** hs_tariff_rates.source: where the row's rates were taken from (empty: unknown). */
  source?: string | null
}

export interface DutySaving {
  /** The loaded MFN rate, or the indicative market rate when none is loaded. */
  mfn_rate: number
  /** null: no preferential rate is loaded for this HS line. */
  preferential_rate: number | null
  mfn_duty: number
  preferential_duty: number | null
  savings: number | null
  rates_loaded: boolean
  /**
   * Where the MFN rate came from: the loaded row's own source. null when the
   * row names none, or when the indicative market constant filled the gap. A
   * duty figure is shown only when this is set (FIX-26).
   */
  mfnSource: string | null
  check_note?: string
}

export function dutySaving(country: string, shipmentValue: number, row?: TariffRow | null): DutySaving {
  if (row) {
    const mfn = Number(row.mfn_rate)
    const pref = Number(row.preferential_rate)
    return {
      mfn_rate: mfn,
      preferential_rate: pref,
      mfn_duty: shipmentValue * (mfn / 100),
      preferential_duty: shipmentValue * (pref / 100),
      savings: shipmentValue * ((mfn - pref) / 100),
      rates_loaded: true,
      mfnSource: row.source?.trim() || null,
    }
  }
  const mfn = indicativeMfnRate(country)
  return {
    mfn_rate: mfn,
    preferential_rate: null,
    mfn_duty: shipmentValue * (mfn / 100),
    preferential_duty: null,
    savings: null,
    rates_loaded: false,
    mfnSource: null,
    check_note: savingCheckNote(country),
  }
}
