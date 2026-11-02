import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { formatMoney } from '@/lib/money'

interface NumProps {
  children: ReactNode
  /** Full text for a truncated id; shown on hover. */
  title?: string
  align?: 'left' | 'right'
}

/** A number in Space Grotesk with tabular figures that never wraps (DS-02). */
export function Num({ children, title, align }: NumProps) {
  return (
    <span
      className="ds-num"
      title={title}
      style={{ fontFamily: ds.fontFamily.num, textAlign: align }}
    >
      {children}
    </span>
  )
}

interface MoneyProps {
  amount: number
  currency: string | null | undefined
}

/** One amount in the currency it was recorded in; never converted or summed. */
export function Money({ amount, currency }: MoneyProps) {
  return <Num>{formatMoney(amount, currency)}</Num>
}
