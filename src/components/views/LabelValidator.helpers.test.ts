import { describe, it, expect } from 'vitest'
import { FileText, Globe } from 'lucide-react'
import { CATEGORY_ICONS, categoryIcon, categoryTone, overallStatusView } from './LabelValidator.helpers'

describe('categoryTone', () => {
  it('0 of 0 is neutral, not success', () => {
    expect(categoryTone(0, 0)).toBe('neutral')
  })

  it('none passed is neutral, some is warning, all is success', () => {
    expect(categoryTone(0, 3)).toBe('neutral')
    expect(categoryTone(1, 3)).toBe('warning')
    expect(categoryTone(3, 3)).toBe('success')
  })
})

describe('categoryIcon', () => {
  it('maps the eight categories and falls back to the document icon', () => {
    expect(Object.keys(CATEGORY_ICONS)).toHaveLength(8)
    expect(categoryIcon('Language')).toBe(Globe)
    expect(categoryIcon('Something else')).toBe(FileText)
  })
})

describe('overallStatusView', () => {
  it('gives the words and tone for each status', () => {
    expect(overallStatusView('compliant')).toEqual({ label: 'Compliant', tone: 'success' })
    expect(overallStatusView('partially_compliant')).toEqual({ label: 'Partially compliant', tone: 'warning' })
    expect(overallStatusView('non_compliant')).toEqual({ label: 'Non-compliant', tone: 'danger' })
  })
})
