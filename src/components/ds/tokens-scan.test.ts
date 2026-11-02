import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

// Guard over the ds tree (D-01, T-02-02). It scans src/theme/ds.ts and every
// non-test .ts, .tsx and .css file under src/components/ds, and reports each
// offence as file:line. Raw hex belongs in src/theme/ds.ts only.
const SRC = resolve(__dirname, '..', '..')
const DS_TOKENS = join(SRC, 'theme', 'ds.ts')
const DS_DIR = __dirname

interface Offence {
  file: string
  line: number
  rule: string
  text: string
}

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (name === '__snapshots__' || name === 'node_modules') continue
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

function isScanned(file: string): boolean {
  if (/\.test\.(ts|tsx)$/.test(file)) return false
  return /\.(ts|tsx|css)$/.test(file)
}

const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/
const GRADIENT = /(?:linear|radial|conic)-gradient/
const BLUR = /backdrop-filter|backdropFilter|blur\(/
const INNER_HTML = /dangerouslySetInnerHTML/

/** Returns the offences in one file's text. `isTokenFile` allows hex literals. */
function scan(file: string, text: string, isTokenFile: boolean): Offence[] {
  const found: Offence[] = []
  const lines = text.split(/\r?\n/)
  lines.forEach((line, idx) => {
    const add = (rule: string) => found.push({ file, line: idx + 1, rule, text: line.trim() })
    if (EMOJI.test(line)) add('emoji or flag emoji')
    if (!isTokenFile && HEX.test(line)) add('raw hex outside src/theme/ds.ts')
    if (GRADIENT.test(line)) add('gradient')
    if (BLUR.test(line)) add('backdrop-filter or blur')
    if (INNER_HTML.test(line)) add('dangerouslySetInnerHTML')

    // boxShadow (TSX/TS) may only reference the overlay token, or be none.
    const ts = /boxShadow\s*:\s*([^,}]+)/.exec(line)
    if (ts && !/^(ds\.shadow\.(overlay|none)|'none'|"none")\s*$/.test(ts[1].trim())) add('boxShadow other than ds.shadow.overlay')
    // box-shadow (CSS) may only read the overlay variable, or be none.
    const css = /box-shadow\s*:\s*([^;}]+)/.exec(line)
    if (css && !/^(var\(--ds-shadow-overlay\)|none)\s*$/.test(css[1].trim())) add('box-shadow other than the overlay variable')

    // Radius above 6px: a number or px literal, never a token reference.
    const tsRadius = /borderRadius\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?(?![\d.%])/.exec(line)
    if (tsRadius && Number(tsRadius[1]) > 6) add('borderRadius above 6px')
    const cssRadius = /border-radius\s*:\s*(\d+(?:\.\d+)?)px/.exec(line)
    if (cssRadius && Number(cssRadius[1]) > 6) add('border-radius above 6px')
  })
  return found
}

const files = [DS_TOKENS, ...walk(DS_DIR).filter(isScanned)]

describe('scanner self-check (it must catch what it claims to catch)', () => {
  const bad = (text: string, isTokenFile = false) => scan('x.tsx', text, isTokenFile).map(o => o.rule)

  it('flags emoji and flag emoji', () => {
    expect(bad('const a = "\u{1F600}"')).toContain('emoji or flag emoji')
    expect(bad('const a = "\u{1F1EE}\u{1F1F3}"')).toContain('emoji or flag emoji')
    expect(bad('const a = "⚠"')).toContain('emoji or flag emoji')
  })

  it('flags raw hex outside the token file only', () => {
    expect(bad('color: "#0F766E"')).toContain('raw hex outside src/theme/ds.ts')
    expect(bad('color: "#0F766E"', true)).toEqual([])
  })

  it('flags gradients, blur and backdrop-filter', () => {
    expect(bad('background: linear-gradient(red, blue)')).toContain('gradient')
    expect(bad('background: radial-gradient(red, blue)')).toContain('gradient')
    expect(bad('backdrop-filter: blur(4px)')).toContain('backdrop-filter or blur')
  })

  it('flags a boxShadow that is not the overlay token', () => {
    expect(bad("style={{ boxShadow: '0 1px 2px rgb(0 0 0 / 0.2)' }}")).toContain('boxShadow other than ds.shadow.overlay')
    expect(bad('style={{ boxShadow: ds.shadow.overlay }}')).toEqual([])
    expect(bad('box-shadow: 0 4px 12px rgb(0 0 0 / 0.2);')).toContain('box-shadow other than the overlay variable')
    expect(bad('box-shadow: var(--ds-shadow-overlay);')).toEqual([])
  })

  it('flags a radius above 6px but not 6px, 4px, 50% or a token', () => {
    expect(bad('style={{ borderRadius: 8 }}')).toContain('borderRadius above 6px')
    expect(bad("style={{ borderRadius: '12px' }}")).toContain('borderRadius above 6px')
    expect(bad('border-radius: 9px;')).toContain('border-radius above 6px')
    expect(bad('style={{ borderRadius: 6 }}')).toEqual([])
    expect(bad("style={{ borderRadius: '50%' }}")).toEqual([])
    expect(bad('style={{ borderRadius: ds.radius.base }}')).toEqual([])
  })

  it('flags dangerouslySetInnerHTML', () => {
    expect(bad('<div dangerouslySetInnerHTML={{ __html: x }} />')).toContain('dangerouslySetInnerHTML')
  })
})

describe('ds tree token scan', () => {
  it('covers the token file, the stylesheet and the components', () => {
    const names = files.map(f => relative(SRC, f).replace(/\\/g, '/'))
    expect(names).toContain('theme/ds.ts')
    expect(names).toContain('components/ds/ds.css')
    expect(names).toContain('components/ds/Preview.tsx')
    expect(names).toContain('components/ds/Num.tsx')
    expect(names).not.toEqual(expect.arrayContaining([expect.stringMatching(/\.test\./)]))
  })

  it('finds no emoji, raw hex, gradient, blur, stray shadow, large radius or innerHTML', () => {
    const offences = files.flatMap(f => scan(f, readFileSync(f, 'utf8'), f === DS_TOKENS))
    const report = offences.map(o => `${relative(SRC, o.file).replace(/\\/g, '/')}:${o.line} ${o.rule}: ${o.text}`)
    expect(report).toEqual([])
  })
})
