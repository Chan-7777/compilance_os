import './ds.css'
import { ds, dsCssVars } from '@theme/ds'
import { Money } from './Num'
import { MERIDIAN } from './demo-data'

// React 19 hoists <meta> into document.head and removes it on unmount. The font
// link has no `precedence` on purpose: with it React suspends the tree until the
// stylesheet's load event, which jsdom never fires, so tests would hang.
export function PreviewHead() {
  return (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;600&family=Space+Grotesk:wght@400;600&display=swap"
      />
    </>
  )
}

export function Preview() {
  return (
    <>
      <PreviewHead />
      <div
        className="ds-root"
        style={{ ...dsCssVars, background: ds.colors.page, minHeight: '100vh', padding: ds.spacing.xl }}
      >
        <h1 style={{ fontSize: ds.fontSize.display, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight }}>
          Design system preview
        </h1>
        <section aria-labelledby="ds-numbers-heading" style={{ marginTop: ds.spacing.lg }}>
          <h2
            id="ds-numbers-heading"
            style={{ fontSize: ds.fontSize.heading, fontWeight: ds.fontWeight.strong, lineHeight: ds.lineHeight.tight }}
          >
            Numbers, money and dates
          </h2>
          <ul style={{ marginTop: ds.spacing.md, display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
            {MERIDIAN.money.map(m => (
              <li key={`${m.amount}-${m.currency}`}>
                <Money amount={m.amount} currency={m.currency} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
