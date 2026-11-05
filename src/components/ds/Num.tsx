import type { ReactNode } from 'react'
import { ds } from '@theme/ds'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
import { formatDate } from '@/lib/date'
import { NO_VALUE } from '@/lib/glyphs'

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
  amount: number | null | undefined
  currency: string | null | undefined
  /** Lakh/crore short form on one line, for stat figures (DS-02). */
  compact?: boolean
}

/** One amount in the currency it was recorded in; never converted or summed. */
export function Money({ amount, currency, compact = false }: MoneyProps) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return <Num>{NO_VALUE}</Num>
  return <Num>{compact ? formatMoneyCompact(amount, currency) : formatMoney(amount, currency)}</Num>
}

/** A date in the one display format (15 Jul 2026), as a figure that never wraps (DS-03). */
export function DateText({ value }: { value: string | null | undefined }) {
  return <Num>{formatDate(value)}</Num>
}
