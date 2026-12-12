// Pure helpers for the EU Compliance screen: EUDR scope, the GSP / REX document
// gate, and the supply-chain checklist roll-ups. No JSX, so they can be tested alone.
import type { EuGspResult } from '@/lib/gsp'
import type { Tone } from '@/components/ds/status-tone'

// ─── EUDR commodity list ─────────────────────────────────────────────────────

const EUDR_COMMODITIES = [
  'cattle', 'leather', 'hide', 'beef', 'cocoa', 'chocolate', 'coffee',
  'palm oil', 'palm', 'soy', 'soya', 'soybean', 'wood', 'timber', 'lumber',
  'furniture', 'pulp', 'paper', 'rubber', 'latex',
]

export function isEUDRInScope(product: string): boolean {
  const lower = product.toLowerCase()
  return EUDR_COMMODITIES.some(c => lower.includes(c))
}

// ─── GSP / REX gate (FIX-19) ─────────────────────────────────────────────────

export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'INR'] as const
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number]
export const isSupportedCurrency = (c: string | undefined): c is SupportedCurrency =>
  !!c && (SUPPORTED_CURRENCIES as readonly string[]).includes(c)

/**
 * The currency choices for a form: the three it offers, plus the one a shipment's invoice is in when it is
 * another. The invoice's own currency is never swapped for USD.
 */
export function currencyOptions(current: string): string[] {
  return current && !isSupportedCurrency(current) ? [...SUPPORTED_CURRENCIES, current] : [...SUPPORTED_CURRENCIES]
}

/** What the standalone EU page fills both forms with, from the picked shipment and its chosen invoice. */
export interface EuDraftPrefill {
  hsCode: string
  buyerName: string
  buyerCountry: string
  productDescription: string
  invoiceNumber: string
  invoiceDate: string
  shipmentValue: number
  currency: string
}

export const hsDigits = (hs: string) => hs.replace(/\D/g, '')

/**
 * Whether a GSP statement or REX declaration may be generated for this HS code,
 * and if not, the reason to print beside the button. An unconfirmed status can be
 * generated only after the user ticks that they read the note; the tick belongs to
 * one HS code, so changing the code clears it.
 */
export function documentGate(
  result: EuGspResult,
  hs: string,
  acknowledgedFor: string | null,
): { blocked: boolean; reason: string | null; needsAck: boolean } {
  switch (result.status) {
    case 'unknown-hs':
      return { blocked: true, reason: 'Enter a valid HS code first.', needsAck: false }
    case 'suspended':
      return {
        blocked: true,
        reason: `GSP is suspended for India in section ${result.section}, so this cannot be generated for this HS code.`,
        needsAck: false,
      }
    case 'not-covered':
      return {
        blocked: true,
        reason: 'This HS code gets no EU GSP preference, so this cannot be generated for it.',
        needsAck: false,
      }
    case 'unconfirmed': {
      const acknowledged = acknowledgedFor !== null && acknowledgedFor === hsDigits(hs)
      return {
        blocked: !acknowledged,
        reason: acknowledged ? null : 'Tick "I have read this note" above to enable this button.',
        needsAck: true,
      }
    }
    default:
      return { blocked: false, reason: null, needsAck: false }
  }
}

/** Label for one EU shipment's GSP status in the shipments list. */
export function gspShipmentLabel(r: EuGspResult): string {
  return r.status === 'suspended' ? `Suspended (${r.section})`
    : r.status === 'not-covered' ? 'Not a GSP product'
    : r.status === 'available' ? 'Not suspended: check Annex V'
    : r.status === 'unconfirmed' ? 'Unconfirmed'
    : 'No HS code'
}

// ─── Supply chain due diligence ──────────────────────────────────────────────

export const CSDDD_ITEMS = [
  'Human rights policy documented and published',
  'Environmental due diligence process in place',
  'Supplier code of conduct signed by tier-1 suppliers',
  'Grievance mechanism available for workers',
  'Climate transition plan aligned with 1.5°C pathway',
  'Supply chain mapping completed (tier-1 minimum)',
  'Annual sustainability report published',
  'Third-party audit conducted in last 2 years',
]

export const FORCED_LABOUR_QUESTIONS = [
  'Do you have a documented recruitment policy prohibiting forced labour?',
  'Are all workers free to leave employment without penalty?',
  'Do workers retain their own identity documents?',
  'Is overtime voluntary and compensated per local law?',
  'Do you conduct annual audits of your supply chain for forced labour risks?',
]

export function csdddPercent(count: number): number {
  return Math.round((count / CSDDD_ITEMS.length) * 100)
}

export type ForcedLabourRisk = 'low' | 'medium' | 'high' | null

export function forcedLabourRisk(answers: Record<number, 'yes' | 'no' | null>): ForcedLabourRisk {
  const flAnswered = Object.values(answers).filter(v => v !== null).length
  const flYes = Object.values(answers).filter(v => v === 'yes').length
  const flNo = Object.values(answers).filter(v => v === 'no').length
  if (flAnswered !== FORCED_LABOUR_QUESTIONS.length) return null
  if (flNo > 0) return 'high'
  if (flYes < FORCED_LABOUR_QUESTIONS.length) return 'medium'
  return 'low'
}

/** Badge tone for one EU shipment's GSP status: suspended is danger, unconfirmed is warning, the rest neutral. */
export function gspShipmentTone(r: EuGspResult): Tone {
  return r.status === 'suspended' ? 'danger' : r.status === 'unconfirmed' ? 'warning' : 'neutral'
}
