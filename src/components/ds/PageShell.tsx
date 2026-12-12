import type { ReactNode } from 'react'
import { useEmbedded, useNoPageFrame } from './embedded'

// One content width and one page padding (DS-05). All sizing lives in the
// .ds-page rule in ds.css (max-width 1200px, flush left, padding 32/24/16px),
// so this component sets no inline width or padding. Inside an embedded scope
// (a tool panel of the shipment page) it is a plain container: the panel owns
// the width and the padding.
export function PageShell({ children }: { children: ReactNode }) {
  const embedded = useEmbedded()
  const noFrame = useNoPageFrame()
  return <div className={embedded || noFrame ? undefined : 'ds-page'}>{children}</div>
}
