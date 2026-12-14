import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PAGE_HEADER_VIEWS } from '@/components/page-header-views'
import { NOT_COVERED_NOTE } from '@/lib/rodtep-claims'
import { isoDatesIn, pageText, RENDERED_ISO_DATE_EXCEPTIONS } from '@/test/rendered-dates'
import type { ViewType } from '@/types'

// Screen contract (Phase 2.2, D-21, D-27). Every view in PAGE_HEADER_VIEWS is a screen on
// the design system, and one test holds all of them to the same rules. A later release adds
// its screens to PAGE_HEADER_VIEWS and to VIEW_FILES below; the contract then applies with
// no further edit. Each per-view test is named with the view key, so a failure says which
// screen broke.

const ROOT = resolve(__dirname, '..', '..')
const COMPONENTS = join(ROOT, 'src', 'components')

/**
 * The source files that make up each screen, relative to src/components. Later releases add
 * their own entries. Entries for views not yet in PAGE_HEADER_VIEWS are only checked for
 * existence until their release adds the view to the set.
 */
const VIEW_FILES: Partial<Record<ViewType, string[]>> = {
  'ca-dashboard': ['ca/CAHome.tsx', 'ca/CaLinks.tsx', 'ca/ca-home.ts'],
  dashboard: [
    'home/ExporterHome.tsx', 'home/FirstRun.tsx', 'home/MoneyWaiting.tsx', 'home/NeedsToday.tsx', 'home/ShipmentsByStage.tsx',
    'home/home-data.ts', 'home/home-money.ts', 'home/needs-today.ts', 'home/pipeline.ts', 'home/useHomeData.ts',
  ],
  'brc-firc': ['views/BRCFIRCTracker.tsx', 'ds/BRCFIRCView.tsx'],
  'contract-review': ['views/ContractReview.tsx', 'views/ContractReview.helpers.ts', 'views/ContractReviewResult.tsx', 'views/ReviewVerdict.tsx'],
  'doc-review': ['views/DocumentReview.tsx', 'views/DocumentReview.helpers.ts'],
  'eu-compliance': [
    'views/EUCompliance.tsx', 'views/EUCompliance.helpers.ts', 'views/EUDocumentDrafting.tsx', 'views/EUGspSection.tsx',
    'views/EURexSection.tsx', 'views/EUGspParts.tsx', 'views/EUSection.tsx', 'views/EUSupplyChain.tsx',
    'views/EUDRSection.tsx', 'views/CSDDDSection.tsx', 'views/ForcedLabourSection.tsx',
  ],
  fta: ['views/FTASchemes.tsx', 'views/FTAScheduleTables.tsx', 'views/FTASavingsPanel.tsx', 'views/FTASchemes.helpers.ts'],
  'igst-tracker': ['views/IGSTTracker.tsx', 'views/ShipmentPicker.tsx'],
  invoices: ['views/Invoices.tsx'],
  'label-validator': ['views/LabelValidator.tsx', 'views/LabelRuleRow.tsx', 'views/LabelValidator.helpers.ts'],
  'license-tracker': ['views/LicenseTracker.tsx', 'views/LicenceLinks.tsx'],
  masters: ['views/Masters.tsx'],
  risk: ['views/RiskAnalysis.tsx', 'views/RiskEmissionsPanel.tsx', 'views/CBAMReadiness.tsx', 'views/CBAMReadiness.helpers.ts'],
  rodtep: ['views/RoDTEPCalculator.tsx'],
  shipments: [
    'views/ShipmentsPage.tsx', 'views/ShipmentsList.tsx', 'views/ShipmentForm.tsx',
    'shipment/ChecksStage.tsx', 'shipment/ClosureStage.tsx', 'shipment/CustomsStage.tsx', 'shipment/DocumentsStage.tsx', 'shipment/Figure.tsx', 'shipment/FinancePanel.tsx', 'shipment/LinkCandidates.tsx', 'shipment/LinkedRecords.tsx', 'shipment/OrderStage.tsx', 'shipment/PipelineStrip.tsx', 'shipment/RealisationStage.tsx', 'shipment/RecoveriesPanel.tsx', 'shipment/ShippedStage.tsx', 'shipment/stage-fields.tsx', 'shipment/ShipmentPage.tsx', 'shipment/ShipmentStages.tsx', 'shipment/StageSection.tsx', 'shipment/ToolPanel.tsx',
  ],
  upgrade: ['views/Upgrade.tsx'],
  checklist: ['views/Checklist.tsx'],
  alerts: ['views/Alerts.tsx'],
  settings: ['views/Settings.tsx', 'views/AccountantAccess.tsx'],
}

// The token scanner of the repo-wide ratchet, loaded the way src/check-tokens.test.ts does.
interface Scanner {
  scanText(relPath: string, text: string): { counts: Record<string, number>; offences: { line: number; category: string; text: string }[] }
  CATEGORIES: string[]
}
const scanner = createRequire(import.meta.url)('../../scripts/check-tokens.cjs') as Scanner

interface Rule {
  name: string
  /** True when the (non-comment) line commits the offence. */
  test: (line: string) => boolean
  /** Sample lines that must be caught. */
  bad: string[]
  /** Look-alikes that must not be caught. */
  good: string[]
}

const matches = (re: RegExp) => (line: string) => re.test(line)

/** Check of every maxWidth / max-width value on the line: 600px or more offends. */
function wideWrapper(line: string): boolean {
  for (const m of line.matchAll(/(?:maxWidth|max-width)\s*:\s*['"]?(\d+(?:\.\d+)?)\s*(px|rem|em)?/g)) {
    const n = Number(m[1])
    const px = m[2] === 'rem' || m[2] === 'em' ? n * 16 : n
    if (px >= 600) return true
  }
  return false
}

const RULES: Rule[] = [
  {
    name: 'no native browser dialog (confirm, prompt, alert)',
    test: matches(/(?<![\w$.])(?:window\.)?(?:confirm|prompt|alert)\s*\(/),
    bad: ["if (!window.confirm('Delete this record?')) return", "alert('Saved')", "const name = prompt('Name')"],
    good: ['onConfirm(); const answer = askConfirm(); onAlert(x)', 'setConfirming(true)', '<Banner kind="info" />'],
  },
  {
    name: 'no locale date or number formatting',
    test: matches(/\btoLocale(?:Date|Time)?String\s*\(|\bIntl\.(?:DateTimeFormat|NumberFormat)\b/),
    bad: ["new Date(x).toLocaleDateString('en-IN')", "amount.toLocaleString('en-IN')", "new Intl.DateTimeFormat('en-IN').format(d)"],
    good: ['formatDate(x) and formatMoney(y)', 'const label = localeLabel'],
  },
  {
    name: 'no native date input',
    test: matches(/\btype\s*[=:]\s*\{?\s*['"](?:date|datetime-local|month|week)['"]/),
    bad: ['<input type="date" value={v} />', "<input type='date' />", "{ type: 'date' }"],
    good: ['<input type="text" inputMode="numeric" /> <DateInput />', "type: 'text'"],
  },
  {
    name: 'no UTC-day "today" (toISOString sliced to the day)',
    test: matches(/toISOString\(\)\s*\.\s*(?:slice|substring)\(\s*0\s*,\s*10\s*\)|toISOString\(\)\s*\.\s*split\(\s*['"]T['"]\s*\)/),
    bad: ['const today = new Date().toISOString().slice(0, 10)', "new Date().toISOString().split('T')[0]"],
    good: ['const today = localToday(); const stamp = new Date().toISOString()'],
  },
  {
    name: 'no monospace or JetBrains font',
    test: matches(/JetBrains|\bmonospace\b/i),
    bad: ["fontFamily: \"'JetBrains Mono', monospace\"", "fontFamily: 'monospace'"],
    good: ['fontFamily: ds.font.family; fontVariantNumeric: "tabular-nums"'],
  },
  {
    name: 'no inline svg',
    test: matches(/<svg\b/),
    bad: ['<svg width="16" height="16"><path d="M0 0" /></svg>'],
    good: ['<DsIcon icon={Plus} size={16} />'],
  },
  {
    name: 'no rgb or rgba colour',
    test: matches(/\brgba?\s*\(/),
    bad: ["backgroundColor: 'rgba(0, 0, 0, 0.4)'", "color: rgb(1, 2, 3)"],
    good: ['backgroundColor: ds.colors.scrim'],
  },
  {
    name: 'no named white or black colour',
    test: matches(/['"](?:white|black)['"]/i),
    bad: ["color: 'white'", 'background: "black"'],
    good: ['color: ds.colors.onAccent; tone: "whitespace"'],
  },
  {
    name: 'no old four-card stats class',
    test: matches(/\bstats-4\b/),
    bad: ['<div className="stats-4">'],
    good: ['<StatStrip stats={stats} label="Totals" />'],
  },
  {
    name: 'no page-width wrapper of 600px or more',
    test: wideWrapper,
    bad: ["style={{ maxWidth: '1100px', margin: '0 auto' }}", 'style={{ maxWidth: 640 }}', "maxWidth: '40rem'"],
    good: ["<span style={{ maxWidth: '120px' }}>{id}</span>", 'maxWidth: 480', 'style={{ maxWidth: 599 }}', "maxWidth: '100%'"],
  },
  {
    name: 'no hand-built rupee template',
    test: matches(/(?:₹|\\u20b9|&#8377;|&#x20b9;)\s*\$\{/i),
    bad: ['const label = `₹${amount}`', 'const label = `Pay ₹ ${amount}`'],
    good: ['<Money value={amount} /> and "₹" alone'],
  },
  {
    name: 'no private Banner component (use the ds Banner)',
    // A local function or arrow-function const named Banner; an import or a <Banner /> element is fine.
    test: matches(/\bfunction\s+Banner\s*\(|\b(?:const|let)\s+Banner\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\(|\w+\s*=>)/),
    bad: [
      "function Banner({ kind, text }: { kind: 'error' | 'ok'; text: string }) {",
      'const Banner = ({ kind, text }: BannerProps) => (',
    ],
    good: ["import { Banner } from '@/components/ds/Banner'", '<Banner kind="error" text={message.text} />'],
  },
  {
    name: 'no literal h1 (the page title comes from PageHeader)',
    test: matches(/<h1\b/),
    bad: ['<h1 style={{ margin: 0 }}>Title</h1>'],
    good: ['<h2>Section</h2> <PageHeader title={TITLE} />'],
  },
]

/** True for a line that is only a comment, so an explanation never trips a rule. */
function isCommentLine(line: string): boolean {
  const t = line.trim()
  return t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('{/*')
}

interface Hit {
  file: string
  line: number
  rule: string
  text: string
}

/** Every forbidden-pattern offence in one file's text, as file:line records. */
function offencesIn(file: string, text: string): Hit[] {
  const hits: Hit[] = []
  text.split(/\r?\n/).forEach((line, idx) => {
    if (isCommentLine(line)) return
    for (const rule of RULES) {
      if (rule.test(line)) hits.push({ file, line: idx + 1, rule: rule.name, text: line.trim() })
    }
  })
  return hits
}

const readView = (view: ViewType) =>
  (VIEW_FILES[view] ?? []).map(file => ({ file, text: readFileSync(join(COMPONENTS, file), 'utf8') }))

/** An import of one ds component from the ds folder (relative, alias or barrel path). */
const importsFromDs = (text: string, name: string) =>
  new RegExp(`import\\s[^;]*\\b${name}\\b[^;]*from\\s+['"](?:\\./|\\.\\./ds/|@/components/ds/?)[^'"]*['"]`).test(text)

describe('contract rules (each catches a sample offence and spares a look-alike)', () => {
  it.each(RULES.map(r => [r.name, r] as const))('%s', (_name, rule) => {
    for (const line of rule.bad) expect(rule.test(line), `missed: ${line}`).toBe(true)
    for (const line of rule.good) expect(rule.test(line), `false alarm: ${line}`).toBe(false)
  })

  it('skips comment lines so an explanation never trips a rule', () => {
    const text = [
      '// uses confirm( and toLocaleDateString for the old behaviour',
      '/* rgba(0,0,0,0.4) and <svg> */',
      ' * <h1> is the page title',
      '{/* <svg> is gone */}',
    ].join('\n')
    expect(offencesIn('x.tsx', text)).toEqual([])
    expect(offencesIn('x.tsx', 'const a = rgba(0, 0, 0, 0.4)')).toHaveLength(1)
  })

  it('reports file:line for an offence', () => {
    const [hit] = offencesIn('views/X.tsx', 'const a = 1\nconst b = <svg />')
    expect(hit).toMatchObject({ file: 'views/X.tsx', line: 2 })
  })

  it('reads a ds import by relative path, by alias and from a barrel, and not other imports', () => {
    expect(importsFromDs("import { PageShell } from './PageShell'", 'PageShell')).toBe(true)
    expect(importsFromDs("import { PageShell } from '@/components/ds/PageShell'", 'PageShell')).toBe(true)
    expect(importsFromDs("import { PageHeader, PageShell } from '../ds/index'", 'PageShell')).toBe(true)
    expect(importsFromDs("import { PageShell } from './local/PageShell'", 'PageShell')).toBe(true)
    expect(importsFromDs("import { Other } from './Other'", 'PageShell')).toBe(false)
    expect(importsFromDs("import { PageShell } from 'some-package'", 'PageShell')).toBe(false)
  })
})

describe('PAGE_HEADER_VIEWS', () => {
  it('holds every view', () => {
    const ALL: ViewType[] = [
      'dashboard', 'risk', 'checklist', 'alerts', 'fta', 'shipments', 'doc-review', 'ca-dashboard', 'settings',
      'label-validator', 'eu-compliance', 'invoices', 'masters', 'rodtep', 'igst-tracker', 'brc-firc',
      'license-tracker', 'contract-review', 'upgrade',
    ]
    const missing = ALL.filter(v => !PAGE_HEADER_VIEWS.has(v))
    expect(missing).toEqual([])
    expect(PAGE_HEADER_VIEWS.has('dashboard')).toBe(true)
    expect(PAGE_HEADER_VIEWS.has('ca-dashboard')).toBe(true)
  })
})

describe('VIEW_FILES', () => {
  it('has an entry for every view in PAGE_HEADER_VIEWS', () => {
    const missing = Array.from(PAGE_HEADER_VIEWS).filter(v => !VIEW_FILES[v] || VIEW_FILES[v]?.length === 0)
    expect(missing, `add these views to VIEW_FILES: ${missing.join(', ')}`).toEqual([])
  })

  it('lists only files that exist', () => {
    const absent = Object.entries(VIEW_FILES).flatMap(([view, files]) =>
      (files ?? []).filter(f => !existsSync(join(COMPONENTS, f))).map(f => `${view}: ${f}`),
    )
    expect(absent).toEqual([])
  })
})

describe.each(Array.from(PAGE_HEADER_VIEWS))('screen contract: %s', (view) => {
  const files = readView(view)

  it(`${view}: is built from PageShell and PageHeader of the ds folder and reads PAGE_TITLES`, () => {
    const code = files.map(f => f.text).join('\n')
    const live = code.split(/\r?\n/).filter(l => !isCommentLine(l)).join('\n')
    expect(importsFromDs(code, 'PageShell'), 'PageShell import from the ds folder').toBe(true)
    expect(importsFromDs(code, 'PageHeader'), 'PageHeader import from the ds folder').toBe(true)
    expect(live, 'PAGE_TITLES reference').toMatch(/\bPAGE_TITLES\b/)
  })

  it(`${view}: holds no forbidden pattern`, () => {
    const found = files.flatMap(f => offencesIn(`src/components/${f.file}`, f.text))
    expect(found.map(h => `${h.file}:${h.line} ${h.rule}: ${h.text}`)).toEqual([])
  })

  it(`${view}: has zero check-tokens offences in every category`, () => {
    expect(scanner.CATEGORIES).toHaveLength(8)
    const report = files.flatMap(f => {
      const rel = `src/components/${f.file}`
      const { counts, offences } = scanner.scanText(rel, f.text)
      return scanner.CATEGORIES.filter(c => counts[c] > 0).map(c => {
        const first = offences.find(o => o.category === c)
        return `${rel}:${first ? first.line : '?'} ${c} ${counts[c]}`
      })
    })
    expect(report).toEqual([])
  })
})

// A screen test passes its page text to isoDatesIn; the one recorded exception is
// the HR-9 not-covered note (fixed regulatory wording).
describe('rendered dates (DS-03): no date prints as YYYY-MM-DD', () => {
  it('catches both old deadline forms', () => {
    expect(isoDatesIn('file by ~2027-09-01 (est. from shipment date)')).toEqual(['2027-09-01'])
    expect(isoDatesIn('est. date passed (~2026-06-01, from shipment date)')).toEqual(['2026-06-01'])
  })

  it('spares the display form and look-alikes', () => {
    expect(isoDatesIn('file by ~1 Sep 2027 (est. from shipment date) SB-1001 HS 72081000 ₹20,000 Download claim register (CSV) · 3')).toEqual([])
  })

  it('spares the not-covered note for its own text only', () => {
    expect(isoDatesIn(NOT_COVERED_NOTE)).toEqual([])
    expect(isoDatesIn(`${NOT_COVERED_NOTE} file by ~2027-09-01`)).toEqual(['2027-09-01'])
  })

  it('records exactly one exception, the not-covered note', () => {
    expect(RENDERED_ISO_DATE_EXCEPTIONS).toHaveLength(1)
    expect([...RENDERED_ISO_DATE_EXCEPTIONS]).toEqual([NOT_COVERED_NOTE])
  })

  it('does not glue the text of adjacent cells into one date', () => {
    const host = document.createElement('div')
    host.innerHTML = '<table><tr><td>2026</td><td>-09-01</td></tr></table>'
    expect(isoDatesIn(pageText(host))).toEqual([])
  })

  // Review WR-01: the pattern uses digit look-arounds, so a date glued to a letter or an
  // underscore is still a date, and a date next to another digit is not.
  it('catches a raw timestamp', () => {
    expect(isoDatesIn('created 2026-07-28T10:00:00Z')).toEqual(['2026-07-28'])
  })

  it('catches an underscore-joined date', () => {
    expect(isoDatesIn('due_2026-07-28')).toEqual(['2026-07-28'])
  })

  it('spares look-alikes with an extra digit', () => {
    expect(isoDatesIn('ref 12026-07-28 and 2026-07-289')).toEqual([])
  })

  it('reads the title, aria-label and aria-valuetext attributes', () => {
    const host = document.createElement('div')
    host.innerHTML =
      '<span title="due 2026-07-28">x</span>' +
      '<button aria-label="Pay by 2026-08-01">Pay</button>' +
      '<div role="progressbar" aria-valuetext="2026-09-01"></div>'
    expect(isoDatesIn(pageText(host))).toEqual(['2026-07-28', '2026-08-01', '2026-09-01'])
  })

  it('reads the root element\'s own title', () => {
    const host = document.createElement('div')
    host.setAttribute('title', 'checked 2026-10-01')
    host.textContent = 'plain text'
    expect(isoDatesIn(pageText(host))).toEqual(['2026-10-01'])
  })

  it('does not read an input value (a native date input holds YYYY-MM-DD)', () => {
    const host = document.createElement('div')
    host.innerHTML = '<input type="date" value="2026-07-28" aria-label="Shipment date">'
    expect(isoDatesIn(pageText(host))).toEqual([])
  })

  it('spares the not-covered note when it sits in a title attribute', () => {
    const host = document.createElement('div')
    const span = document.createElement('span')
    span.setAttribute('title', NOT_COVERED_NOTE)
    span.textContent = 'Not covered'
    host.appendChild(span)
    expect(isoDatesIn(pageText(host))).toEqual([])
  })
})
