import { File as FileIcon, FileText, Package, Ship, type LucideIcon } from 'lucide-react'
import type { DocumentReviewResult } from '@/lib/api'
import { reviewVerdictTone, type Tone } from '@/components/ds/status-tone'
import { plural } from '@/lib/plural'
import type { ReviewCount } from './ReviewVerdict'

export type DocType = 'invoice' | 'packing_list' | 'shipping_bill' | 'other'

export const DOC_TYPE_ICONS: Record<DocType, LucideIcon> = {
  invoice: FileText,
  packing_list: Package,
  shipping_bill: Ship,
  other: FileIcon,
}

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  invoice: 'Commercial Invoice',
  packing_list: 'Packing List',
  shipping_bill: 'Shipping Bill Draft',
  other: 'Other Document',
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Same rule order as the old handleFileAdd: invoice, then packing, then shipping bill.
export function detectDocType(fileName: string): DocType {
  const name = fileName.toLowerCase()
  if (name.includes('invoice') || name.includes('inv')) return 'invoice'
  if (name.includes('packing') || name.includes('pack')) return 'packing_list'
  if (name.includes('shipping') || name.includes('bill') || name.includes('sb')) return 'shipping_bill'
  return 'other'
}

export const DOCUMENT_VERDICT: Record<DocumentReviewResult['verdict'], { label: string; tone: Tone }> = {
  pass: { label: 'Clear to ship', tone: reviewVerdictTone('pass') },
  flag: { label: 'Review needed', tone: reviewVerdictTone('flag') },
  fail: { label: 'Do not ship', tone: reviewVerdictTone('fail') },
}

export function documentCounts(result: DocumentReviewResult): ReviewCount[] {
  const critical = result.issues.filter(i => i.severity === 'critical').length
  const warning = result.issues.filter(i => i.severity === 'warning').length
  const counts: ReviewCount[] = []
  if (critical > 0) counts.push({ text: `${critical} critical`, tone: 'danger' })
  if (warning > 0) counts.push({ text: plural(warning, 'warning'), tone: 'warning' })
  if (result.issues.length === 0) counts.push({ text: 'No issues found', tone: 'success' })
  return counts
}
