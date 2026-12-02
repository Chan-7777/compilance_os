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

/** Several loadables as one: loading if any is loading, else failed if any failed, else ready with all data. */
export function allLoaded<T extends readonly unknown[]>(
  ...parts: { [K in keyof T]: Loadable<T[K]> }
): Loadable<T> {
  const list = parts as readonly Loadable<unknown>[]
  if (list.some((p) => p.state === 'loading')) return { state: 'loading' }
  if (list.some((p) => p.state === 'failed')) return { state: 'failed' }
  return { state: 'ready', data: list.map((p) => (p as { data: unknown }).data) as unknown as T }
}
