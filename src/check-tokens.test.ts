import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

// Guard for scripts/check-tokens.cjs, the repo-wide token ratchet (UI-SPEC
// Release Mechanism 7, T-02.1-22). Three parts: the scanner catches what it
// claims to catch, the ratchet only lets counts go down, and the Release B-2
// zero categories are asserted directly against src, independent of the
// baseline file.
const ROOT = resolve(__dirname, '..')
const BASELINE_PATH = join(ROOT, 'scripts', 'check-tokens.baseline.json')

type Counts = Record<string, number>
interface Offence {
  line: number
  category: string
  text: string
}
interface Entry {
  file: string
  category: string
  baseline: number
  current: number
}
interface Scanner {
  scanText(relPath: string, text: string): { counts: Counts; offences: Offence[] }
  scanTree(root: string): { counts: Record<string, Counts>; offences: Record<string, Offence[]> }
  compare(baseline: Record<string, Counts>, current: Record<string, Counts>): { raised: Entry[]; lowered: Entry[] }
  isScanned(relPath: string): boolean
  main(argv: string[], opts: { root: string; baselinePath: string; log: (line: string) => void }): number
  CATEGORIES: string[]
  EXCLUDED: string[]
}

const scanner = createRequire(import.meta.url)('../scripts/check-tokens.cjs') as Scanner

const count = (text: string, category: string, rel = 'src/x.tsx') => scanner.scanText(rel, text).counts[category]
const hits = (text: string, category: string) => count(text, category) > 0

describe('scanner self-check (it must catch what it claims to catch)', () => {
  it('lists the eight categories', () => {
    expect(scanner.CATEGORIES).toEqual(['hex', 'emoji', 'gradient', 'blur', 'shadow', 'radius', 'fontSize', 'fontWeight'])
    const empty = scanner.scanText('src/x.tsx', '')
    expect(Object.keys(empty.counts)).toEqual(scanner.CATEGORIES)
    expect(Object.values(empty.counts).every(n => n === 0)).toBe(true)
  })

  it('counts a flag emoji, a pictograph and the multiplication-x as emoji, but not (c), arrows or swap arrows', () => {
    expect(count('const a = "\u{1F1EE}\u{1F1F3}"', 'emoji')).toBe(1)
    expect(count('const a = "\u{1F600}"', 'emoji')).toBe(1)
    expect(count('const a = "✕"', 'emoji')).toBe(1)
    expect(count('const a = "⚠"', 'emoji')).toBe(1)
    expect(count('© 2026', 'emoji')).toBe(0)
    expect(count('a → b', 'emoji')).toBe(0)
    expect(count('a ↔ b', 'emoji')).toBe(0)
    expect(count('a ⇄ b', 'emoji')).toBe(0)
  })

  it('counts raw hex, not an HTML entity', () => {
    expect(count('color: "#0F766E"', 'hex')).toBe(1)
    expect(count('a: "#fff", b: "#00000080"', 'hex')).toBe(2)
    expect(count('&#8377;', 'hex')).toBe(0)
    expect(count('color: ds.color.accent', 'hex')).toBe(0)
  })

  it('counts gradients and blur', () => {
    expect(hits('background: linear-gradient(red, blue)', 'gradient')).toBe(true)
    expect(hits('background: radial-gradient(red, blue)', 'gradient')).toBe(true)
    expect(hits('style={{ backdropFilter: "x" }}', 'blur')).toBe(true)
    expect(hits('backdrop-filter: blur(4px)', 'blur')).toBe(true)
    expect(hits('background: ds.color.surface', 'gradient')).toBe(false)
  })

  it('counts a boxShadow literal but not a token reference or none', () => {
    expect(hits("style={{ boxShadow: '0 1px 2px red' }}", 'shadow')).toBe(true)
    expect(hits('box-shadow: 0 4px 12px rgb(0 0 0 / 0.2);', 'shadow')).toBe(true)
    expect(hits('style={{ boxShadow: ds.shadow.overlay }}', 'shadow')).toBe(false)
    expect(hits('style={{ boxShadow: shadow.sm }}', 'shadow')).toBe(false)
    expect(hits("style={{ boxShadow: 'none' }}", 'shadow')).toBe(false)
    expect(hits('box-shadow: var(--ds-shadow-overlay);', 'shadow')).toBe(false)
    expect(hits('box-shadow: none;', 'shadow')).toBe(false)
  })

  it('counts a radius above 6px but not 6, 4px, 50% or a token', () => {
    expect(hits('style={{ borderRadius: 12 }}', 'radius')).toBe(true)
    expect(hits("style={{ borderRadius: '12px' }}", 'radius')).toBe(true)
    expect(hits('border-radius: 8px;', 'radius')).toBe(true)
    expect(hits('style={{ borderRadius: 6 }}', 'radius')).toBe(false)
    expect(hits("style={{ borderRadius: '4px' }}", 'radius')).toBe(false)
    expect(hits("style={{ borderRadius: '50%' }}", 'radius')).toBe(false)
    expect(hits('style={{ borderRadius: ds.radius.base }}', 'radius')).toBe(false)
    expect(hits('style={{ borderRadius: borderRadius.lg }}', 'radius')).toBe(false)
  })

  it('counts an off-scale font size but not a token, 12, 18, 24 or the body variable', () => {
    expect(hits("style={{ fontSize: '0.8rem' }}", 'fontSize')).toBe(true)
    expect(hits('font-size: 13px;', 'fontSize')).toBe(true)
    expect(hits('style={{ fontSize: 13 }}', 'fontSize')).toBe(true)
    expect(hits("style={{ fontSize: wide ? '13px' : '12px' }}", 'fontSize')).toBe(true)
    expect(hits('style={{ fontSize: fontSize.sm }}', 'fontSize')).toBe(false)
    expect(hits('style={{ fontSize: ds.fontSize.body }}', 'fontSize')).toBe(false)
    expect(hits("style={{ fontSize: ds.fontSize['2xl'] }}", 'fontSize')).toBe(false)
    expect(hits("style={{ fontSize: '12px' }}", 'fontSize')).toBe(false)
    expect(hits("style={{ fontSize: '18px' }}", 'fontSize')).toBe(false)
    expect(hits("style={{ fontSize: '24px' }}", 'fontSize')).toBe(false)
    expect(hits('font-size: var(--ds-fs-body);', 'fontSize')).toBe(false)
    expect(hits('font-size: var(--ds-fs-body, 14px);', 'fontSize')).toBe(false)
  })

  it('counts an off-scale font weight but not 400, 600 or a token', () => {
    expect(hits('style={{ fontWeight: 700 }}', 'fontWeight')).toBe(true)
    expect(hits("style={{ fontWeight: '500' }}", 'fontWeight')).toBe(true)
    expect(hits("style={{ fontWeight: 'bold' }}", 'fontWeight')).toBe(true)
    expect(hits('font-weight: 800;', 'fontWeight')).toBe(true)
    expect(hits('style={{ fontWeight: on ? 700 : 400 }}', 'fontWeight')).toBe(true)
    expect(hits('style={{ fontWeight: 400 }}', 'fontWeight')).toBe(false)
    expect(hits('style={{ fontWeight: 600 }}', 'fontWeight')).toBe(false)
    expect(hits("style={{ fontWeight: '600' }}", 'fontWeight')).toBe(false)
    expect(hits('style={{ fontWeight: ds.fontWeight.strong }}', 'fontWeight')).toBe(false)
    expect(hits('style={{ fontWeight: fontWeight.bold }}', 'fontWeight')).toBe(false)
  })

  it('reports each offence as a 1-based line number with its category', () => {
    const text = ['const ok = 1', 'const a = { fontWeight: 700 }', 'const b = "#0F766E"'].join('\n')
    const { offences } = scanner.scanText('src/x.tsx', text)
    expect(offences.map(o => [o.line, o.category])).toEqual([
      [2, 'fontWeight'],
      [3, 'hex'],
    ])
  })

  it('reads CRLF text the same as LF text', () => {
    const lf = ['a', 'b: { fontWeight: 700 }', 'c'].join('\n')
    expect(scanner.scanText('src/x.tsx', lf.replace(/\n/g, '\r\n'))).toEqual(scanner.scanText('src/x.tsx', lf))
  })
})

describe('what is scanned', () => {
  it('scans non-test .ts, .tsx and .css files', () => {
    expect(scanner.isScanned('src/App.tsx')).toBe(true)
    expect(scanner.isScanned('src/index.css')).toBe(true)
    expect(scanner.isScanned('src/lib/format.ts')).toBe(true)
    expect(scanner.isScanned('src/components/ds/ds.css')).toBe(true)
  })

  it('skips tests, snapshots, src/test, declaration files and other extensions', () => {
    expect(scanner.isScanned('src/App.test.tsx')).toBe(false)
    expect(scanner.isScanned('src/lib/x.spec.ts')).toBe(false)
    expect(scanner.isScanned('src/lib/__snapshots__/x.ts')).toBe(false)
    expect(scanner.isScanned('src/test/setup.ts')).toBe(false)
    expect(scanner.isScanned('src/vite-env.d.ts')).toBe(false)
    expect(scanner.isScanned('src/lib/__snapshots__/cbam-report/q3-2026.html')).toBe(false)
    expect(scanner.isScanned('src/logo.svg')).toBe(false)
  })

  it('skips the six generated documents and the token source (D-22, D-01)', () => {
    for (const name of ['cbam-report', 'deal-pack', 'eu-documents', 'invoice-documents', 'lc-template', 'rodtep-report']) {
      expect(scanner.EXCLUDED).toContain(`src/lib/${name}.ts`)
      expect(scanner.isScanned(`src/lib/${name}.ts`)).toBe(false)
    }
    expect(scanner.EXCLUDED).toContain('src/theme/ds.ts')
    expect(scanner.isScanned('src/theme/ds.ts')).toBe(false)
    expect(scanner.isScanned('src/theme/index.ts')).toBe(true)
  })
})

describe('ratchet logic', () => {
  const base = { 'src/a.tsx': { hex: 2, emoji: 1 }, 'src/b.tsx': { fontSize: 3 } }

  it('is quiet when nothing changed', () => {
    expect(scanner.compare(base, base)).toEqual({ raised: [], lowered: [] })
  })

  it('reports a raised count, a new file with any count, and lowered counts', () => {
    const current = { 'src/a.tsx': { hex: 3, emoji: 0 }, 'src/b.tsx': { fontSize: 3 }, 'src/c.tsx': { radius: 1 } }
    const { raised, lowered } = scanner.compare(base, current)
    expect(raised).toEqual(
      expect.arrayContaining([
        { file: 'src/a.tsx', category: 'hex', baseline: 2, current: 3 },
        { file: 'src/c.tsx', category: 'radius', baseline: 0, current: 1 },
      ]),
    )
    expect(raised).toHaveLength(2)
    expect(lowered).toEqual([{ file: 'src/a.tsx', category: 'emoji', baseline: 1, current: 0 }])
  })

  it('treats a file that left the tree as lowered, not raised', () => {
    const { raised, lowered } = scanner.compare(base, { 'src/a.tsx': { hex: 2, emoji: 1 } })
    expect(raised).toEqual([])
    expect(lowered).toEqual([{ file: 'src/b.tsx', category: 'fontSize', baseline: 3, current: 0 }])
  })
})

describe('command line (T-02.1-22: the baseline can only go down)', () => {
  function fixture(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'check-tokens-'))
    for (const [rel, text] of Object.entries(files)) {
      const full = join(dir, rel)
      mkdirSync(dirname(full), { recursive: true })
      writeFileSync(full, text)
    }
    const baselinePath = join(dir, 'scripts', 'check-tokens.baseline.json')
    const lines: string[] = []
    const run = (...argv: string[]) => scanner.main(argv, { root: dir, baselinePath, log: l => lines.push(l) })
    const baseline = () => JSON.parse(readFileSync(baselinePath, 'utf8')) as { files: Record<string, Counts> }
    return { dir, baselinePath, lines, run, baseline, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
  }

  it('fails without a baseline file, seeds one with --update-baseline, then passes', () => {
    const f = fixture({ 'src/a.tsx': 'const a = { fontWeight: 700 }\n' })
    try {
      expect(f.run()).toBe(1)
      expect(existsSync(f.baselinePath)).toBe(false)
      expect(f.run('--update-baseline')).toBe(0)
      expect(f.baseline().files).toEqual({ 'src/a.tsx': { fontWeight: 1 } })
      expect(f.run()).toBe(0)
    } finally {
      f.cleanup()
    }
  })

  it('exits 1 and prints file:line when a count rises, and when a new file has an offence', () => {
    const f = fixture({ 'src/a.tsx': 'const a = { fontWeight: 700 }\n' })
    try {
      f.run('--update-baseline')
      writeFileSync(join(f.dir, 'src', 'a.tsx'), 'const ok = 1\nconst a = { fontWeight: 700 }\nconst b = { fontWeight: 500 }\n')
      writeFileSync(join(f.dir, 'src', 'b.tsx'), 'const c = "#0F766E"\n')
      f.lines.length = 0
      expect(f.run()).toBe(1)
      const out = f.lines.join('\n')
      expect(out).toContain('src/a.tsx:2')
      expect(out).toContain('src/a.tsx:3')
      expect(out).toContain('src/b.tsx:1')
    } finally {
      f.cleanup()
    }
  })

  it('--update-baseline refuses to write a raised count and leaves the file untouched', () => {
    const f = fixture({ 'src/a.tsx': 'const a = { fontWeight: 700 }\n' })
    try {
      f.run('--update-baseline')
      const before = readFileSync(f.baselinePath, 'utf8')
      writeFileSync(join(f.dir, 'src', 'a.tsx'), 'const a = { fontWeight: 700 }\nconst b = { fontWeight: 500 }\n')
      expect(f.run('--update-baseline')).toBe(1)
      expect(readFileSync(f.baselinePath, 'utf8')).toBe(before)
    } finally {
      f.cleanup()
    }
  })

  it('passes with a hint when counts fell, and --update-baseline then writes the lower counts', () => {
    const f = fixture({ 'src/a.tsx': 'const a = { fontWeight: 700 }\nconst b = { fontWeight: 500 }\n' })
    try {
      f.run('--update-baseline')
      writeFileSync(join(f.dir, 'src', 'a.tsx'), 'const a = { fontWeight: 700 }\n')
      f.lines.length = 0
      expect(f.run()).toBe(0)
      expect(f.lines.join('\n')).toContain('--update-baseline')
      expect(f.run('--update-baseline')).toBe(0)
      expect(f.baseline().files).toEqual({ 'src/a.tsx': { fontWeight: 1 } })
    } finally {
      f.cleanup()
    }
  })

  it('drops a file from the baseline once every count is zero', () => {
    const f = fixture({ 'src/a.tsx': 'const a = { fontWeight: 700 }\n', 'src/b.tsx': 'const b = 1\n' })
    try {
      f.run('--update-baseline')
      writeFileSync(join(f.dir, 'src', 'a.tsx'), 'const a = 1\n')
      expect(f.run('--update-baseline')).toBe(0)
      expect(f.baseline().files).toEqual({})
    } finally {
      f.cleanup()
    }
  })
})

describe('the real tree', () => {
  const real = scanner.scanTree(ROOT)

  it('has a committed baseline file', () => {
    expect(existsSync(BASELINE_PATH)).toBe(true)
  })

  it('has no count above the committed baseline', () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    const { raised } = scanner.compare(baseline.files, real.counts)
    const report = raised.map(r => {
      const first = (real.offences[r.file] ?? []).find(o => o.category === r.category)
      return `${r.file}:${first ? first.line : '?'} ${r.category} ${r.baseline} -> ${r.current}`
    })
    expect(report).toEqual([])
  })

  it('scans files under src and none of the excluded ones', () => {
    const names = Object.keys(real.counts)
    expect(names.length).toBeGreaterThan(0)
    expect(names.every(n => n.startsWith('src/'))).toBe(true)
    expect(names.some(n => scanner.EXCLUDED.includes(n))).toBe(false)
    expect(names.some(n => /\.test\.|__snapshots__|^src\/test\//.test(n))).toBe(false)
  })

  // D-17, locked after Release B-2.
  it('B-2 zero guard: emoji is 0 everywhere except the flag data in src/data/regulatory-db.ts', () => {
    const withEmoji = Object.entries(real.counts)
      .filter(([file, c]) => c.emoji > 0 && file !== 'src/data/regulatory-db.ts')
      .map(([file, c]) => `${file} ${c.emoji}`)
    expect(withEmoji).toEqual([])
  })

  it('B-2 zero guard: no gradient and no blur in any scanned file', () => {
    const bad = Object.entries(real.counts)
      .filter(([, c]) => c.gradient > 0 || c.blur > 0)
      .map(([file, c]) => `${file} gradient=${c.gradient ?? 0} blur=${c.blur ?? 0}`)
    expect(bad).toEqual([])
  })

  it('B-2 zero guard: no hex in src/index.css, and src/theme/index.ts holds hex only in documentColors', () => {
    expect(real.counts['src/index.css']?.hex ?? 0).toBe(0)
    expect(real.counts['src/theme/index.ts']?.hex).toBe(8)
  })

  // Release B-3.1 (02.2-09): the files retrofitted onto the design system stay at zero.
  const B31_FILES = [
    'src/components/views/IGSTTracker.tsx',
    'src/components/views/LicenseTracker.tsx',
    'src/components/views/RoDTEPCalculator.tsx',
    'src/components/views/ShipmentPicker.tsx',
    'src/components/ErrorBoundary.tsx',
    'src/components/page-titles.ts',
    'src/components/ds/FormPanel.tsx',
    'src/components/ds/ProgressBar.tsx',
    'src/components/ds/use-confirm.tsx',
  ]

  it('B-3.1 zero guard: the retrofitted files exist, have zero counts in every category and no baseline entry', () => {
    const missing = B31_FILES.filter(f => !existsSync(join(ROOT, f)))
    expect(missing).toEqual([])
    const nonZero = B31_FILES.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)
    expect(nonZero).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(B31_FILES.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })

  // Release B-3.2 (02.3-08): Invoices, Masters and the new shared hooks stay at zero.
  const B32_FILES = [
    'src/components/views/Invoices.tsx',
    'src/components/views/Masters.tsx',
    'src/hooks/useRun.ts',
    'src/hooks/useFocusReturn.ts',
    'src/components/ds/useDateGuard.ts',
    'src/components/ds/status-tone.ts',
  ]

  it('B-3.2 zero guard: the retrofitted files exist, have zero counts in every category and no baseline entry', () => {
    const missing = B32_FILES.filter(f => !existsSync(join(ROOT, f)))
    expect(missing).toEqual([])
    const nonZero = B32_FILES.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)
    expect(nonZero).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(B32_FILES.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })

  // Release B-3.3 (02.4-06): the new Shipments files and the plural helper stay at zero.
  const B33_FILES = [
    'src/components/views/ShipmentsPage.tsx',
    'src/components/views/ShipmentsList.tsx',
    'src/components/views/ShipmentForm.tsx',
    'src/lib/plural.ts',
  ]

  it('B-3.3 zero guard: the new Shipments files and the plural helper exist, have zero counts in every category and no baseline entry', () => {
    const missing = B33_FILES.filter(f => !existsSync(join(ROOT, f)))
    expect(missing).toEqual([])
    const nonZero = B33_FILES.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)
    expect(nonZero).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(B33_FILES.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })

  // Release B-3.3 (02.5-07): the Risk, Trade deals and Label checker files and their shared parts stay at zero.
  const B34_FILES = [
    'src/components/views/RiskAnalysis.tsx',
    'src/components/views/RiskEmissionsPanel.tsx',
    'src/components/views/FTASchemes.tsx',
    'src/components/views/FTAScheduleTables.tsx',
    'src/components/views/FTASavingsPanel.tsx',
    'src/components/views/FTASchemes.helpers.ts',
    'src/components/views/LabelValidator.tsx',
    'src/components/views/LabelRuleRow.tsx',
    'src/components/views/LabelValidator.helpers.ts',
    'src/lib/risk-load.ts',
    'src/components/GateStamp.tsx',
    'src/components/JargonTip.tsx',
    'src/components/RiskGauge.tsx',
    'src/components/RiskScoreLegend.tsx',
  ]

  it('B-3.4 zero guard: the Risk, Trade deals and Label checker files and their shared parts exist, have zero counts in every category and no baseline entry', () => {
    const missing = B34_FILES.filter(f => !existsSync(join(ROOT, f)))
    expect(missing).toEqual([])
    const nonZero = B34_FILES.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)
    expect(nonZero).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(B34_FILES.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })

  // Release B-3.3 (02.6-08): the EU Compliance, CBAM, Contract review and Document review files and their shared parts stay at zero.
  const B35_FILES = [
    'src/components/views/EUCompliance.tsx',
    'src/components/views/EUCompliance.helpers.ts',
    'src/components/views/EUDocumentDrafting.tsx',
    'src/components/views/EUGspParts.tsx',
    'src/components/views/EUGspSection.tsx',
    'src/components/views/EURexSection.tsx',
    'src/components/views/EUSection.tsx',
    'src/components/views/EUSupplyChain.tsx',
    'src/components/views/EUDRSection.tsx',
    'src/components/views/CSDDDSection.tsx',
    'src/components/views/ForcedLabourSection.tsx',
    'src/components/views/CBAMReadiness.tsx',
    'src/components/views/CBAMReadiness.helpers.ts',
    'src/components/views/ContractReview.tsx',
    'src/components/views/ContractReview.helpers.ts',
    'src/components/views/ContractReviewResult.tsx',
    'src/components/views/ReviewVerdict.tsx',
    'src/components/views/DocumentReview.tsx',
    'src/components/views/DocumentReview.helpers.ts',
    'src/lib/number.ts',
  ]

  it('B-3.5 zero guard: the EU Compliance, CBAM, Contract review and Document review files and their shared parts exist, have zero counts in every category and no baseline entry', () => {
    const missing = B35_FILES.filter(f => !existsSync(join(ROOT, f)))
    expect(missing).toEqual([])
    const nonZero = B35_FILES.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)
    expect(nonZero).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(B35_FILES.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })
  // Release D-1 (04-11): the shipment page files, the IGST figures and the embedded scope stay at zero.
  const B4_FILES = [
    'src/components/shipment/ChecksStage.tsx',
    'src/components/shipment/CustomsStage.tsx',
    'src/components/shipment/ShippedStage.tsx',
    'src/components/shipment/ClosureStage.tsx',
    'src/components/shipment/stage-fields.tsx',
    'src/components/shipment/DocumentsStage.tsx',
    'src/components/shipment/Figure.tsx',
    'src/components/shipment/FinancePanel.tsx',
    'src/components/shipment/LinkCandidates.tsx',
    'src/components/shipment/LinkedRecords.tsx',
    'src/components/shipment/OrderStage.tsx',
    'src/components/shipment/PipelineStrip.tsx',
    'src/components/shipment/RealisationStage.tsx',
    'src/components/shipment/RecoveriesPanel.tsx',
    'src/components/shipment/ShipmentPage.tsx',
    'src/components/shipment/ShipmentStages.tsx',
    'src/components/shipment/StageSection.tsx',
    'src/components/shipment/ToolPanel.tsx',
    'src/components/shipment/finance-text.ts',
    'src/components/shipment/link-words.ts',
    'src/components/shipment/loadable.ts',
    'src/components/shipment/page-context.ts',
    'src/components/shipment/records.ts',
    'src/components/shipment/recoveries.ts',
    'src/components/shipment/stage-status.ts',
    'src/components/shipment/stage-summary.ts',
    'src/components/shipment/tools.ts',
    'src/components/shipment/useShipmentRecords.ts',
    'src/lib/igst-figures.ts',
    'src/components/ds/embedded.tsx',
  ]

  it('B-4 zero guard: the shipment page files exist, have zero counts in every category and no baseline entry', () => {
    const missing = B4_FILES.filter(f => !existsSync(join(ROOT, f)))
    expect(missing).toEqual([])
    const nonZero = B4_FILES.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)
    expect(nonZero).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(B4_FILES.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })
  // Release E-1 (05-04): the exporter home files and the licence rule stay at zero.
  it('E zero guard: the exporter home files exist, have zero counts in every category and no baseline entry', () => {
    const home = readdirSync(join(ROOT, 'src/components/home'))
      .filter(f => !/.test.tsx?$/.test(f))
      .map(f => `src/components/home/${f}`)
    expect(home.length).toBeGreaterThan(0)
    const files = [...home, 'src/lib/licences.ts']
    expect(files.filter(f => !existsSync(join(ROOT, f)))).toEqual([])
    expect(files.filter(f => real.counts[f] !== undefined).map(f => `${f} ${JSON.stringify(real.counts[f])}`)).toEqual([])
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(files.filter(f => baseline.files[f] !== undefined)).toEqual([])
  })
  it('B-3.6 zero guard: the baseline holds only the Landing page, both dashboards, the Shipments detail panels (D-26), the theme file, regulatory-db and the 16px root in index.css', () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as { files: Record<string, Counts> }
    expect(Object.keys(baseline.files).sort()).toEqual([
      'src/components/LandingPage.tsx',
      'src/components/views/Dashboard.tsx',
      'src/components/views/Shipments.tsx',
      'src/data/regulatory-db.ts',
      'src/index.css',
      'src/theme/index.ts',
    ])
  })
})
