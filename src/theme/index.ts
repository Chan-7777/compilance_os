// ============================================================================
// Design Tokens — ComplianceOS (Release B-2: derived from src/theme/ds.ts)
// Every legacy key keeps its name so the 77 files that import from '@theme/index'
// pick up the design-system look with no edit (D-17). Values are expressions over
// `ds`; the only hex literals left in this file are in documentColors below.
// colors.primary is the neutral dark text colour (also the selected-border colour,
// D-23), not teal. Actions and links use colors.accent / colors.cta, which resolve
// to the teal accent pair (D-08, no orange).
// ============================================================================
import { ds } from './ds'

const c = ds.colors

export const fontFamily = {
  sans: ds.fontFamily.ui,
  // Numbers face (Space Grotesk). Not a monospace face any more (D-10b).
  mono: ds.fontFamily.num,
  // JetBrains Mono, for code blocks only (D-10b).
  code: ds.fontFamily.code,
} as const

export const colors = {
  // Brand
  primary: c.text,
  primaryHover: c.text,
  accent: c.accent,
  accentHover: c.accentHover,
  accentSurface: c.status.info.bg,   // grey, info is not teal (D-07)

  // CTA retired: resolves to the teal accent pair (D-08)
  cta: c.accent,
  ctaHover: c.accentHover,

  // App surfaces
  background: c.page,
  surface: c.surface,
  surfaceHover: c.surfaceMuted,
  white: c.surface,

  // Text
  text: c.text,
  textMuted: c.textMuted,
  // Disabled controls and non-text marks only; it fails 4.5:1 as text.
  textSubtle: c.disabled,

  // Sidebar (light neutral set)
  sidebar: ds.nav.surface,
  sidebarHover: ds.nav.hoverBg,
  sidebarActive: ds.nav.activeHoverBg,
  sidebarActiveText: c.accent,
  sidebarText: c.text,
  sidebarLabel: c.textMuted,
  sidebarBorder: ds.nav.border,

  // Borders
  border: c.divider,
  borderFocus: c.accent,

  // Risk
  risk: {
    high: c.status.breach.mark,
    medium: c.status.needs.mark,
    low: c.status.done.text,
  },

  // Alert severity
  severity: {
    critical: c.status.breach.mark,
    warning: c.status.needs.mark,
    info: c.status.info.muted,   // grey (D-07)
  },

  // Status (solid)
  status: {
    success: c.status.done.text,
    error: c.status.breach.mark,
    pending: c.status.needs.mark,
  },

  // Soft surfaces — bg + paired text
  surfaces: {
    successBg: c.status.done.bg,
    successText: c.status.done.text,
    warningBg: c.status.needs.bg,
    warningText: c.status.needs.text,
    dangerBg: c.status.breach.bg,
    dangerText: c.status.breach.text,
    infoBg: c.status.info.bg,
    infoText: c.status.info.text,
    amberBg: c.status.needs.bg,
    amberText: c.status.needs.text,
    neutralBg: c.surfaceMuted,
    neutralText: c.textMuted,
  },

  // Outcome pills
  outcome: {
    win: { bg: c.status.done.bg, text: c.status.done.text },
    settled: { bg: c.status.needs.bg, text: c.status.needs.text },
    loss: { bg: c.status.breach.bg, text: c.status.breach.text },
  },
} as const

/**
 * Colours of the generated documents (deal pack, LC template) as they were before
 * Release B-2. Generated documents only (D-22), never for screens: those documents
 * are printed and sent to banks and customs, so they keep their colours byte for byte.
 */
export const documentColors = {
  status: {
    success: '#16A34A',
    error: '#DC2626',
    pending: '#D97706',
  },
  text: '#1E293B',
  textMuted: '#64748B',
  textSubtle: '#94A3B8',
  primary: '#1A2440',
  border: '#E2E8F0',
} as const

export const spacing = {
  xs: '0.25rem',
  sm: '0.5rem',
  md: '1rem',
  lg: '1.5rem',
  xl: '2rem',
  '2xl': '3rem',
} as const

export const borderRadius = {
  sm: ds.radius.base,
  md: ds.radius.base,
  lg: ds.radius.overlay,
  xl: ds.radius.overlay,
  full: '9999px',
} as const

export const fontSize = {
  xs: ds.fontSize.caption,
  sm: ds.fontSize.body,
  base: ds.fontSize.body,
  lg: ds.fontSize.heading,
  xl: ds.fontSize.heading,
  '2xl': ds.fontSize.display,
  '3xl': ds.fontSize.display,
  '4xl': ds.fontSize.display,
} as const

export const fontWeight = {
  normal: '400',
  medium: '600',
  semibold: '600',
  bold: '600',
  extrabold: '600',
} as const

export const lineHeight = {
  tight: '1.2',
  snug: '1.375',
  base: '1.5',
  relaxed: '1.7',
} as const

export const letterSpacing = {
  tight: '-0.02em',
  normal: '0',
  wide: '0.02em',
  wider: '0.05em',
  widest: '0.1em',
} as const

export const shadow = {
  sm: ds.shadow.none,
  md: ds.shadow.none,
  lg: ds.shadow.overlay,
  xl: ds.shadow.overlay,
} as const

export const transition = {
  fast: '150ms ease-in-out',
  normal: '200ms ease-in-out',
  slow: '300ms ease-in-out',
} as const

export const zIndex = {
  dropdown: 100,
  sticky: 200,
  overlay: 500,
  modal: 600,
  toast: 900,
} as const

export const theme = {
  colors, fontFamily, spacing, borderRadius, fontSize, fontWeight,
  lineHeight, letterSpacing, shadow, transition, zIndex,
} as const

export type Theme = typeof theme
export type Colors = typeof colors
export type RiskLevel = 'high' | 'medium' | 'low'
export type Severity = 'critical' | 'warning' | 'info'
