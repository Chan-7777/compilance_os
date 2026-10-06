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
// - UK goods graduation: GOV.UK "Developing Countries Trading Scheme (DCTS):
//   goods graduation from 1 January 2026 to 31 December 2028" (published
//   30 Sept 2025, read 6 Oct 2026): "The Standard Preferences tariff rate will
//   be suspended on these Standard Preferences imports from 12.01am on
//   1 January 2026 until 11.59pm on 31 December 2028." Section 3.1 lists 19
//   chapters for India. Legal basis: reg 18(1) and Schedule 3, SI 2023/561.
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
      note: `EU GSP suspended for India in section ${section.code} (${section.description}) from 1 Jan 2026 (${SOURCE}). MFN duty applies.`,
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
  'India-UK CETA in force since 15 July 2026. DCTS preferences can still be claimed until 15 July 2028 (proofs of origin are not interchangeable), except in 19 chapters graduated for India from 1 Jan 2026 to 31 Dec 2028 (incl. Ch 52, 62, 63, 71, 73; GOV.UK notice of 30 Sept 2025). CETA preferential rates are not loaded in this app.'

export const EU_FTA_NOTE =
  'India-EU FTA concluded 27 Jan 2026; Commission proposed signature and conclusion to the Council on 11 Sept 2026. Not in force: MFN applies, and EU GSP is suspended for India in 12 sections from 1 Jan 2026 (Reg (EU) 2025/1909).'

export const UK_DCTS_GRADUATED_INDIA = {
  notice: 'GOV.UK DCTS goods graduation notice (30 Sept 2025)',
  from: '2026-01-01',
  until: '2028-12-31',
  // India leaves the DCTS on 15 July 2028 (GOV.UK, 4 Sept 2026).
  indiaExit: '2028-07-15',
  chapters: [11, 15, 28, 29, 42, 50, 51, 52, 53, 54, 55, 56, 57, 58, 62, 63, 68, 71, 73],
}

export type UkDctsStatus = 'graduated' | 'available' | 'ended' | 'unconfirmed' | 'unknown-hs'

export interface UkDctsResult {
  status: UkDctsStatus
  chapter?: number
  note: string
}

const CETA = 'India-UK CETA (in force 15 July 2026) can be claimed instead; CETA rates are not loaded in this app.'

/** UK DCTS status for a product of Indian origin entering the UK on `day` (YYYY-MM-DD). */
export function ukDctsStatusForIndia(hsCode: string, day: string): UkDctsResult {
  const digits = hsCode.replace(/\D/g, '')
  if (digits.length < 2) return { status: 'unknown-hs', note: 'Enter an HS code to check UK DCTS status for India.' }
  const g = UK_DCTS_GRADUATED_INDIA
  if (day >= g.indiaExit) {
    return { status: 'ended', note: `India leaves the UK DCTS on 15 July 2028: no DCTS preference. ${CETA}` }
  }
  if (day < g.from) {
    return { status: 'unconfirmed', note: `Before 1 Jan 2026 a different DCTS graduation list applied (not checked here). ${CETA}` }
  }
  const chapter = parseInt(digits.slice(0, 2), 10)
  if (g.chapters.includes(chapter)) {
    return {
      status: 'graduated',
      chapter,
      note: `UK DCTS preference suspended for India in Ch ${chapter} (goods graduation 1 Jan 2026 to 31 Dec 2028, ${g.notice}): no DCTS saving. ${CETA}`,
    }
  }
  return {
    status: 'available',
    note: `Ch ${chapter} is not graduated for India: DCTS can be claimed until 15 July 2028. ${CETA}`,
  }
}

/** The EU GSP or UK DCTS note for this market and HS code, if one applies. */
export function schemeNoteFor(country: string, hsCode: string | undefined, day: string | undefined): string | undefined {
  if (!hsCode) return undefined
  const on = day && /^\d{4}-\d{2}-\d{2}/.test(day) ? day.slice(0, 10) : new Date().toISOString().slice(0, 10)
  if (country === 'EU') return euGspStatusForIndia(hsCode, on).note
  if (country === 'UK') return ukDctsStatusForIndia(hsCode, on).note
  return undefined
}
