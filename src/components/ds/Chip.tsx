import type { CSSProperties, ReactNode } from 'react'
import { ds } from '@theme/ds'
import { NO_VALUE } from '@/lib/glyphs'
import { countryName, toCountryCode } from './country'

// Grey data chips (UI-SPEC): document types and countries. Never a status
// colour, never a flag (DS-04, D-12). Status belongs to Badge.

const CHIP_STYLE: CSSProperties = {
  border: `1px solid ${ds.colors.dividerStrong}`,
  borderRadius: ds.radius.base,
  padding: '0 4px',
  fontSize: ds.fontSize.caption,
  fontWeight: ds.fontWeight.regular,
  color: ds.colors.textMuted,
}

export function DataChip({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span className="ds-chip" title={title} style={CHIP_STYLE}>
      {children}
    </span>
  )
}

export function CountryChip({ code, name }: { code: string | null | undefined; name?: string }) {
  const printed = toCountryCode(code)
  if (printed === null) return <span>{NO_VALUE}</span>
  const label = name ?? countryName(printed) ?? printed
  return (
    <span className="ds-chip" title={label} aria-label={label} style={CHIP_STYLE}>
      {printed}
    </span>
  )
}
