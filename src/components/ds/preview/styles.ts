import type { CSSProperties } from 'react'
import { ds } from '@theme/ds'

// Layout styles shared by the preview sections.

export const ROW: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: ds.spacing.sm,
}

export const BARE_LIST: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: 'none',
}
