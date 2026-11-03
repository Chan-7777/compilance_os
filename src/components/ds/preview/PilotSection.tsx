import { ds } from '@theme/ds'
import { PreviewSection, Caption } from './parts'

// Section 12 (D-14): the BRC / FIRC pilot at phone width in its own viewport, so
// the phone layout and media queries are genuine, plus a link to the same page
// at full width. The iframe is same-origin and loads ?demo=brc, which holds
// Meridian rows only. vercel.json sets no X-Frame-Options, so it can load.

export function PilotSection() {
  return (
    <PreviewSection id="pilot" title="BRC / FIRC pilot">
      <p style={{ margin: `${ds.spacing.md} 0` }}>
        <a
          href="?demo=brc"
          style={{ color: ds.colors.accent, textDecoration: 'underline', fontWeight: ds.fontWeight.strong }}
        >
          Open BRC / FIRC full page
        </a>
      </p>
      <iframe
        src="?demo=brc"
        width={390}
        height={844}
        title="BRC / FIRC at 390px wide"
        style={{ border: `1px solid ${ds.colors.divider}`, background: ds.colors.surface, maxWidth: '100%' }}
      />
      <Caption>The frame is 390px wide, so it shows the phone layout. The link opens the same page at full width.</Caption>
    </PreviewSection>
  )
}
