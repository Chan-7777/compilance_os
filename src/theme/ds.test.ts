import { describe, it, expect } from 'vitest'
import { ds, dsCssVars } from './ds'

// Contrast is computed with the WCAG 2.x relative-luminance formula, no library.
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

const c = ds.colors

describe('ds colour contrast (EP-01, DS-01)', () => {
  // Text on background: 4.5:1 or more.
  const textPairs: Array<[string, string, string]> = [
    ['text on page', c.text, c.page],
    ['text on surface', c.text, c.surface],
    ['textMuted on page', c.textMuted, c.page],
    ['textMuted on surface', c.textMuted, c.surface],
    ['textMuted on surfaceMuted', c.textMuted, c.surfaceMuted],
    ['placeholder on surface', c.placeholder, c.surface],
    ['onAccent on accent', c.onAccent, c.accent],
    ['onAccent on accentHover', c.onAccent, c.accentHover],
    ['onAccent on accentPressed', c.onAccent, c.accentPressed],
    ['accent on page', c.accent, c.page],
    ['accent on surface', c.accent, c.surface],
    ['accent on surfaceMuted', c.accent, c.surfaceMuted],
    ['accentHover on nav.hoverBg', c.accentHover, ds.nav.hoverBg],
    ['accent on nav.activeHoverBg', c.accent, ds.nav.activeHoverBg],
    ['onAccent on destructive', c.onAccent, c.destructive],
    ['destructive on surface', c.destructive, c.surface],
    ['status.done.text on bg', c.status.done.text, c.status.done.bg],
    ['status.done.text on banner', c.status.done.text, c.status.done.banner],
    ['status.needs.text on bg', c.status.needs.text, c.status.needs.bg],
    ['status.needs.text on banner', c.status.needs.text, c.status.needs.banner],
    ['status.breach.text on bg', c.status.breach.text, c.status.breach.bg],
    ['status.breach.text on banner', c.status.breach.text, c.status.breach.banner],
    ['status.info.text on bg', c.status.info.text, c.status.info.bg],
    ['status.info.muted on bg', c.status.info.muted, c.status.info.bg],
  ]

  it.each(textPairs)('%s reaches 4.5:1', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  // Meaningful marks and borders: 3:1 or more.
  const markPairs: Array<[string, string, string]> = [
    ['meter.normal on track', c.meter.normal, c.meter.track],
    ['meter.warn on track', c.meter.warn, c.meter.track],
    ['meter.limit on track', c.meter.limit, c.meter.track],
    ['inputBorder on surface', c.inputBorder, c.surface],
    ['inputBorder on page', c.inputBorder, c.page],
    ['status.needs.mark on bg', c.status.needs.mark, c.status.needs.bg],
    ['status.breach.mark on bg', c.status.breach.mark, c.status.breach.bg],
    ['accent on surface (focus ring)', c.accent, c.surface],
    ['accent on page (focus ring)', c.accent, c.page],
  ]

  it.each(markPairs)('%s reaches 3:1', (_name, fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3)
  })

  it('reproduces the figures recorded in the research', () => {
    expect(ratio(c.onAccent, c.accent)).toBeCloseTo(5.47, 1)
    expect(ratio(c.accent, c.page)).toBeCloseTo(5.24, 1)
    expect(ratio(c.accent, c.surfaceMuted)).toBeCloseTo(5.0, 1)
    expect(ratio(c.accentHover, ds.nav.hoverBg)).toBeCloseTo(6.15, 1)
    expect(ratio(c.onAccent, c.destructive)).toBeCloseTo(6.47, 1)
    expect(ratio(c.status.info.text, c.status.info.bg)).toBeCloseTo(9.45, 1)
  })

  it('accent on the nav hover background is below 4.5, so the active item keeps surfaceMuted on hover', () => {
    expect(ratio(c.accent, ds.nav.hoverBg)).toBeLessThan(4.5)
    expect(ds.nav.activeHoverBg).toBe(c.surfaceMuted)
  })
})

function leaves(node: unknown, path: string[] = []): Array<[string, string]> {
  if (typeof node === 'string') return [[path.join('.'), node]]
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => leaves(v, [...path, k]))
  }
  return []
}

describe('ds colour values stay 6-digit hex so tints can be appended', () => {
  const all = [...leaves(ds.colors, ['colors']), ...leaves(ds.nav, ['nav'])]

  it('has colour leaves to check', () => {
    expect(all.length).toBeGreaterThan(30)
  })

  it.each(all)('%s is #RRGGBB', (_path, value) => {
    expect(value).toMatch(/^#[0-9A-F]{6}$/i)
  })

  it.each(all)('%s plus two hex digits is a valid 8-digit colour', (_path, value) => {
    expect(`${value}1A`).toMatch(/^#[0-9A-F]{8}$/i)
  })
})

describe('ds shape and type tokens', () => {
  it('radius is 4px, 6px and 50% only', () => {
    expect(Object.values(ds.radius).sort()).toEqual(['4px', '50%', '6px'])
  })

  it('has one overlay shadow and no other', () => {
    expect(ds.shadow.overlay).toBe('0 2px 8px rgb(0 0 0 / 0.10)')
    expect(ds.shadow.none).toBe('none')
    expect(Object.keys(ds.shadow).sort()).toEqual(['none', 'overlay'])
  })

  it('has exactly four font sizes', () => {
    expect(Object.keys(ds.fontSize).sort()).toEqual(['body', 'caption', 'display', 'heading'])
  })

  it('has two font weights', () => {
    expect(Object.values(ds.fontWeight)).toEqual([400, 600])
  })

  it('spacing follows the 4px scale', () => {
    expect(ds.spacing).toEqual({
      xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '32px', '2xl': '48px', '3xl': '64px',
    })
  })

  it('layout carries the content width, breakpoints and control heights', () => {
    expect(ds.layout.contentMax).toBe('1200px')
    expect(ds.layout.phoneMax).toBe(640)
    expect(ds.layout.tabletMax).toBe(1023)
    expect(ds.layout.control).toEqual({ sm: '32px', md: '36px', lg: '44px' })
    expect(ds.layout.tap).toBe('44px')
    expect(ds.layout.rowMin).toBe('40px')
    expect(ds.layout.chip).toBe('20px')
    expect(ds.layout.icon).toEqual({ inline: 16, nav: 20 })
  })

  it('nav carries surface, border and the two hover backgrounds', () => {
    expect(ds.nav).toEqual({
      surface: '#F1F5F9', border: '#E2E8F0', hoverBg: '#E2E8F0', activeHoverBg: '#F1F5F9',
    })
  })
})

describe('ds fonts (D-10a, D-10b)', () => {
  it('body and headings use IBM Plex Sans, not Inter', () => {
    expect(ds.fontFamily.ui.startsWith("'IBM Plex Sans'")).toBe(true)
    expect(ds.fontFamily.ui).not.toMatch(/\bInter\b/)
  })

  it('numbers use Space Grotesk', () => {
    expect(ds.fontFamily.num.startsWith("'Space Grotesk'")).toBe(true)
  })

  it('JetBrains Mono is only the code font', () => {
    expect(ds.fontFamily.code).toContain('JetBrains Mono')
    expect(ds.fontFamily.ui).not.toContain('JetBrains Mono')
    expect(ds.fontFamily.num).not.toContain('JetBrains Mono')
  })
})

describe('dsCssVars', () => {
  const vars = dsCssVars as Record<string, string>

  it('maps the colours the CSS needs to custom properties', () => {
    expect(vars['--ds-accent']).toBe(c.accent)
    expect(vars['--ds-selected']).toBe(c.selected)
    expect(vars['--ds-destructive']).toBe(c.destructive)
    expect(vars['--ds-nav-surface']).toBe(ds.nav.surface)
    expect(vars['--ds-nav-border']).toBe(ds.nav.border)
    expect(vars['--ds-nav-hover']).toBe(ds.nav.hoverBg)
    expect(vars['--ds-nav-active-hover']).toBe(ds.nav.activeHoverBg)
    expect(vars['--ds-shadow-overlay']).toBe(ds.shadow.overlay)
  })

  it('maps the two font families', () => {
    expect(vars['--ds-font-ui']).toBe(ds.fontFamily.ui)
    expect(vars['--ds-font-num']).toBe(ds.fontFamily.num)
  })
})
