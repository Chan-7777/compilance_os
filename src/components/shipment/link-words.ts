// The words and owning screen for each linkable kind (plan 04-05).

import type { ViewType } from '@/types'
import type { LinkKind } from './records'

export const KIND_WORD: Record<LinkKind, { one: string; many: string; screen: string; view: ViewType }> = {
  invoices: { one: 'invoice', many: 'invoices', screen: 'Invoices', view: 'invoices' },
  igst: { one: 'IGST claim', many: 'IGST claims', screen: 'IGST Refunds', view: 'igst-tracker' },
  brc: { one: 'BRC record', many: 'BRC records', screen: 'BRC / FIRC', view: 'brc-firc' },
}
