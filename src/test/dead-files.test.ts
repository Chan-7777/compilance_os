import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// Release B-2 plan 02.1-15: the dead Vite leftover App.css (indigo glow) and the
// orphaned DesignSystemDemo component are deleted and must stay deleted (D-01).
const ROOT = resolve(__dirname, '..', '..')

describe('dead files stay deleted', () => {
  it.each(['src/App.css', 'src/components/DesignSystemDemo.tsx'])('%s does not exist', rel => {
    expect(existsSync(resolve(ROOT, rel))).toBe(false)
  })
})
