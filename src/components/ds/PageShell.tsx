import type { ReactNode } from 'react'

// One content width and one page padding (DS-05). All sizing lives in the
// .ds-page rule in ds.css (max-width 1200px, flush left, padding 32/24/16px),
// so this component sets no inline width or padding.
export function PageShell({ children }: { children: ReactNode }) {
  return <div className="ds-page">{children}</div>
}
