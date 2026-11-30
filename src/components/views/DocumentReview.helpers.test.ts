import { describe, it, expect } from 'vitest'
import { FileText, Package, Ship, File as FileIcon } from 'lucide-react'
import {
  DOC_TYPE_ICONS,
  DOC_TYPE_LABELS,
  DOCUMENT_VERDICT,
  detectDocType,
  documentCounts,
  formatBytes,
} from './DocumentReview.helpers'

const issue = (severity: 'critical' | 'warning' | 'info') => ({ severity, field: 'f', finding: 'x', fix: 'y' })
const result = (issues: ReturnType<typeof issue>[]) => ({ verdict: 'flag' as const, score: 10, summary: 's', issues })

describe('detectDocType', () => {
  it.each([
    ['invoice-1.pdf', 'invoice'],
    ['Inv2.PDF', 'invoice'],
    ['packing.pdf', 'packing_list'],
    ['pack-1.png', 'packing_list'],
    ['shipping-bill.pdf', 'shipping_bill'],
    ['bill.pdf', 'shipping_bill'],
    ['sb1.pdf', 'shipping_bill'],
    ['notes.pdf', 'other'],
    ['', 'other'],
    ['invoice-packing.pdf', 'invoice'],
  ])('%s is %s', (name, type) => {
    expect(detectDocType(name)).toBe(type)
  })
})

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [512, '512 B'],
    [1023, '1023 B'],
    [1024, '1.0 KB'],
    [1536, '1.5 KB'],
    [1048575, '1024.0 KB'],
    [1048576, '1.0 MB'],
    [5242880, '5.0 MB'],
  ])('%i prints %s', (n, s) => {
    expect(formatBytes(n)).toBe(s)
  })
})

describe('tables', () => {
  it('has the four labels and icons', () => {
    expect(DOC_TYPE_LABELS).toEqual({
      invoice: 'Commercial Invoice',
      packing_list: 'Packing List',
      shipping_bill: 'Shipping Bill Draft',
      other: 'Other Document',
    })
    expect(DOC_TYPE_ICONS).toEqual({ invoice: FileText, packing_list: Package, shipping_bill: Ship, other: FileIcon })
  })

  it('maps the verdicts to labels and tones', () => {
    expect(DOCUMENT_VERDICT.pass).toEqual({ label: 'Clear to ship', tone: 'success' })
    expect(DOCUMENT_VERDICT.flag).toEqual({ label: 'Review needed', tone: 'warning' })
    expect(DOCUMENT_VERDICT.fail).toEqual({ label: 'Do not ship', tone: 'danger' })
  })
})

describe('documentCounts', () => {
  it('says no issues found for an empty list', () => {
    expect(documentCounts(result([]))).toEqual([{ text: 'No issues found', tone: 'success' }])
  })
  it('counts critical and one warning', () => {
    expect(documentCounts(result([issue('critical'), issue('warning'), issue('info')]))).toEqual([
      { text: '1 critical', tone: 'danger' },
      { text: '1 warning', tone: 'warning' },
    ])
  })
  it('pluralises warnings and leaves out zero counts', () => {
    expect(documentCounts(result([issue('warning'), issue('warning')]))).toEqual([{ text: '2 warnings', tone: 'warning' }])
    expect(documentCounts(result([issue('info')]))).toEqual([])
  })
})
