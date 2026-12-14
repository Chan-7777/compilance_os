import { describe, it, expect, vi, afterEach } from 'vitest'
import { declarationHtml, openDeclaration, type DeclarationBill } from './edpms-declaration'
import type { CompanyProfile } from '@/types'

const company = { name: 'Acme Exports', iec: '0312345678', address: '12 Mill Road', city: 'Pune' } as CompanyProfile
const bills: DeclarationBill[] = [
  { number: '7203451', sbDate: '2026-08-18', valueInr: 950000 },
  { number: '7311290', valueInr: 1000000 },
]

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('the bank declaration letter (D-10)', () => {
  it('lists every bill with its number, date and rupee value', () => {
    const html = declarationHtml(bills, company, { quarter: 'Jul to Sep 2026' })
    expect(html).toContain('7203451')
    expect(html).toContain('18 Aug 2026')
    expect(html).toContain('9,50,000')
    expect(html).toContain('7311290')
    expect(html).toContain('10,00,000')
    expect(html).toContain('Acme Exports')
    expect(html).toContain('0312345678')
    expect(html).toContain('12 Mill Road, Pune')
    expect(html).toContain('Jul to Sep 2026')
  })

  it('says realised in full or otherwise, asks to close, and claims nothing is closed', () => {
    const html = declarationHtml(bills, company)
    expect(html).toContain('has been realised, in full or otherwise')
    expect(html).toContain('We request you to close these entries in EDPMS')
    expect(html).toContain('FEMA 23(R)/2026-RB')
    expect(html).not.toMatch(/(is|are|has been|have been|will be|stands?) closed/i)
    expect(html).not.toMatch(/within \d+ days|deadline/i)
  })

  it('escapes every user value', () => {
    const nasty = '<script>"x"&\'y\''
    const html = declarationHtml(
      [{ number: nasty, valueInr: 1 }],
      { name: nasty, iec: nasty, address: nasty, designation: nasty } as CompanyProfile,
      { quarter: nasty },
    )
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('"x"')
    expect(html).toContain('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;')
  })

  it('is dated with the user’s own day, not the UTC day', () => {
    process.env.TZ = 'Asia/Kolkata'
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T19:00:00Z'))
    expect(declarationHtml(bills, company)).toContain('Date: 14 Dec 2026')
  })

  it('opens in a new window', () => {
    const doc = { write: vi.fn(), close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue({ document: doc } as unknown as Window)
    openDeclaration(bills, company)
    expect(doc.write).toHaveBeenCalledWith(expect.stringContaining('7203451'))
  })
})
