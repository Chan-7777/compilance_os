import { Apple, FileText, Globe, Leaf, MapPin, Package, Shield, Star, Tag, type LucideIcon } from 'lucide-react'
import type { Tone } from '@/components/ds/status-tone'

/** The category count badge: success only when every counted rule passed and there is at least one. */
export function categoryTone(passed: number, total: number): Tone {
  if (total > 0 && passed === total) return 'success'
  if (passed > 0) return 'warning'
  return 'neutral'
}

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Language: Globe,
  Nutrition: Apple,
  Safety: Shield,
  Origin: MapPin,
  'Product-Specific': Package,
  Religious: Star,
  Environmental: Leaf,
  Identification: Tag,
}

/** The icon for a category; an unknown category gets the plain document icon. */
export function categoryIcon(category: string): LucideIcon {
  return Object.hasOwn(CATEGORY_ICONS, category) ? CATEGORY_ICONS[category] : FileText
}

export type OverallStatus = 'compliant' | 'partially_compliant' | 'non_compliant'

/** The words and tone for the overall status badge. */
export function overallStatusView(status: string): { label: string; tone: Tone } {
  if (status === 'compliant') return { label: 'Compliant', tone: 'success' }
  if (status === 'partially_compliant') return { label: 'Partially compliant', tone: 'warning' }
  return { label: 'Non-compliant', tone: 'danger' }
}
