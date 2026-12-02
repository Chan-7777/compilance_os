// Tri-state load result: a source is loading, failed, or ready with data.
// No React, no database import.
export type Loadable<T> =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'ready'; data: T }

export const LOADING: Loadable<never> = { state: 'loading' }
export const FAILED: Loadable<never> = { state: 'failed' }

export function isReady<T>(l: Loadable<T>): l is { state: 'ready'; data: T } {
  return l.state === 'ready'
}

export function ready<T>(data: T): Loadable<T> {
  return { state: 'ready', data }
}
