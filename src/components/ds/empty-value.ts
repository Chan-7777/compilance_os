import type { ReactNode } from 'react'
import { NO_VALUE } from '@/lib/glyphs'

/**
 * A missing value prints an em dash (UI-SPEC E1 partial). null, undefined, false
 * and '' are missing; 0 is a real value and stays. A value is never filled in
 * from another column.
 */
export function orNoValue(node: ReactNode): ReactNode {
  if (node === null || node === undefined || node === false || node === '') return NO_VALUE
  return node
}
