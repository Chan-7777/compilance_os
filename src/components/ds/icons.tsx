import type { LucideIcon } from 'lucide-react'

interface DsIconProps {
  icon: LucideIcon
  /** 16 inline with text, 20 in the navigation. */
  size?: 16 | 20
  /** Set only when the icon stands alone and carries meaning; otherwise it is decoration. */
  label?: string
}

/**
 * The one way a ds component draws an icon (D-11): a lucide line icon at stroke 1.5
 * that takes the surrounding text colour. Decorative (aria-hidden) unless a label is given.
 */
export function DsIcon({ icon: Icon, size = 16, label }: DsIconProps) {
  if (label) {
    return <Icon size={size} strokeWidth={1.5} color="currentColor" role="img" aria-label={label} />
  }
  return <Icon size={size} strokeWidth={1.5} color="currentColor" aria-hidden="true" />
}
