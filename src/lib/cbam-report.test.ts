import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { generateCBAMDeclaration, type CBAMConsignment } from './cbam-report'
import { CBAM_LEVY_BASIS } from '@/data/cbam-price'

// The declaration is written into a window.open('') page, which shares the
// app's origin. Row data was already escaped; the reference number (built
// from the quarter) and the carbon price were not.

const PAYLOAD = `<img src=x onerror=alert(1)>"><script>alert(2)</script>'&`

function capture(run: () => void): string {
  let written = ''
  const fakeWin = { document: { write: (s: string) => { written += s }, close: () => {} } }
  const spy = vi.spyOn(window, 'open').mockReturnValue(fakeWin as unknown as Window)
  try {
    run()
  } finally {
    spy.mockRestore()
  }
  expect(written).not.toBe('')
  return written
}

const ROWS: CBAMConsignment[] = [
  { shippingBillNo: '7703366', date: '2026-07-14', hsCode: '7304.41', description: 'Seamless stainless tubes',
    sector: 'Iron and steel', weightTonnes: 12.5, weightSource: 'declared', co2eTonnes: 23.75,
    emissionsSource: 'climatiq', intensity: 1.9 },
  { shippingBillNo: null, date: '2026-08-02', hsCode: '7208.10', description: 'Hot-rolled coil',
    sector: 'Iron and steel', weightTonnes: 30, weightSource: 'estimated', co2eTonnes: 57,
    emissionsSource: 'default', intensity: 1.9 },
]
const EXPORTER = { name: 'Meridian Tubes Pvt Ltd', iec: '0312345678', gstin: '27AAECM4512R1Z2', address: 'Plot 14, MIDC Bhosari', city: 'Pune', state: 'Maharashtra' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-09-24T06:30:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
})

function noMarkup(html: string) {
  expect(html).not.toMatch(/<img/i)
  expect(html).not.toMatch(/<script/i)
  expect(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script, img').length).toBe(0)
}

describe('CBAM declaration escapes', () => {
  it('a hostile quarter, including in the reference number', () => {
    const html = capture(() => generateCBAMDeclaration(ROWS, `Q3 ${PAYLOAD}`, EXPORTER))
    noMarkup(html)
    // refNo strips whitespace from the quarter, so the payload arrives there intact.
    expect(new DOMParser().parseFromString(html, 'text/html').body.textContent)
      .toContain(`CBAM-Q3<imgsrc=xonerror=alert(1)>"><script>alert(2)</script>'&-`)
  })

  it('a hostile carbon price', () => {
    noMarkup(capture(() =>
      generateCBAMDeclaration(ROWS, 'Q3 2026', EXPORTER, PAYLOAD as unknown as number)))
  })
})

// Captured BEFORE the change; clean input must be byte-identical after.
describe('CBAM declaration, clean input renders exactly as before', () => {
  it('two consignments, one estimated', async () => {
    await expect(capture(() => generateCBAMDeclaration(ROWS, 'Q3 2026', EXPORTER)))
      .toMatchFileSnapshot('./__snapshots__/cbam-report/q3-2026.html')
  })
})

describe('CBAM declaration levy basis (FIX-31)', () => {
  it('prices the levy at the cited CBAM price and prints its basis', () => {
    const text = new DOMParser().parseFromString(capture(() => generateCBAMDeclaration(ROWS, 'Q3 2026', EXPORTER)), 'text/html').body.textContent ?? ''
    expect(text).toContain(`€${CBAM_LEVY_BASIS.eurPerTonne}/tCO₂e`)
    expect(text).toContain(CBAM_LEVY_BASIS.label)
    expect(text).toContain('€' + Math.round((23.75 + 57) * CBAM_LEVY_BASIS.eurPerTonne).toLocaleString('en-IN'))
  })
})

// The report is supplied by the operator of the installation; the CBAM declarant
// is the EU importer or its authorised declarant, never the Indian supplier
// (FIX-22). The section heading no longer names the supplier as declarant.
describe('CBAM declaration does not name the supplier as declarant', () => {
  it('heads the installation section "Operator of Installation"', () => {
    const doc = new DOMParser().parseFromString(capture(() => generateCBAMDeclaration(ROWS, 'Q3 2026', EXPORTER)), 'text/html')
    const titles = Array.from(doc.querySelectorAll('.section-title')).map(e => e.textContent ?? '')
    expect(titles).toContain('Operator of Installation')
    for (const t of titles) {
      expect(t).not.toMatch(/declarant/i)
      expect(t).not.toContain('Supplier /')
    }
  })
})
