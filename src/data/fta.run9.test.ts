import { describe, it, expect } from 'vitest'
import { FTA_DATABASE, getFTAsUnderNegotiation } from './fta'

describe('EU row corrected in Run 9', () => {
  it("EU: status 'No FTA' (nothing in force), round still 'Concluded, not in force'", () => {
    expect(FTA_DATABASE.EU).toMatchObject({
      status: 'No FTA',
      round: 'Concluded, not in force',
      preferentialTariff: false,
    })
    expect(getFTAsUnderNegotiation()).not.toContain('EU')
  })
})
