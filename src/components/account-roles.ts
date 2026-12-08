// The role choices and CA number wording, shared by onboarding and the role prompt.

import type { AccountRole } from '@/hooks/useAccountRole'

export const ACCOUNT_ROLES: readonly { id: AccountRole; label: string; description: string }[] = [
  { id: 'exporter', label: 'Exporter', description: 'I sell goods to buyers in other countries' },
  { id: 'ca', label: 'CA or CHA', description: 'I advise exporters or handle their customs work' },
  { id: 'both', label: 'Both', description: 'I export and I advise exporters' },
]

export const MEMBERSHIP_LABEL = 'ICAI membership or CHA licence number (optional)'
export const MEMBERSHIP_NOTE = 'We do not verify this number. Your clients see it marked as not verified.'
