import type { LucideIcon } from 'lucide-react'
import {
  BookUser,
  Coins,
  FileSearch,
  FileSignature,
  FileText,
  Globe,
  Handshake,
  Landmark,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Bell,
  Receipt,
  ScrollText,
  Settings,
  ShieldAlert,
  Ship,
  Tag,
  Users,
} from 'lucide-react'
import type { ViewType } from '@/types'

/** Every view id (Settings included) plus Sign out, which is not a view. */
export type NavIconKey = ViewType | 'logout'

/**
 * One distinct line icon per sidebar item, Settings and Sign out (DS-04).
 * Keyed by view id, so list order cannot change an item's icon; Record<NavIconKey, ...>
 * makes a new ViewType without an icon a compile error.
 */
export const NAV_ICONS: Readonly<Record<NavIconKey, LucideIcon>> = Object.freeze({
  dashboard: LayoutDashboard,
  checklist: ListChecks,
  alerts: Bell,
  risk: ShieldAlert,
  fta: Handshake,
  rodtep: Coins,
  shipments: Ship,
  invoices: FileText,
  masters: BookUser,
  'doc-review': FileSearch,
  'contract-review': FileSignature,
  'eu-compliance': Globe,
  'ca-dashboard': Users,
  'label-validator': Tag,
  'igst-tracker': Receipt,
  'brc-firc': Landmark,
  'license-tracker': ScrollText,
  upgrade: Layers,
  settings: Settings,
  logout: LogOut,
})
