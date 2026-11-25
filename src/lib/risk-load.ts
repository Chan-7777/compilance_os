export type RiskLoadStatus = 'loading' | 'ready' | 'failed'

/**
 * The status the Risk screen should show. App's fetch effect returns early, without
 * settling its status, when no market or no product is set (Pitfall 1), so that status
 * would read 'loading' forever and the empty state could never be reached.
 */
export function riskStatusFor(selectedCount: number, status: RiskLoadStatus, hasProduct = true): RiskLoadStatus {
  if (selectedCount === 0 || !hasProduct) return 'ready'
  return status
}
