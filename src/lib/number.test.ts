import { describe, expect, it } from 'vitest'
import { formatKg } from './number'

describe('formatKg', () => {
  it.each([
    [12000, '12,000'],
    [1234567, '12,34,567'],
    [12345.6789, '12,345.679'],
    [0, '0'],
    [20000, '20,000'],
    [8000, '8,000'],
  ])('prints %s as %s', (n, text) => {
    expect(formatKg(n)).toBe(text)
  })
})
