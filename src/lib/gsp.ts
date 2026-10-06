// ============================================================================
// GSP status for Indian exports — EU, US, UK
//
// Primary sources, read 6 Oct 2026 (Run 7b):
// - EU: Commission Implementing Regulation (EU) 2025/1909 of 24 September 2025
//   (OJ L 2025/1909, 25.9.2025), Annex: tariff preferences suspended for India
//   in 12 GSP sections. Article 2: applies "from 1 January 2026 until
//   31 December 2028, or, if Regulation (EU) No 978/2012 expires before
//   31 December 2028, until the date of expiry of that Regulation". The new
//   GSP regulation (published OJ 22 June 2026) applies from 1 January 2027;
//   India's status under it has NOT been checked, so later dates are
//   unconfirmed. The Commission's Access2Markets notice (1 Dec 2025) lists the
//   same 12 sections.
// - EU section -> chapters: Annex V of Regulation (EU) No 978/2012
//   (consolidated 28.11.2023). Ch 72 is in S-15a only for heading 7202; other
//   Ch 72 goods are not GSP products at all. "ex Chapter" exclusions inside a
//   suspended section are not modelled: either way there is no preference.
// - US: Proclamation 9902 of May 31, 2019 (84 FR 26323, 5 June 2019)
//   terminated India's designation "effective June 5, 2019"; the US GSP
//   programme expired on 31 Dec 2020, pending Congressional renewal (CBP).
// - UK: GOV.UK "Country Graduation from the DCTS: India" (4 Sept 2026): "The
//   UK-India FTA entered into force on 15 July 2026"; India leaves the DCTS on
//   15 July 2028 and either scheme can be used until then.
// ============================================================================

export interface GspSection {
  code: string
  description: string
  chapters: number[]
}

export const EU_GSP_INDIA_SUSPENDED = {
  regulation: 'Commission Implementing Regulation (EU) 2025/1909',
  from: '2026-01-01',
  // 978/2012 is replaced from 1 Jan 2027; past this the status is unconfirmed.
  confirmedUntil: '2026-12-31',
  sections: [
    { code: 'S-5',   description: 'Mineral products', chapters: [25, 27] },
    { code: 'S-6a',  description: 'Inorganic and organic chemicals', chapters: [28, 29] },
    { code: 'S-7a',  description: 'Plastics and articles thereof', chapters: [39] },
    { code: 'S-7b',  description: 'Rubber and articles thereof', chapters: [40] },
    { code: 'S-11a', description: 'Textiles', chapters: [50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60] },
    { code: 'S-13',  description: 'Articles of stone, plaster, cement, asbestos, mica or similar materials; ceramic products; glass and glassware', chapters: [68, 69, 70] },
    { code: 'S-14',  description: 'Pearls and precious metals', chapters: [71] },
    { code: 'S-15a', description: 'Iron, steel and articles of iron and steel', chapters: [72, 73] },
    { code: 'S-15b', description: 'Base metals (excl. iron and steel), articles of base metals (excl. iron and steel)', chapters: [74, 75, 76, 78, 79, 81, 82, 83] },
    { code: 'S-16',  description: 'Machinery and mechanical appliances; electrical machinery and equipment and parts thereof', chapters: [84, 85] },
    { code: 'S-17a', description: 'Railway or tramway locomotives, rolling-stock', chapters: [86] },
    { code: 'S-17b', description: 'Motor vehicles, bicycles, aircraft and spacecraft, ships and boats', chapters: [87, 88, 89] },
  ] as GspSection[],
}

export type EuGspStatus = 'suspended' | 'not-covered' | 'available' | 'unconfirmed' | 'unknown-hs'

export interface EuGspResult {
  status: EuGspStatus
  section?: string
  note: string
}

const SOURCE = 'Reg (EU) 2025/1909'

/** EU GSP status for a product of Indian origin entering the EU on `day` (YYYY-MM-DD). */
export function euGspStatusForIndia(hsCode: string, day: string): EuGspResult {
  const digits = hsCode.replace(/\D/g, '')
  if (digits.length < 2) return { status: 'unknown-hs', note: 'Enter an HS code to check EU GSP status for India.' }
  if (day < EU_GSP_INDIA_SUSPENDED.from || day > EU_GSP_INDIA_SUSPENDED.confirmedUntil) {
    return {
      status: 'unconfirmed',
      note: day > EU_GSP_INDIA_SUSPENDED.confirmedUntil
        ? 'From 1 Jan 2027 the new EU GSP regulation applies; India\'s status under it is unconfirmed. Check before claiming GSP.'
        : `Before 1 Jan 2026 a different suspension list applied (not checked here). ${SOURCE} covers 2026.`,
    }
  }
  const chapter = parseInt(digits.slice(0, 2), 10)
  if (chapter === 72 && !digits.startsWith('7202')) {
    return { status: 'not-covered', note: 'Ch 72 goods other than ferro-alloys (7202) get no EU GSP preference (Annex V of Reg 978/2012).' }
  }
  const section = EU_GSP_INDIA_SUSPENDED.sections.find(s => s.chapters.includes(chapter))
  if (section) {
    return {
      status: 'suspended',
      section: section.code,
      note: `EU GSP suspended for India in section ${section.code} (${section.description}) from 1 Jan 2026 (${SOURCE}). MFN duty applies: no GSP saving.`,
    }
  }
  return {
    status: 'available',
    note: `Not in a section suspended for India by ${SOURCE}. Check the product is listed in Annex V of Reg 978/2012 before claiming.`,
  }
}

export const US_GSP_NOTE =
  'No GSP: India\'s designation was terminated effective 5 June 2019 (Proclamation 9902), and the US GSP programme lapsed on 31 Dec 2020 (pending Congressional renewal). No FTA.'

export const UK_TRADE_NOTE =
  'India-UK CETA in force since 15 July 2026. DCTS preferences can still be claimed until 15 July 2028 (proofs of origin are not interchangeable). CETA preferential rates are not loaded in this app.'

export const EU_FTA_NOTE =
  'India-EU FTA concluded 27 Jan 2026; Commission proposed signature and conclusion to the Council on 11 Sept 2026. Not in force: MFN applies, and EU GSP is suspended for India in 12 sections from 1 Jan 2026 (Reg (EU) 2025/1909).'
