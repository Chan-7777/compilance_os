import { describe, it, expect } from 'vitest'
import { buyerKey, findMasterBuyer } from './buyer-match'
import type { Buyer } from './masters'

const buyer = (id: string, name: string): Buyer => ({
  id, name, address: null, country: 'Germany', taxId: null, paymentTerms: null, currency: null, incoterm: null,
})

describe('buyerKey', () => {
  it('ignores case, spaces and punctuation', () => {
    expect(buyerKey('Acme  GmbH.')).toBe(buyerKey('ACME GMBH'))
    expect(buyerKey('A.C.M.E. (GmbH)')).toBe('acmegmbh')
  })
  it('treats a composed and a decomposed accent as the same letter, and keeps the accent', () => {
    expect(buyerKey('Café')).toBe(buyerKey('Café'))
    expect(buyerKey('Café')).not.toBe(buyerKey('Cafe'))
  })
})

describe('findMasterBuyer', () => {
  const masters = [buyer('b1', 'ACME GmbH.')]
  it('returns the master with the same key', () => {
    expect(findMasterBuyer(masters, 'acme gmbh')?.id).toBe('b1')
  })
  it('does no fuzzy matching', () => {
    for (const name of ['Acme Trading', 'Acme', 'Acme GmbH Berlin']) expect(findMasterBuyer(masters, name)).toBeNull()
  })
  it('matches nothing for a name with no letters or digits', () => {
    expect(findMasterBuyer([buyer('b2', '--')], '..')).toBeNull()
    expect(findMasterBuyer(masters, '   ')).toBeNull()
  })
})
