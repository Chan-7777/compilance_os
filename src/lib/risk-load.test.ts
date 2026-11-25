import { describe, it, expect } from 'vitest'
import { riskStatusFor } from './risk-load'

describe('riskStatusFor', () => {
  it('no market selected is ready, whatever App says (App never settles its status then)', () => {
    expect(riskStatusFor(0, 'loading')).toBe('ready')
    expect(riskStatusFor(0, 'failed')).toBe('ready')
  })

  it('markets selected passes the status through', () => {
    expect(riskStatusFor(2, 'loading')).toBe('loading')
    expect(riskStatusFor(2, 'failed')).toBe('failed')
    expect(riskStatusFor(2, 'ready')).toBe('ready')
  })

  it('no product set is ready too', () => {
    expect(riskStatusFor(2, 'loading', false)).toBe('ready')
  })
})
