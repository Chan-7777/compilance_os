import { describe, expect, it } from 'vitest'
import { plural } from './plural'

describe('plural', () => {
  it('prints the plural noun at zero', () => {
    expect(plural(0, 'bill')).toBe('0 bills')
  })

  it('prints the singular at exactly one', () => {
    expect(plural(1, 'bill')).toBe('1 bill')
    expect(plural(1, 'invoice line')).toBe('1 invoice line')
  })

  it('prints the plural noun at two and more', () => {
    expect(plural(2, 'bill')).toBe('2 bills')
    expect(plural(12, 'invoice line')).toBe('12 invoice lines')
  })

  it('uses an explicit irregular plural when one is given', () => {
    expect(plural(2, 'entry', 'entries')).toBe('2 entries')
    expect(plural(1, 'entry', 'entries')).toBe('1 entry')
    expect(plural(0, 'entry', 'entries')).toBe('0 entries')
  })

  it('prints a negative or fractional count as given with the plural noun', () => {
    expect(plural(-1, 'bill')).toBe('-1 bills')
    expect(plural(1.5, 'bill')).toBe('1.5 bills')
    expect(plural(0.5, 'entry', 'entries')).toBe('0.5 entries')
  })
})
