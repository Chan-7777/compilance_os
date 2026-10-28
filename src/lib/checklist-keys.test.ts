// FIX-24: a tick is identified by what the item says, not by its place in a list
// that changes with product, first country and HS code.
import { describe, it, expect } from 'vitest'
import { checklistItemKey, assignStableIds, translateLegacyKeys, DUTY_DRAWBACK_KEY } from './checklist-keys'
import { generateChecklist } from '@/utils/checklist-generator'
import type { ChecklistItem } from '@/types'

const item = (category: string, text: string): ChecklistItem => ({
  id: 0, category, item: text, priority: 'medium', phase: 'pre-shipment',
})

describe('checklistItemKey', () => {
  it('is the lower-case slug of category and item text joined by a colon', () => {
    expect(checklistItemKey('Documentation', 'Commercial Invoice with all required fields'))
      .toBe('documentation:commercial-invoice-with-all-required-fields')
  })

  it('gives the same key for the same input every time', () => {
    expect(checklistItemKey('Testing', 'Aflatoxin test (ESMA limit: 10 µg/kg)'))
      .toBe(checklistItemKey('Testing', 'Aflatoxin test (ESMA limit: 10 µg/kg)'))
  })

  it('collapses runs of other characters to one dash and trims dashes at the ends', () => {
    expect(checklistItemKey(' Indian Compliance ', "  Claim -- India's duty!  "))
      .toBe('indian-compliance:claim-india-s-duty')
  })

  it('tells items apart by category as well as text', () => {
    expect(checklistItemKey('Testing', 'Packing')).not.toBe(checklistItemKey('Labeling', 'Packing'))
  })
})

describe('assignStableIds', () => {
  it('sets each id to its key and leaves the order alone', () => {
    const out = assignStableIds([item('Documentation', 'Packing List'), item('Customs', 'Customs Declaration')])
    expect(out.map(i => i.id)).toEqual(['documentation:packing-list', 'customs:customs-declaration'])
  })

  it('gives a repeated key -2, -3 so ids stay unique', () => {
    const out = assignStableIds([item('Testing', 'Lab report'), item('Testing', 'Lab report'), item('Testing', 'Lab report')])
    expect(out.map(i => i.id)).toEqual(['testing:lab-report', 'testing:lab-report-2', 'testing:lab-report-3'])
  })

  it('does not change the list it was given', () => {
    const input = [item('Documentation', 'Packing List')]
    assignStableIds(input)
    expect(input[0].id).toBe(0)
  })
})

describe('translateLegacyKeys', () => {
  it('maps a positional id to the key of the item at that position for the row\'s product and country', () => {
    const first = String(generateChecklist('steel', 'EU')[0].id)
    expect(first).toBe('documentation:commercial-invoice-with-all-required-fields')
    expect(translateLegacyKeys({ '1': true }, 'steel', 'EU')).toEqual({ [first]: true })
  })

  it('translates the seeded Meridian ticks (1, 2, 4, 7) item by item', () => {
    const list = generateChecklist('steel', 'EU')
    expect(translateLegacyKeys({ '1': true, '2': true, '4': true, '7': false }, 'steel', 'EU')).toEqual({
      [String(list[0].id)]: true, [String(list[1].id)]: true, [String(list[3].id)]: true, [String(list[6].id)]: false,
    })
  })

  it('maps the old duty drawback id 9001 to its fixed key', () => {
    expect(translateLegacyKeys({ '9001': true }, 'steel', 'EU')).toEqual({ [DUTY_DRAWBACK_KEY]: true })
    expect(DUTY_DRAWBACK_KEY).toBe('indian-compliance:duty-drawback')
  })

  it('leaves keys that are not all digits as they are', () => {
    expect(translateLegacyKeys({ 'documentation:packing-list': true }, 'steel', 'EU')).toEqual({ 'documentation:packing-list': true })
  })

  it('keeps a tick whose position the list no longer has, so nothing saved is dropped', () => {
    expect(translateLegacyKeys({ '9999': true }, 'steel', 'EU')).toEqual({ '9999': true })
  })

  it('keeps digit keys unchanged for a country it cannot build a list for', () => {
    expect(translateLegacyKeys({ '3': true }, 'steel', 'Atlantis')).toEqual({ '3': true })
  })
})
