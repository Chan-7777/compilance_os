import { describe, it, expect, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Plan 02-09 task 3 (D-13, T-02-13): the ?demo and ?demo=brc pages are public
// and hold fictional rows only, so nothing under src/components/ds may reach the
// database client, the API module or a live view. The first block reads the
// source; the second proves it at run time with both data modules set to throw.

vi.mock('@/lib/supabase', () => {
  throw new Error('the preview must not import the database client')
})
vi.mock('@/lib/api', () => {
  throw new Error('the preview must not import the API module')
})

const DS_DIR = __dirname

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (name === '__snapshots__' || name === 'node_modules') continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

const isScanned = (file: string) => /\.(ts|tsx)$/.test(file) && !/\.test\.(ts|tsx)$/.test(file)

interface Import {
  line: number
  specifier: string
  typeOnly: boolean
}

/** Every static, side-effect and dynamic import or re-export in one file's text. */
function importsIn(text: string): Import[] {
  const found: Import[] = []
  const lineAt = (index: number) => text.slice(0, index).split('\n').length

  // `import x from 'y'` and `export * from 'y'`, including statements over several lines.
  for (const m of text.matchAll(/\bfrom\s*(['"])([^'"\n]+)\1/g)) {
    const before = text.slice(0, m.index)
    const start = Math.max(before.lastIndexOf('\nimport'), before.lastIndexOf('\nexport'), -1)
    const statement = text.slice(start + 1, (m.index ?? 0) + m[0].length)
    found.push({
      line: lineAt(start + 1),
      specifier: m[2],
      typeOnly: /^(import|export)\s+type\b/.test(statement),
    })
  }
  // `import 'y'` (side effect only).
  for (const m of text.matchAll(/^import\s*(['"])([^'"\n]+)\1/gm)) {
    found.push({ line: lineAt(m.index ?? 0), specifier: m[2], typeOnly: false })
  }
  // `import('y')`.
  for (const m of text.matchAll(/\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g)) {
    found.push({ line: lineAt(m.index ?? 0), specifier: m[2], typeOnly: false })
  }
  return found
}

function isForbidden(specifier: string): boolean {
  return /(^|\/)lib\/(supabase|api)$/.test(specifier) || specifier.includes('/views/') || specifier.includes('components/views')
}

function offencesIn(file: string, text: string): string[] {
  return importsIn(text)
    .filter(i => isForbidden(i.specifier) && !i.typeOnly)
    .map(i => `${file}:${i.line} imports ${i.specifier}`)
}

describe('no-data-import scanner (it must catch what it claims to catch)', () => {
  const bad = (text: string) => offencesIn('fixture.tsx', text)

  it('flags a static import of the database client or the API module', () => {
    expect(bad("import { supabase } from '@/lib/supabase'\n")).toEqual(['fixture.tsx:1 imports @/lib/supabase'])
    expect(bad("import * as api from '../../lib/api'\n")).toEqual(['fixture.tsx:1 imports ../../lib/api'])
  })

  it('flags a dynamic import, a side-effect import and a re-export', () => {
    expect(bad("const m = await import('@/lib/supabase')\n")).toHaveLength(1)
    expect(bad("import '@/lib/api'\n")).toHaveLength(1)
    expect(bad("export { x } from '@/lib/api'\n")).toHaveLength(1)
  })

  it('flags an import spread over several lines, naming the line the statement starts on', () => {
    const text = "import { a } from './a'\nimport {\n  one,\n  two,\n} from '@/lib/supabase'\n"
    expect(bad(text)).toEqual(['fixture.tsx:2 imports @/lib/supabase'])
  })

  it('flags anything under the views folder', () => {
    expect(bad("import { Tracker } from '../views/BRCFIRCTracker'\n")).toHaveLength(1)
    expect(bad("import { Tracker } from '@/components/views/BRCFIRCTracker'\n")).toHaveLength(1)
  })

  it('allows a type-only import and unrelated modules', () => {
    expect(bad("import type { Row } from '@/lib/api'\n")).toEqual([])
    expect(bad("import type {\n  Row,\n} from '@/lib/supabase'\n")).toEqual([])
    expect(bad("import { formatMoney } from '@/lib/money'\nimport { brc } from '@/lib/brc'\n")).toEqual([])
    expect(bad("// the view never imports '@/lib/supabase'\n")).toEqual([])
  })
})

describe('src/components/ds imports (static)', () => {
  it('reads the preview tree, including the preview folder', () => {
    const names = walk(DS_DIR).filter(isScanned).map(f => relative(DS_DIR, f).replace(/\\/g, '/'))
    expect(names).toContain('Preview.tsx')
    expect(names).toContain('BRCDemoPage.tsx')
    expect(names).toContain('preview/FoundationSections.tsx')
  })

  it('has no import of lib/supabase, lib/api or the views folder outside tests, except type-only', () => {
    const offences = walk(DS_DIR)
      .filter(isScanned)
      .flatMap(f => offencesIn(relative(DS_DIR, f).replace(/\\/g, '/'), readFileSync(f, 'utf8')))
    expect(offences).toEqual([])
  })
})

describe('Preview and BRCDemoPage with both data modules set to throw (runtime)', () => {
  it('importing the database client really does throw here', async () => {
    await expect(import('@/lib/supabase')).rejects.toThrow()
    await expect(import('@/lib/api')).rejects.toThrow()
  })

  it('imports Preview', async () => {
    const mod = await import('./Preview')
    expect(typeof mod.Preview).toBe('function')
  })

  it('imports BRCDemoPage', async () => {
    const mod = await import('./BRCDemoPage')
    expect(typeof mod.BRCDemoPage).toBe('function')
  })
})
