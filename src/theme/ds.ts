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
    destructive: '#B91C1C',
    // Hover colour of a destructive button; the ds.css overlay paints it (02.4-02).
    destructiveHover: '#991B1B',
    // Selected option card border (D-23).
    selected: '#1E293B',
    // Overlay scrim; callers append an alpha pair, e.g. `${scrim}66`.
    scrim: '#0F172A',
    // One meaning per colour (DS-01). `text` is for words, `mark` for icons and
    // borders that carry meaning, `bg` for badges, `banner` for banner fills.
    status: {
      done: { text: '#166534', bg: '#DCFCE7', banner: '#F0FDF4', border: '#BBF7D0' },
      needs: { text: '#92400E', mark: '#B45309', bg: '#FEF3C7', banner: '#FFFBEB', border: '#FDE68A' },
      breach: { text: '#991B1B', mark: '#B91C1C', bg: '#FEE2E2', banner: '#FEF2F2', border: '#FECACA' },
      info: { text: '#334155', muted: '#475569', bg: '#F1F5F9', border: '#E2E8F0' },
    },
    meter: {
      track: '#E2E8F0',
      normal: '#64748B',
      warn: '#B45309',
      limit: '#B91C1C',
    },
  },
  nav: {
    surface: '#F1F5F9',
    border: '#E2E8F0',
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
  // Borders over shadows. The one overlay level is for modal, account menu,
  // tooltip and toast only; cards and tables get none.
  shadow: {
    none: 'none',
    overlay: '0 2px 8px rgb(0 0 0 / 0.10)',
  },
  layout: {
    contentMax: '1200px',
    phoneMax: 640,
    tabletMax: 1023,
    control: { sm: '32px', md: '36px', lg: '44px' },
    tap: '44px',
    rowMin: '40px',
    chip: '20px',
    icon: { inline: 16, nav: 20 },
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
  '--ds-selected': ds.colors.selected,
  '--ds-destructive': ds.colors.destructive,
  '--ds-destructive-hover': ds.colors.destructiveHover,
  '--ds-nav-surface': ds.nav.surface,
  '--ds-nav-border': ds.nav.border,
  '--ds-nav-hover': ds.nav.hoverBg,
  '--ds-nav-active-hover': ds.nav.activeHoverBg,
  '--ds-font-ui': ds.fontFamily.ui,
  '--ds-font-num': ds.fontFamily.num,
  '--ds-shadow-overlay': ds.shadow.overlay,
} as Record<string, string> as CSSProperties

/** The token object's type, for components that accept a token subset. */
export type DsTokens = typeof ds
