import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Badge, type BadgeVariant } from './Badge'
import { DataChip, CountryChip } from './Chip'
import { badgeTone, statusTone } from './status-tone'
import { invoiceStatusTone, ftaStatusTone, schemeStatusTone, reviewVerdictTone, reviewSeverityTone, reviewRatingTone } from './status-tone'
import { ds } from '@theme/ds'
import { toCountryCode, countryName } from './country'

// Plan 02-03 task 2: status colours have one meaning (DS-01), countries are
// grey 2-letter chips and never a flag (DS-04, D-12).

const REGIONAL_INDICATOR = /[\u{1F1E6}-\u{1F1FF}]/u

describe('Badge', () => {
  it('renders the four canonical tones under their own name', () => {
    for (const tone of ['success', 'warning', 'danger', 'neutral'] as const) {
      const { unmount } = render(<Badge variant={tone}>{tone} text</Badge>)
      expect(screen.getByText(`${tone} text`).getAttribute('data-variant')).toBe(tone)
      unmount()
    }
  })

  it('maps every legacy name to its canonical tone', () => {
    const map: Record<string, string> = {
      primary: 'neutral',
      default: 'neutral',
      info: 'neutral',
      'info-soft': 'neutral',
      'success-soft': 'success',
      'risk-low': 'success',
      'warning-soft': 'warning',
      'amber-soft': 'warning',
      'risk-medium': 'warning',
      'danger-soft': 'danger',
      'risk-high': 'danger',
    }
    for (const [legacy, tone] of Object.entries(map)) {
      const { unmount } = render(<Badge variant={legacy as BadgeVariant}>x</Badge>)
      expect(screen.getByText('x').getAttribute('data-variant'), legacy).toBe(tone)
      unmount()
    }
  })

  it('maps an unknown variant to neutral, never to a status colour', () => {
    render(<Badge variant={'mystery' as BadgeVariant}>odd</Badge>)
    expect(screen.getByText('odd').getAttribute('data-variant')).toBe('neutral')
    expect(badgeTone('mystery')).toBe('neutral')
    expect(badgeTone(undefined)).toBe('neutral')
  })

  it('uses the soft background, dark text and 1px border of each tone, never teal', () => {
    const expected = {
      success: ['#166534', '#DCFCE7', '#BBF7D0'],
      warning: ['#92400E', '#FEF3C7', '#FDE68A'],
      danger: ['#991B1B', '#FEE2E2', '#FECACA'],
      neutral: ['#334155', '#F1F5F9', '#E2E8F0'],
    } as const
    for (const tone of Object.keys(expected) as (keyof typeof expected)[]) {
      const [text, bg, border] = expected[tone]
      const { unmount } = render(<Badge variant={tone}>word</Badge>)
      const el = screen.getByText('word')
      expect(el).toHaveStyle({ color: text, backgroundColor: bg })
      expect(el.style.border).toContain('1px solid')
      expect(el).toHaveStyle({ borderColor: border })
      expect(el.getAttribute('style')?.toLowerCase()).not.toContain('0f766e')
      expect(el).toHaveClass('ds-badge')
      expect(el.hasAttribute('role')).toBe(false)
      unmount()
    }
  })

  it('renders nothing for empty content, so a colour never appears without a word', () => {
    for (const empty of ['', null, undefined, false]) {
      const { container, unmount } = render(<Badge variant="danger">{empty}</Badge>)
      expect(container.firstChild).toBeNull()
      unmount()
    }
  })

  it('defaults to neutral', () => {
    render(<Badge>plain</Badge>)
    expect(screen.getByText('plain').getAttribute('data-variant')).toBe('neutral')
  })

  it('marks a wrapping badge only when asked, and keeps its tone', () => {
    const { unmount } = render(<Badge variant="danger" wrap>a long sentence</Badge>)
    const el = screen.getByText('a long sentence')
    expect(el.getAttribute('data-wrap')).toBe('true')
    expect(el.getAttribute('data-variant')).toBe('danger')
    unmount()
    render(<Badge variant="danger">short</Badge>)
    expect(screen.getByText('short').hasAttribute('data-wrap')).toBe(false)
  })
})

describe('statusTone', () => {
  it('maps the existing status values to the UI-SPEC colours', () => {
    const success = ['realized', 'realised', 'received', 'Discharged', 'in force', 'compliant', 'low']
    const warning = ['pending', 'partial', 'confirm_with_ad', 'on_track', 'due', 'medium']
    const danger = ['overdue', 'advance_or_lc_only', 'Expired', 'blocked', 'failed', 'high']
    for (const v of success) expect(statusTone(v), v).toBe('success')
    for (const v of warning) expect(statusTone(v), v).toBe('warning')
    for (const v of danger) expect(statusTone(v), v).toBe('danger')
  })

  it('sends document types, drafts and anything unknown to neutral', () => {
    for (const v of ['firc', 'BRC', 'draft', 'closed', 'not run', 'unknown', 'whatever', '']) {
      expect(statusTone(v), v).toBe('neutral')
    }
    expect(statusTone(undefined)).toBe('neutral')
    expect(statusTone(null)).toBe('neutral')
  })

  it('is case-insensitive', () => {
    expect(statusTone('REALIZED')).toBe('success')
    expect(statusTone('Pending')).toBe('warning')
    expect(statusTone('expired')).toBe('danger')
  })

  // Plan 02.2-02: IGST refund, Advance Authorisation, EPCG and RoDTEP statuses.
  // Green only when money is received or the obligation is discharged; amber when
  // the exporter must act; red for a default or a rejection; waiting states stay neutral.
  it('maps the IGST, AA, EPCG and RoDTEP statuses (T-02.2-05: only credited and fulfilled are green)', () => {
    for (const v of ['credited', 'fulfilled']) expect(statusTone(v), v).toBe('success')
    for (const v of ['deficiency_memo', 'unclaimed']) expect(statusTone(v), v).toBe('warning')
    for (const v of ['defaulted', 'rejected']) expect(statusTone(v), v).toBe('danger')
  })

  it('keeps the waiting statuses neutral, so a sanctioned refund is never shown as received', () => {
    for (const v of ['filed', 'under_processing', 'sanctioned', 'active', 'surrendered', 'extended']) {
      expect(statusTone(v), v).toBe('neutral')
    }
  })

  it('is case- and space-insensitive for the new statuses, and empty or missing is neutral', () => {
    expect(statusTone(' Credited ')).toBe('success')
    expect(statusTone('FULFILLED')).toBe('success')
    expect(statusTone(' Deficiency_Memo')).toBe('warning')
    expect(statusTone('Rejected ')).toBe('danger')
    expect(statusTone('')).toBe('neutral')
    expect(statusTone('   ')).toBe('neutral')
    expect(statusTone(null)).toBe('neutral')
    expect(statusTone(undefined)).toBe('neutral')
  })
})

// Plan 02.3-03: invoices have their own tone map, because a generic draft stays
// neutral elsewhere (statusTone('draft') above) while an invoice draft needs the
// exporter to finish and issue it.
describe('invoiceStatusTone', () => {
  it('maps draft to warning, issued to success and cancelled to neutral', () => {
    expect(invoiceStatusTone('draft')).toBe('warning')
    expect(invoiceStatusTone('issued')).toBe('success')
    expect(invoiceStatusTone('cancelled')).toBe('neutral')
  })

  it('leaves the shared statusTone map alone: a generic draft is still neutral', () => {
    expect(statusTone('draft')).toBe('neutral')
    expect(statusTone('issued')).toBe('neutral')
    expect(statusTone('cancelled')).toBe('neutral')
  })

  it('draws a cancelled invoice in the grey info look and a draft in the amber needs look', () => {
    const { unmount } = render(<Badge variant={invoiceStatusTone('cancelled')}>Cancelled</Badge>)
    expect(screen.getByText('Cancelled')).toHaveStyle({
      color: ds.colors.status.info.text,
      backgroundColor: ds.colors.status.info.bg,
      borderColor: ds.colors.status.info.border,
    })
    unmount()
    render(<Badge variant={invoiceStatusTone('draft')}>Draft</Badge>)
    expect(screen.getByText('Draft')).toHaveStyle({
      color: ds.colors.status.needs.text,
      backgroundColor: ds.colors.status.needs.bg,
      borderColor: ds.colors.status.needs.border,
    })
  })

  it('draws an issued invoice in the green done look', () => {
    render(<Badge variant={invoiceStatusTone('issued')}>Issued</Badge>)
    expect(screen.getByText('Issued')).toHaveStyle({
      color: ds.colors.status.done.text,
      backgroundColor: ds.colors.status.done.bg,
    })
  })
})

describe('toCountryCode and countryName', () => {
  it('returns null for missing or blank input', () => {
    expect(toCountryCode(null)).toBeNull()
    expect(toCountryCode(undefined)).toBeNull()
    expect(toCountryCode('')).toBeNull()
    expect(toCountryCode('   ')).toBeNull()
  })

  it('maps the app names and aliases to 2-letter codes', () => {
    expect(toCountryCode('UK')).toBe('GB')
    expect(toCountryCode('uae')).toBe('AE')
    expect(toCountryCode('Japan')).toBe('JP')
    expect(toCountryCode('Australia')).toBe('AU')
    expect(toCountryCode('India')).toBe('IN')
    expect(toCountryCode('USA')).toBe('US')
    expect(toCountryCode('in')).toBe('IN')
    expect(toCountryCode('de')).toBe('DE')
    expect(toCountryCode('EU')).toBe('EU')
  })

  it('returns an unknown longer value trimmed and unchanged', () => {
    expect(toCountryCode('  Narnia Republic ')).toBe('Narnia Republic')
  })

  it('names known codes and returns null for unknown ones', () => {
    expect(countryName('EU')).toBe('European Union')
    expect(countryName('GB')).toBe('United Kingdom')
    expect(countryName('AE')).toBe('United Arab Emirates')
    expect(countryName('DE')).toBe('Germany')
    expect(countryName('ZZ')).toBeNull()
  })
})

describe('CountryChip', () => {
  it('prints the code as text with the country name as title', () => {
    render(<CountryChip code="DE" />)
    const chip = screen.getByText('DE')
    expect(chip.getAttribute('title')).toBe('Germany')
    expect(chip).toHaveClass('ds-chip')
  })

  it('prints GB for UK, AE for UAE, JP for Japan, AU for Australia, IN for in', () => {
    const cases: [string, string][] = [['UK', 'GB'], ['UAE', 'AE'], ['Japan', 'JP'], ['Australia', 'AU'], ['in', 'IN']]
    for (const [input, printed] of cases) {
      const { unmount } = render(<CountryChip code={input} />)
      expect(screen.getByText(printed), input).toBeInTheDocument()
      unmount()
    }
    render(<CountryChip code="UK" />)
    expect(screen.getByText('GB').getAttribute('title')).toBe('United Kingdom')
  })

  it('gives EU the aria-label European Union', () => {
    render(<CountryChip code="EU" />)
    const chip = screen.getByText('EU')
    expect(chip.getAttribute('aria-label')).toBe('European Union')
    expect(chip.getAttribute('title')).toBe('European Union')
  })

  it('is a grey outlined chip: 1px #CBD5E1 border, #475569 text, no status colour', () => {
    render(<CountryChip code="US" />)
    const chip = screen.getByText('US')
    expect(chip.style.border).toContain('1px solid')
    expect(chip).toHaveStyle({ borderColor: '#CBD5E1', color: '#475569' })
  })

  it('renders an em dash and no chip for null, undefined or empty', () => {
    for (const code of [null, undefined, '']) {
      const { container, unmount } = render(<CountryChip code={code} />)
      expect(container.textContent).toBe('—')
      expect(container.querySelector('.ds-chip')).toBeNull()
      unmount()
    }
  })

  it('prints an unknown longer value in full', () => {
    render(<CountryChip code="Narnia Republic" />)
    expect(screen.getByText('Narnia Republic')).toBeInTheDocument()
  })

  it('never prints a regional-indicator (flag) code point', () => {
    const { container } = render(
      <>
        <CountryChip code="UK" />
        <CountryChip code="EU" />
        <CountryChip code="IN" />
        <DataChip>BRC</DataChip>
        <Badge variant="success">Realized</Badge>
      </>,
    )
    expect(REGIONAL_INDICATOR.test(container.textContent ?? '')).toBe(false)
  })
})

describe('DataChip', () => {
  it('renders a document type in the same grey chip', () => {
    render(<DataChip>BRC</DataChip>)
    const chip = screen.getByText('BRC')
    expect(chip).toHaveClass('ds-chip')
    expect(chip.style.border).toContain('1px solid')
    expect(chip).toHaveStyle({ borderColor: '#CBD5E1', color: '#475569' })
  })
})

describe('ftaStatusTone and schemeStatusTone (02.5)', () => {
  it('ftaStatusTone: Active is success, trimmed and case-insensitive', () => {
    expect(ftaStatusTone('Active')).toBe('success')
    expect(ftaStatusTone('active ')).toBe('success')
  })

  it('ftaStatusTone: Under Negotiation is warning', () => {
    expect(ftaStatusTone('Under Negotiation')).toBe('warning')
  })

  it('ftaStatusTone: anything else is neutral', () => {
    expect(ftaStatusTone('Proposed')).toBe('neutral')
    expect(ftaStatusTone('')).toBe('neutral')
    expect(ftaStatusTone(undefined)).toBe('neutral')
  })

  it('schemeStatusTone: Active success, replaced neutral, otherwise warning', () => {
    expect(schemeStatusTone('Active', false)).toBe('success')
    expect(schemeStatusTone('Active', true)).toBe('success')
    expect(schemeStatusTone('Replaced by RoDTEP', true)).toBe('neutral')
    expect(schemeStatusTone('Check current rates', false)).toBe('warning')
    expect(schemeStatusTone('Sector-specific', false)).toBe('warning')
  })

  it('statusTone is unchanged: active stays neutral', () => {
    expect(statusTone('active')).toBe('neutral')
  })
})

describe('review tone maps (02.6)', () => {
  it('reviewVerdictTone maps clear/pass, review/flag, risky/fail', () => {
    expect(reviewVerdictTone('clear')).toBe('success')
    expect(reviewVerdictTone('pass')).toBe('success')
    expect(reviewVerdictTone('review')).toBe('warning')
    expect(reviewVerdictTone('flag')).toBe('warning')
    expect(reviewVerdictTone('risky')).toBe('danger')
    expect(reviewVerdictTone('fail')).toBe('danger')
    expect(reviewVerdictTone('x')).toBe('neutral')
    expect(reviewVerdictTone('')).toBe('neutral')
  })
  it('reviewSeverityTone: medium and low are neutral', () => {
    expect(reviewSeverityTone('critical')).toBe('danger')
    expect(reviewSeverityTone('high')).toBe('warning')
    expect(reviewSeverityTone('warning')).toBe('warning')
    expect(reviewSeverityTone('medium')).toBe('neutral')
    expect(reviewSeverityTone('low')).toBe('neutral')
    expect(reviewSeverityTone(null)).toBe('neutral')
  })
  it('reviewRatingTone and the untouched statusTone', () => {
    expect(reviewRatingTone('favourable')).toBe('success')
    expect(reviewRatingTone('unfavourable')).toBe('danger')
    expect(reviewRatingTone('standard')).toBe('neutral')
    expect(statusTone('high')).toBe('danger')
    expect(statusTone('medium')).toBe('warning')
  })
})
