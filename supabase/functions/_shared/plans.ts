// RED skeleton: exports exist so the tests load and fail on their assertions.
export type CheckoutPlanId = 'growth' | 'enterprise'

export interface CheckoutPlan {
  id: CheckoutPlanId
  name: string
  priceInr: number
  amountPaise: number
  period: string
  description: string
  features: string[]
  highlight: boolean
}

export const CHECKOUT_PLANS: CheckoutPlan[] = []

export function checkoutPlanById(_id: unknown): CheckoutPlan | null {
  return null
}

export function formatInr(_amountInr: number): string {
  return ''
}
