// ============================================================================
// Design-system tokens (Release B-1). A new namespace beside src/theme/index.ts,
// which is NOT edited in B-1 (D-16): live screens keep their look until the
// Release B-2 token flip. Every colour leaf is a 6-digit #RRGGBB string, so
// string-appending two hex digits for a tint ('#0F766E1A') stays valid CSS.
// This is the only file under src/ that may hold a hex literal for ds work;
// ds.css reads the values through CSS custom properties set from dsCssVars.
// ============================================================================
import type { CSSProperties } from 'react'

export const ds = {
  colors: {
    page: '#FAFAF8',
    surface: '#FFFFFF',
    surfaceMuted: '#F1F5F9',
    text: '#1E293B',
    textMuted: '#475569',
    placeholder: '#64748B',
    // Disabled controls and non-text marks only; it fails 4.5:1 as text.
    disabled: '#94A3B8',
    divider: '#E2E8F0',
    dividerStrong: '#CBD5E1',
    inputBorder: '#7B8798',
    skeleton: '#E2E8F0',
    accent: '#0F766E',
    accentHover: '#115E59',
    accentPressed: '#134E4A',
    onAccent: '#FFFFFF',
  },
  nav: {
    hoverBg: '#E2E8F0',
    // The active item keeps this background on hover: accent on #E2E8F0 is
    // 4.44:1, below AA for 14px text.
    activeHoverBg: '#F1F5F9',
  },
  fontFamily: {
    ui: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif",
    num: "'Space Grotesk', 'IBM Plex Sans', system-ui, sans-serif",
    code: "'JetBrains Mono', 'Consolas', monospace",
  },
  fontSize: {
    caption: '12px',
    body: 'var(--ds-fs-body, 14px)',
    heading: '18px',
    display: '24px',
  },
  fontWeight: {
    regular: 400,
    strong: 600,
  },
  lineHeight: {
    body: 1.5,
    tight: 1.2,
  },
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '16px',
    lg: '24px',
    xl: '32px',
    '2xl': '48px',
    '3xl': '64px',
  },
  radius: {
    base: '4px',
    overlay: '6px',
    round: '50%',
  },
} as const

/**
 * Custom properties the preview root sets inline, so ds.css can use
 * var(--ds-accent) and friends without a hex literal.
 */
export const dsCssVars: CSSProperties = {
  '--ds-page': ds.colors.page,
  '--ds-surface': ds.colors.surface,
  '--ds-surface-muted': ds.colors.surfaceMuted,
  '--ds-text': ds.colors.text,
  '--ds-text-muted': ds.colors.textMuted,
  '--ds-placeholder': ds.colors.placeholder,
  '--ds-divider': ds.colors.divider,
  '--ds-divider-strong': ds.colors.dividerStrong,
  '--ds-input-border': ds.colors.inputBorder,
  '--ds-skeleton': ds.colors.skeleton,
  '--ds-accent': ds.colors.accent,
  '--ds-accent-hover': ds.colors.accentHover,
  '--ds-accent-pressed': ds.colors.accentPressed,
  '--ds-on-accent': ds.colors.onAccent,
  '--ds-nav-hover': ds.nav.hoverBg,
  '--ds-nav-active-hover': ds.nav.activeHoverBg,
  '--ds-font-ui': ds.fontFamily.ui,
  '--ds-font-num': ds.fontFamily.num,
} as Record<string, string> as CSSProperties
