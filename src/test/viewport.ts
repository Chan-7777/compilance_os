// Test helper for the phone branch (not a test file). jsdom has no layout, so a
// test sets the width the components read: window.innerWidth for the first
// render and matchMedia for the change events. resetViewport() puts back the
// original width and the matchMedia mock from src/test/setup.ts.

type MatchMedia = typeof window.matchMedia

let original: { innerWidth: number; matchMedia: MatchMedia } | null = null

function evaluate(query: string, width: number): boolean {
  // Every (max-width: Npx) and (min-width: Npx) condition must hold.
  const conditions = query.match(/\((?:max|min)-width:\s*\d+(?:\.\d+)?px\)/g)
  if (!conditions) return false
  return conditions.every((c) => {
    const m = /\((max|min)-width:\s*(\d+(?:\.\d+)?)px\)/.exec(c)
    if (!m) return false
    const limit = Number(m[2])
    return m[1] === 'max' ? width <= limit : width >= limit
  })
}

export function setViewport(width: number): void {
  if (!original) {
    original = { innerWidth: window.innerWidth, matchMedia: window.matchMedia }
  }
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width })
  const impl = (query: string) => ({
    matches: evaluate(query, width),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: impl as unknown as MatchMedia,
  })
}

export function resetViewport(): void {
  if (!original) return
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: original.innerWidth,
  })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: original.matchMedia,
  })
  original = null
}
