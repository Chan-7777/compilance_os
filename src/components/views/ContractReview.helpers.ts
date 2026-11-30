import type { ContractReviewResult, ContractType } from '@/lib/api'
import { reviewVerdictTone, type Tone } from '@/components/ds/status-tone'
import type { ReviewCount } from './ReviewVerdict'

export const CONTRACT_TYPE_OPTIONS: { value: ContractType; label: string; desc: string }[] = [
  { value: 'sale_contract', label: 'Export Sale Contract', desc: 'Purchase order or export sales agreement' },
  { value: 'letter_of_credit', label: 'Letter of Credit', desc: 'Documentary credit (LC/DC)' },
  { value: 'freight_agreement', label: 'Freight / Forwarder', desc: 'Shipping line or freight forwarder agreement' },
  { value: 'bank_guarantee', label: 'Bank Guarantee', desc: 'Performance, advance payment, or standby LC' },
  { value: 'insurance_policy', label: 'Marine Insurance', desc: 'Cargo or marine insurance policy' },
  { value: 'other', label: 'Other', desc: 'Any other trade document' },
]

export const CONTRACT_VERDICT: Record<ContractReviewResult['verdict'], { label: string; tone: Tone }> = {
  clear: { label: 'Clear to sign', tone: reviewVerdictTone('clear') },
  review: { label: 'Review needed', tone: reviewVerdictTone('review') },
  risky: { label: 'Do not sign', tone: reviewVerdictTone('risky') },
}

export const CONTRACT_TOPICS = [
  'Export realisation period',
  'LC soft clauses',
  'INCOTERMS 2020',
  'DGFT obligations',
  'Arbitration risk',
  'Force majeure',
]

export function contractCounts(result: ContractReviewResult): ReviewCount[] {
  const critical = result.red_flags.filter(f => f.severity === 'critical').length
  const high = result.red_flags.filter(f => f.severity === 'high').length
  const fema = result.rbi_fema_flags.length
  const counts: ReviewCount[] = []
  if (critical > 0) counts.push({ text: `${critical} critical`, tone: 'danger' })
  if (high > 0) counts.push({ text: `${high} high-risk`, tone: 'warning' })
  if (fema > 0) counts.push({ text: `${fema} RBI/FEMA`, tone: 'warning' })
  if (result.red_flags.length === 0) counts.push({ text: 'No red flags', tone: 'success' })
  return counts
}

export function contractTabLabels(result: ContractReviewResult): string[] {
  return [
    `Red flags (${result.red_flags.length})`,
    `Key terms (${result.key_terms.length})`,
    `Missing provisions (${result.missing_provisions.length})`,
    `Negotiate (${result.negotiability.length})`,
    `Protect me (${result.protective_clauses?.length ?? 0})`,
  ]
}
