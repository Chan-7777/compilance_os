import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import { formatDate, localToday, parseDisplayDate, toDisplayDate } from './date'
import { PENDING, NO_VALUE, NBSP } from './glyphs'

// One date format everywhere (DS-03): `15 Jul 2026`. A date-only string is a
// calendar day and must print the same day in every time zone, so the second
// verify command runs this file under TZ=America/Los_Angeles.

describe('glyphs', () => {
  it('PENDING is the en dash, NO_VALUE the em dash, NBSP the no-break space', () => {
    expect(PENDING).toBe('–')
    expect(NO_VALUE).toBe('—')
    expect(NBSP).toBe(' ')
  })
})

describe('formatDate', () => {
  it('prints a date-only string as day, short month, year', () => {
    expect(formatDate('2026-07-15')).toBe('15 Jul 2026')
    expect(formatDate('2026-09-24')).toBe('24 Sep 2026')
  })

  it('maps all twelve months and never prints Sept', () => {
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    names.forEach((name, i) => {
      const mm = String(i + 1).padStart(2, '0')
      const out = formatDate(`2026-${mm}-10`)
      expect(out).toBe(`10 ${name} 2026`)
      expect(out).not.toContain('Sept')
    })
  })

  it('drops the leading zero on the day', () => {
    expect(formatDate('2026-01-05')).toBe('5 Jan 2026')
  })

  it.each([null, undefined, '', 'abc', '2026-02-31', '2026-13-01', '2026-00-10'])(
    'returns the no-value dash for %s, never Invalid Date',
    value => {
      const out = formatDate(value as string | null | undefined)
      expect(out).toBe('—')
      expect(out).not.toContain('Invalid')
    },
  )

  it('accepts a real leap day and rejects a fake one', () => {
    expect(formatDate('2028-02-29')).toBe('29 Feb 2028')
    expect(formatDate('2026-02-29')).toBe('—')
  })

  it('prints the local calendar day for a Date object', () => {
    expect(formatDate(new Date(2026, 6, 15, 10, 30))).toBe('15 Jul 2026')
  })

  it('prints the local calendar day for an ISO timestamp without a zone and for epoch millis', () => {
    expect(formatDate('2026-07-15T10:30:00')).toBe('15 Jul 2026')
    expect(formatDate(new Date(2026, 6, 15, 10, 30).getTime())).toBe('15 Jul 2026')
  })

  it('returns the no-value dash for an invalid Date object', () => {
    expect(formatDate(new Date('nope'))).toBe('—')
  })
})

describe('parseDisplayDate', () => {
  it('turns dd/mm/yyyy into an ISO date', () => {
    expect(parseDisplayDate('15/07/2026')).toBe('2026-07-15')
  })

  it('accepts an ISO date typed or pasted', () => {
    expect(parseDisplayDate('2026-07-15')).toBe('2026-07-15')
  })

  it.each([
    '31/02/2026',
    '29/02/2026',
    '15/7/2026',
    '15/07/26',
    '00/07/2026',
    '15/13/2026',
    '15/07/1899',
    '15/07/2100',
    '',
  ])('returns null for %s', text => {
    expect(parseDisplayDate(text)).toBeNull()
  })

  it('accepts a real leap day', () => {
    expect(parseDisplayDate('29/02/2028')).toBe('2028-02-29')
  })
})

describe('toDisplayDate', () => {
  it('turns an ISO date into dd/mm/yyyy', () => {
    expect(toDisplayDate('2026-07-15')).toBe('15/07/2026')
  })

  it('returns an empty string for empty or invalid input', () => {
    expect(toDisplayDate('')).toBe('')
    expect(toDisplayDate('2026-02-31')).toBe('')
    expect(toDisplayDate('abc')).toBe('')
  })

  it('round-trips through parseDisplayDate', () => {
    expect(parseDisplayDate(toDisplayDate('2026-01-05'))).toBe('2026-01-05')
  })
})

// Windows node ignores an IANA zone in the TZ environment variable at start-up
// (it prints the machine zone), but honours process.env.TZ set inside the
// process. Setting it here proves the calendar-day rule on every host, so the
// result does not depend on how the shell passes TZ.
describe('formatDate under America/Los_Angeles', () => {
  const original = process.env.TZ

  beforeAll(() => {
    process.env.TZ = 'America/Los_Angeles'
  })

  afterAll(() => {
    if (original === undefined) delete process.env.TZ
    else process.env.TZ = original
  })

  it('really runs in the Los Angeles zone (7 or 8 hours behind UTC)', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Los_Angeles')
    expect([420, 480]).toContain(new Date(2026, 6, 15).getTimezoneOffset())
  })

  it('a date-only string prints the same calendar day, not the day before', () => {
    expect(formatDate('2026-07-15')).toBe('15 Jul 2026')
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026')
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026')
  })

  it('a local-time timestamp prints the local calendar day', () => {
    expect(formatDate('2026-07-15T23:30:00')).toBe('15 Jul 2026')
  })
})

// localToday is the user's own calendar day as YYYY-MM-DD, read from the local
// date parts (never toISOString, which is UTC). Between 00:00 and 05:30 IST the
// UTC day is still yesterday, so a deadline or rate window would shift a day.
describe('localToday', () => {
  it('reads the local year, month and day, zero-padded', () => {
    expect(localToday(new Date(2026, 0, 5, 12, 0))).toBe('2026-01-05')
    expect(localToday(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })

  it('defaults to the current moment', () => {
    expect(localToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  describe('under Asia/Kolkata', () => {
    const original = process.env.TZ

    beforeAll(() => {
      process.env.TZ = 'Asia/Kolkata'
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    afterAll(() => {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    })

    it('really runs in the India zone (UTC+5:30)', () => {
      // ICU may report the older alias for the same zone.
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toMatch(/^Asia\/(Kolkata|Calcutta)$/)
      expect(new Date(2026, 10, 10).getTimezoneOffset()).toBe(-330)
    })

    it('at 00:30 IST on 10 Nov (19:00 UTC on 9 Nov) it is the IST date, not the UTC date', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-11-09T19:00:00Z'))
      expect(new Date().toISOString().slice(0, 10)).toBe('2026-11-09')
      expect(localToday()).toBe('2026-11-10')
    })

    it('an explicit instant is read in the local zone too', () => {
      expect(localToday(new Date('2026-11-09T19:00:00Z'))).toBe('2026-11-10')
      expect(localToday(new Date('2026-11-10T18:29:59Z'))).toBe('2026-11-10')
      expect(localToday(new Date('2026-11-10T18:30:00Z'))).toBe('2026-11-11')
    })
  })
})
