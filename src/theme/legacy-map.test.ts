import { describe, it, expect } from 'vitest'
import {
  colors,
  fontFamily,
  spacing,
  borderRadius,
  shadow,
  fontSize,
  fontWeight,
  lineHeight,
  letterSpacing,
  transition,
  zIndex,
  documentColors,
} from '@theme/index'
import { ds } from '@theme/ds'

// Release B-2 (plan 02.1-01, D-17): every legacy key in src/theme/index.ts keeps
// its name and resolves to a ds.ts value per the UI-SPEC legacy token map.

// Contrast is computed with the WCAG 2.x relative-luminance formula, no library
// (copied from src/theme/ds.test.ts).
function channel(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function ratio(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

function leaves(node: unknown, path: string[] = []): Array<[string, string]> {
  if (typeof node === 'string') return [[path.join('.'), node]]
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => leaves(v, [...path, k]))
  }
  return []
}

describe('legacy colour map resolves from ds.ts', () => {
  it('accent pair is teal and cta is retired into it (D-08, no orange)', () => {
    expect(colors.accent).toBe('#0F766E')
    expect(colors.accentHover).toBe('#115E59')
    expect(colors.cta).toBe(colors.accent)
    expect(colors.ctaHover).toBe(colors.accentHover)
    expect(JSON.stringify(colors).toUpperCase()).not.toContain('#F97316')
  })

  it('primary is the neutral dark text colour (planner decision, not teal)', () => {
    expect(colors.primary).toBe('#1E293B')
    expect(colors.primaryHover).toBe('#1E293B')
  })

  it('info is grey (D-07)', () => {
    expect(colors.accentSurface).toBe('#F1F5F9')
    expect(colors.surfaces.infoBg).toBe('#F1F5F9')
    expect(colors.accentSurface).toBe(colors.surfaces.infoBg)
    expect(colors.surfaces.infoText).toBe('#334155')
    expect(colors.severity.info).toBe('#475569')
  })

  it('amber surfaces equal the warning pair and settled is amber', () => {
    expect(colors.surfaces.amberBg).toBe(colors.surfaces.warningBg)
    expect(colors.surfaces.amberText).toBe(colors.surfaces.warningText)
    expect(colors.outcome.settled.bg).toBe(colors.surfaces.amberBg)
    expect(colors.outcome.settled.text).toBe(colors.surfaces.amberText)
  })

  it('sidebar set is the light neutral set', () => {
    expect(colors.sidebar).toBe('#F1F5F9')
    expect(colors.sidebarHover).toBe('#E2E8F0')
    expect(colors.sidebarActive).toBe('#F1F5F9')
    expect(colors.sidebarActiveText).toBe('#0F766E')
    expect(colors.sidebarText).toBe('#1E293B')
    expect(colors.sidebarLabel).toBe('#475569')
    expect(colors.sidebarBorder).toBe('#E2E8F0')
  })

  it('risk, status and severity use the meaning colours', () => {
    expect(colors.risk.high).toBe('#B91C1C')
    expect(colors.status.error).toBe('#B91C1C')
    expect(colors.severity.critical).toBe('#B91C1C')
    expect(colors.risk.medium).toBe('#B45309')
    expect(colors.status.pending).toBe('#B45309')
    expect(colors.severity.warning).toBe('#B45309')
    expect(colors.risk.low).toBe('#166534')
    expect(colors.status.success).toBe('#166534')
    expect(colors.textMuted).toBe('#475569')
    expect(colors.textSubtle).toBe('#94A3B8')
  })

  it('page, surface and text come from ds', () => {
    expect(colors.background).toBe(ds.colors.page)
    expect(colors.surface).toBe(ds.colors.surface)
    expect(colors.text).toBe(ds.colors.text)
    expect(colors.border).toBe(ds.colors.divider)
    expect(colors.borderFocus).toBe(ds.colors.accent)
  })

  const colourLeaves = leaves(colors, ['colors'])

  it('has colour leaves to check', () => {
    expect(colourLeaves.length).toBeGreaterThan(40)
  })

  it.each(colourLeaves)('%s is #RRGGBB so a tint suffix stays valid', (_path, value) => {
    expect(value).toMatch(/^#[0-9A-F]{6}$/i)
    expect(`${value}15`).toMatch(/^#[0-9A-F]{8}$/i)
  })
})

describe('legacy shape tokens resolve from ds.ts', () => {
  it('borderRadius is 4/4/6/6 and full is unchanged', () => {
    expect(borderRadius.sm).toBe('4px')
    expect(borderRadius.md).toBe('4px')
    expect(borderRadius.lg).toBe('6px')
    expect(borderRadius.xl).toBe('6px')
    expect(borderRadius.full).toBe('9999px')
  })

  it('shadow sm/md are none and lg/xl are the one overlay shadow (D-03)', () => {
    expect(shadow.sm).toBe('none')
    expect(shadow.md).toBe('none')
    expect(shadow.lg).toBe(ds.shadow.overlay)
    expect(shadow.xl).toBe(ds.shadow.overlay)
  })

  it('fontWeight collapses to 400 and 600', () => {
    expect(fontWeight.normal).toBe('400')
    expect(fontWeight.medium).toBe('600')
    expect(fontWeight.semibold).toBe('600')
    expect(fontWeight.bold).toBe('600')
    expect(fontWeight.extrabold).toBe('600')
  })

  it('fontSize collapses to the four design-system sizes', () => {
    expect(fontSize.xs).toBe('12px')
    expect(fontSize.sm).toBe(ds.fontSize.body)
    expect(fontSize.base).toBe(ds.fontSize.body)
    expect(fontSize.lg).toBe('18px')
    expect(fontSize.xl).toBe('18px')
    expect(fontSize['2xl']).toBe('24px')
    expect(fontSize['3xl']).toBe('24px')
    expect(fontSize['4xl']).toBe('24px')
  })

  it('fontFamily: sans is IBM Plex Sans, mono is the numbers face, code is JetBrains Mono', () => {
    expect(fontFamily.sans).toBe(ds.fontFamily.ui)
    expect(fontFamily.mono).toBe(ds.fontFamily.num)
    expect(fontFamily.code).toBe(ds.fontFamily.code)
    expect(fontFamily.mono).not.toContain('JetBrains Mono')
  })
})

describe('no consumer loses a key', () => {
  const keys = (o: object) => Object.keys(o).sort()
  const sorted = (a: string[]) => [...a].sort()

  it('colors keys', () => {
    expect(keys(colors)).toEqual(
      sorted([
        'primary', 'primaryHover', 'accent', 'accentHover', 'accentSurface',
        'cta', 'ctaHover',
        'background', 'surface', 'surfaceHover', 'white',
        'text', 'textMuted', 'textSubtle',
        'sidebar', 'sidebarHover', 'sidebarActive', 'sidebarActiveText', 'sidebarText', 'sidebarLabel', 'sidebarBorder',
        'border', 'borderFocus',
        'risk', 'severity', 'status', 'surfaces', 'outcome',
      ]),
    )
    expect(keys(colors.risk)).toEqual(sorted(['high', 'medium', 'low']))
    expect(keys(colors.severity)).toEqual(sorted(['critical', 'warning', 'info']))
    expect(keys(colors.status)).toEqual(sorted(['success', 'error', 'pending']))
    expect(keys(colors.surfaces)).toEqual(
      sorted([
        'successBg', 'successText', 'warningBg', 'warningText', 'dangerBg', 'dangerText',
        'infoBg', 'infoText', 'amberBg', 'amberText', 'neutralBg', 'neutralText',
      ]),
    )
    expect(keys(colors.outcome)).toEqual(sorted(['win', 'settled', 'loss']))
    expect(keys(colors.outcome.win)).toEqual(sorted(['bg', 'text']))
  })

  it('fontFamily keys (legacy two plus the new code key)', () => {
    expect(keys(fontFamily)).toEqual(sorted(['sans', 'mono', 'code']))
  })

  it('spacing, borderRadius, fontSize, fontWeight, lineHeight, letterSpacing, shadow, transition, zIndex keys', () => {
    expect(keys(spacing)).toEqual(sorted(['xs', 'sm', 'md', 'lg', 'xl', '2xl']))
    expect(keys(borderRadius)).toEqual(sorted(['sm', 'md', 'lg', 'xl', 'full']))
    expect(keys(fontSize)).toEqual(sorted(['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl']))
    expect(keys(fontWeight)).toEqual(sorted(['normal', 'medium', 'semibold', 'bold', 'extrabold']))
    expect(keys(lineHeight)).toEqual(sorted(['tight', 'snug', 'base', 'relaxed']))
    expect(keys(letterSpacing)).toEqual(sorted(['tight', 'normal', 'wide', 'wider', 'widest']))
    expect(keys(shadow)).toEqual(sorted(['sm', 'md', 'lg', 'xl']))
    expect(keys(transition)).toEqual(sorted(['fast', 'normal', 'slow']))
    expect(keys(zIndex)).toEqual(sorted(['dropdown', 'sticky', 'overlay', 'modal', 'toast']))
  })
})

describe('documentColors keeps the pre-B-2 values for generated documents (D-22)', () => {
  it('holds exactly the eight frozen values', () => {
    expect(documentColors.status.error).toBe('#DC2626')
    expect(documentColors.status.pending).toBe('#D97706')
    expect(documentColors.status.success).toBe('#16A34A')
    expect(documentColors.text).toBe('#1E293B')
    expect(documentColors.textMuted).toBe('#64748B')
    expect(documentColors.textSubtle).toBe('#94A3B8')
    expect(documentColors.primary).toBe('#1A2440')
    expect(documentColors.border).toBe('#E2E8F0')
    expect(leaves(documentColors).length).toBe(8)
  })
})

describe('legacy colour contrast (WCAG)', () => {
  const textPairs: Array<[string, string, string]> = [
    ['text on background', colors.text, colors.background],
    ['text on surface', colors.text, colors.surface],
    ['textMuted on background', colors.textMuted, colors.background],
    ['textMuted on surface', colors.textMuted, colors.surface],
    ['successText on successBg', colors.surfaces.successText, colors.surfaces.successBg],
    ['warningText on warningBg', colors.surfaces.warningText, colors.surfaces.warningBg],
    ['dangerText on dangerBg', colors.surfaces.dangerText, colors.surfaces.dangerBg],
    ['infoText on infoBg', colors.surfaces.infoText, colors.surfaces.infoBg],
  ]

  it.each(textPairs)('%s reaches 4.5:1', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  const markPairs: Array<[string, string]> = [
    ['risk.high on white', colors.risk.high],
    ['risk.medium on white', colors.risk.medium],
    ['risk.low on white', colors.risk.low],
  ]

  it.each(markPairs)('%s reaches 3:1', (_name, fg) => {
    expect(ratio(fg, '#FFFFFF')).toBeGreaterThanOrEqual(3)
  })
})
