import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ds, dsCssVars } from '@theme/ds'

// jsdom cannot evaluate a media query cascade, so this checks the CSS text
// (same approach as src/index.css.test.ts). The ds.css file ships only in the
// lazy preview chunk; every selector starts with .ds- so it cannot restyle a
// live screen (D-16, DS-05, DS-08).
const raw = readFileSync(resolve(__dirname, 'ds.css'), 'utf8')
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '')

interface Rule {
  selectors: string[]
  body: string
  media: string | null
}

interface Parsed {
  rules: Rule[]
  keyframes: string[]
  mediaBlocks: Array<{ prelude: string; text: string }>
}

function parse(text: string, media: string | null, out: Parsed): void {
  let i = 0
  while (i < text.length) {
    const open = text.indexOf('{', i)
    if (open === -1) break
    const prelude = text.slice(i, open).trim()
    let depth = 1
    let j = open + 1
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth++
      else if (text[j] === '}') depth--
      j++
    }
    const body = text.slice(open + 1, j - 1)
    if (prelude.startsWith('@media')) {
      out.mediaBlocks.push({ prelude, text: body })
      parse(body, prelude, out)
    } else if (prelude.startsWith('@keyframes')) {
      out.keyframes.push(prelude.replace('@keyframes', '').trim())
    } else if (prelude.startsWith('@')) {
      throw new Error(`Unexpected at-rule in ds.css: ${prelude}`)
    } else {
      out.rules.push({
        selectors: prelude.split(',').map(s => s.trim()).filter(Boolean),
        body,
        media,
      })
    }
    i = j
  }
}

const parsed: Parsed = { rules: [], keyframes: [], mediaBlocks: [] }
parse(css, null, parsed)

const PHONE = '@media (max-width: 640px)'
const TABLET = '@media (max-width: 1023px)'
const REDUCED = '@media (prefers-reduced-motion: reduce)'

function rule(selector: string, media: string | null = null): string {
  const found = parsed.rules.filter(r => r.media === media && r.selectors.includes(selector))
  expect(found.length, `${selector} rule${media ? ` inside ${media}` : ''}`).toBeGreaterThan(0)
  return found.map(r => r.body).join('\n')
}

describe('ds.css namespacing (T-02-02)', () => {
  it('parsed some rules', () => {
    expect(parsed.rules.length).toBeGreaterThan(25)
  })

  it('every selector starts with .ds-', () => {
    const bad = parsed.rules.flatMap(r => r.selectors).filter(s => !s.startsWith('.ds-'))
    expect(bad).toEqual([])
  })

  it('every keyframes name starts with ds-', () => {
    expect(parsed.keyframes.length).toBeGreaterThan(0)
    expect(parsed.keyframes.filter(k => !k.startsWith('ds-'))).toEqual([])
  })

  it('has no !important, no hex literal and no url()', () => {
    expect(css).not.toMatch(/!important/)
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/url\(/)
  })

  it('has no gradient, blur or backdrop-filter', () => {
    expect(css).not.toMatch(/gradient|backdrop-filter|blur\(/)
  })

  it('every var(--ds-*) it reads is defined by dsCssVars or by the file itself', () => {
    const vars = dsCssVars as Record<string, string>
    const used = new Set([...css.matchAll(/var\((--ds-[a-z0-9-]+)/g)].map(m => m[1]))
    const definedHere = new Set([...css.matchAll(/(--ds-[a-z0-9-]+)\s*:/g)].map(m => m[1]))
    const missing = [...used].filter(v => !(v in vars) && !definedHere.has(v))
    expect(missing).toEqual([])
  })
})

describe('fonts (D-10a, D-10b)', () => {
  it('.ds-root sets the UI font, body size and text colour', () => {
    const body = rule('.ds-root')
    expect(body).toMatch(/font-family:\s*var\(--ds-font-ui\)/)
    expect(body).toMatch(/--ds-fs-body:\s*14px/)
    expect(body).toMatch(/font-size:\s*var\(--ds-fs-body\)/)
    expect(body).toMatch(/line-height:\s*1\.5/)
  })

  it('.ds-num is Space Grotesk, tabular and never wraps', () => {
    const body = rule('.ds-num')
    expect(body).toMatch(/font-family:\s*var\(--ds-font-num\)/)
    expect(body).toMatch(/font-variant-numeric:\s*tabular-nums/)
    expect(body).toMatch(/white-space:\s*nowrap/)
  })

  it('.ds-id truncates a long id with an ellipsis', () => {
    const body = rule('.ds-id')
    expect(body).toMatch(/font-family:\s*var\(--ds-font-num\)/)
    expect(body).toMatch(/text-overflow:\s*ellipsis/)
    expect(body).toMatch(/overflow:\s*hidden/)
    expect(body).toMatch(/max-width:\s*100%/)
  })

  it('JetBrains Mono is not named in the CSS', () => {
    expect(css).not.toMatch(/JetBrains/)
  })
})

describe('focus and form accent', () => {
  it('draws a 2px accent focus ring offset by 2px', () => {
    const body = rule('.ds-root :focus-visible')
    expect(body).toMatch(/outline:\s*2px solid var\(--ds-accent\)/)
    expect(body).toMatch(/outline-offset:\s*2px/)
  })

  it('tints checkbox, radio and range with the accent', () => {
    for (const type of ['checkbox', 'radio', 'range']) {
      expect(rule(`.ds-root input[type=${type}]`)).toMatch(/accent-color:\s*var\(--ds-accent\)/)
    }
  })
})

describe('page width and padding (DS-05, EP-14)', () => {
  it('.ds-page is 1200px wide with 32px padding', () => {
    const body = rule('.ds-page')
    expect(body).toMatch(/max-width:\s*1200px/)
    expect(body).toMatch(/padding:\s*32px/)
    expect(body).toMatch(/box-sizing:\s*border-box/)
  })

  it('padding is 24px at 1023px and under', () => {
    expect(rule('.ds-page', TABLET)).toMatch(/padding:\s*24px/)
  })

  it('padding is 16px at 640px and under', () => {
    expect(rule('.ds-page', PHONE)).toMatch(/padding:\s*16px/)
  })

  it('the 1023px block comes before the 640px block so the phone rule wins', () => {
    expect(css.indexOf(TABLET)).toBeGreaterThan(-1)
    expect(css.indexOf(TABLET)).toBeLessThan(css.indexOf(PHONE))
  })
})

describe('the 640px phone block (DS-08)', () => {
  const blocks = parsed.mediaBlocks.filter(b => b.prelude === PHONE)

  it('exists exactly once and holds no nested at-rule', () => {
    expect(blocks).toHaveLength(1)
    expect(blocks[0].text).not.toMatch(/@/)
  })

  it('raises the body size to 16px', () => {
    expect(rule('.ds-root', PHONE)).toMatch(/--ds-fs-body:\s*16px/)
  })

  it('shows stats two by two', () => {
    expect(rule('.ds-stats', PHONE)).toMatch(/grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/)
  })

  it('stat cells use 12px padding so the longest crore figure fits (Pitfall 8)', () => {
    expect(rule('.ds-stats__cell', PHONE)).toMatch(/padding:\s*12px/)
  })

  it('gives buttons, controls and tap targets 44px min-height and min-width without !important', () => {
    const hit = parsed.rules.find(
      r => r.media === PHONE
        && r.selectors.includes('.ds-btn')
        && r.selectors.includes('.ds-control')
        && r.selectors.includes('.ds-tap'),
    )
    expect(hit, 'one phone rule naming .ds-btn, .ds-control and .ds-tap').toBeDefined()
    const body = (hit as Rule).body
    expect(body).toMatch(/min-height:\s*44px/)
    expect(body).toMatch(/min-width:\s*44px/)
    expect(body).not.toMatch(/!important/)
  })

  it('also lifts the small and large button sizes, which are more specific than .ds-btn', () => {
    const hit = parsed.rules.find(
      r => r.media === PHONE
        && r.selectors.includes('.ds-btn[data-size=sm]')
        && r.selectors.includes('.ds-btn[data-size=lg]'),
    )
    expect(hit, 'phone rule naming the data-size selectors').toBeDefined()
    expect((hit as Rule).body).toMatch(/min-height:\s*44px/)
  })

  it('makes the page-header action and its button full width', () => {
    expect(rule('.ds-page-header__action', PHONE)).toMatch(/width:\s*100%/)
    expect(rule('.ds-page-header__action .ds-btn', PHONE)).toMatch(/width:\s*100%/)
  })

  it('turns dialogs and form panels into fixed full-height sheets with a sticky footer', () => {
    const hit = parsed.rules.find(
      r => r.media === PHONE && r.selectors.includes('.ds-dialog') && r.selectors.includes('.ds-form-panel'),
    )
    expect(hit, 'sheet rule').toBeDefined()
    expect((hit as Rule).body).toMatch(/position:\s*fixed/)
    expect((hit as Rule).body).toMatch(/height:\s*100(dvh|vh|%)/)
    const footer = parsed.rules.find(
      r => r.media === PHONE && r.selectors.includes('.ds-dialog__footer') && r.selectors.includes('.ds-form-panel__footer'),
    )
    expect(footer, 'footer rule').toBeDefined()
    expect((footer as Rule).body).toMatch(/position:\s*sticky/)
  })
})

describe('form panel (UI-SPEC E3)', () => {
  it('is a 1px bordered, 4px radius panel with 24px padding and 24px below it on desktop', () => {
    const body = rule('.ds-form-panel')
    expect(body).toMatch(/padding:\s*24px/)
    expect(body).toMatch(/margin-bottom:\s*24px/)
    expect(body).toMatch(/border:\s*1px solid var\(--ds-divider\)/)
    expect(body).toMatch(/border-radius:\s*4px/)
  })

  it('owns its padding on a phone, so the sticky footer carries the bottom edge', () => {
    const hit = parsed.rules.find(
      r => r.media === PHONE && r.selectors.includes('.ds-form-panel') && /padding:\s*16px 16px 0/.test(r.body),
    )
    expect(hit, 'phone padding rule for the form panel').toBeDefined()
    expect(rule('.ds-form-panel__footer', PHONE)).toMatch(/margin-top:\s*auto/)
  })
})

describe('stat strip (DS-05)', () => {
  it('is four equal columns with a 1px divider outline and a 4px radius', () => {
    const body = rule('.ds-stats')
    expect(body).toMatch(/display:\s*grid/)
    expect(body).toMatch(/grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/)
    expect(body).toMatch(/1px solid var\(--ds-divider\)/)
    expect(body).toMatch(/border-radius:\s*4px/)
  })

  it('separates cells by 1px dividers', () => {
    expect(rule('.ds-stats__cell')).toMatch(/var\(--ds-divider\)/)
  })
})

describe('buttons and controls', () => {
  it('.ds-btn is 36px, centred, with an 8px gap; sm is 32px and lg 44px', () => {
    const body = rule('.ds-btn')
    expect(body).toMatch(/min-height:\s*36px/)
    expect(body).toMatch(/display:\s*inline-flex/)
    expect(body).toMatch(/align-items:\s*center/)
    expect(body).toMatch(/justify-content:\s*center/)
    expect(body).toMatch(/gap:\s*8px/)
    expect(rule('.ds-btn[data-size=sm]')).toMatch(/min-height:\s*32px/)
    expect(rule('.ds-btn[data-size=lg]')).toMatch(/min-height:\s*44px/)
  })

  it('hover and active colours are skipped when the button is disabled or aria-disabled', () => {
    const hovers = parsed.rules.flatMap(r => r.selectors).filter(s => s.includes('.ds-btn') && /:(hover|active)/.test(s))
    expect(hovers.length).toBeGreaterThanOrEqual(4)
    for (const s of hovers) {
      expect(s, s).toMatch(/:not\(:disabled\)/)
      expect(s, s).toMatch(/:not\(\[aria-disabled=true\]\)/)
    }
  })

  // The ds Button paints its fill as an inline backgroundColor, which beats a stylesheet
  // `background` on :hover. So the hover and pressed colour is painted on a ::before overlay
  // that sits above the button's own fill (z-index -1 inside an isolated stacking context),
  // with no !important, no gradient and no shadow (02.4-02).
  describe('hover and pressed colours show over the inline fill', () => {
    const GUARDS = ':not(:disabled):not([aria-disabled=true])'
    const COLOURS: Array<[string, string, string]> = [
      ['primary', '--ds-accent-hover', '--ds-accent-pressed'],
      ['secondary', '--ds-surface-muted', '--ds-divider'],
      ['ghost', '--ds-surface-muted', '--ds-divider'],
      // The plan adds one colour only, so danger keeps the hover colour while pressed.
      ['danger', '--ds-destructive-hover', '--ds-destructive-hover'],
    ]

    it.each(COLOURS)('%s has a guarded hover rule and a guarded pressed rule on the overlay', (variant, hover, pressed) => {
      const sel = (state: string) => `.ds-btn[data-variant=${variant}]:${state}${GUARDS}::before`
      const hoverBody = rule(sel('hover'))
      const pressedBody = rule(sel('active'))
      expect(hoverBody).toMatch(new RegExp(String.raw`background:\s*var\(${hover}\)`))
      expect(pressedBody).toMatch(new RegExp(String.raw`background:\s*var\(${pressed}\)`))
    })

    it('the overlay fills the button, sits under its content and follows its corners', () => {
      const selectors = [...new Set(parsed.rules.flatMap(r => r.selectors).filter(x => x.endsWith('::before') && x.includes('.ds-btn')))]
      expect(selectors.length).toBe(8)
      const shared = parsed.rules.find(r => r.selectors.length === 8 && r.selectors.every(x => selectors.includes(x)))
      expect(shared, 'one shared layout rule for the overlay').toBeDefined()
      const body = (shared as Rule).body
      expect(body).toMatch(/content:\s*''/)
      expect(body).toMatch(/position:\s*absolute/)
      expect(body).toMatch(/inset:\s*0/)
      expect(body).toMatch(/z-index:\s*-1/)
      expect(body).toMatch(/border-radius:\s*inherit/)
      expect(body).toMatch(/pointer-events:\s*none/)
      const base = rule('.ds-btn')
      expect(base).toMatch(/position:\s*relative/)
      expect(base).toMatch(/isolation:\s*isolate/)
    })

    it('every overlay selector carries both inactive guards', () => {
      const selectors = parsed.rules.flatMap(r => r.selectors).filter(x => x.includes('.ds-btn') && x.endsWith('::before'))
      expect(selectors.length).toBeGreaterThan(0)
      for (const x of selectors) {
        expect(x, x).toMatch(/:not\(:disabled\)/)
        expect(x, x).toMatch(/:not\(\[aria-disabled=true\]\)/)
      }
    })

    it('exposes the danger hover colour as a ds custom property from the token', () => {
      expect(ds.colors.destructiveHover).toBe('#991B1B')
      expect((dsCssVars as Record<string, string>)['--ds-destructive-hover']).toBe(ds.colors.destructiveHover)
    })
  })

  it('uses the accent hover and pressed colours for primary', () => {
    expect(css).toMatch(/var\(--ds-accent-hover\)/)
    expect(css).toMatch(/var\(--ds-accent-pressed\)/)
  })

  it('rules have no transform and no transition on transform (only the spinner keyframes rotate)', () => {
    const ruleText = parsed.rules.map(r => r.body).join(' ')
    expect(ruleText).not.toMatch(/transform\s*:/)
    expect(css).not.toMatch(/transition[^;]*transform/)
  })

  it('.ds-control is 36px high at the body size', () => {
    const body = rule('.ds-control')
    expect(body).toMatch(/min-height:\s*36px/)
    expect(body).toMatch(/font-size:\s*var\(--ds-fs-body\)/)
  })
})

describe('tables, lists, chips', () => {
  it('table wrapper scrolls sideways with touch momentum', () => {
    const body = rule('.ds-table-wrap')
    expect(body).toMatch(/overflow-x:\s*auto/)
    expect(body).toMatch(/-webkit-overflow-scrolling:\s*touch/)
  })

  it('table rows highlight on hover with the muted surface', () => {
    const hit = parsed.rules.find(r => r.selectors.some(s => s.startsWith('.ds-table') && s.includes(':hover')))
    expect(hit).toBeDefined()
    expect((hit as Rule).body).toMatch(/background:\s*var\(--ds-surface-muted\)/)
  })

  it('record list is a flex column with 8px gap and no bullets', () => {
    const body = rule('.ds-record-list')
    expect(body).toMatch(/display:\s*flex/)
    expect(body).toMatch(/flex-direction:\s*column/)
    expect(body).toMatch(/gap:\s*8px/)
    expect(body).toMatch(/list-style:\s*none/)
  })

  it('chips and badges are 20px high and never wrap', () => {
    for (const sel of ['.ds-chip', '.ds-badge']) {
      const hit = parsed.rules.find(r => r.media === null && r.selectors.includes(sel))
      expect(hit, sel).toBeDefined()
      const body = (hit as Rule).body
      expect(body).toMatch(/height:\s*20px/)
      expect(body).toMatch(/display:\s*inline-flex/)
      expect(body).toMatch(/white-space:\s*nowrap/)
      expect(body).toMatch(/box-sizing:\s*border-box/)
    }
  })

  it('a wrapping badge may grow in height and break lines (a sentence badge on a phone)', () => {
    const body = rule('.ds-badge[data-wrap="true"]')
    expect(body).toMatch(/height:\s*auto/)
    expect(body).toMatch(/min-height:\s*20px/)
    expect(body).toMatch(/white-space:\s*normal/)
  })
})

describe('sidebar item (EP-01)', () => {
  it('is 44px high', () => {
    expect(rule('.ds-nav-item')).toMatch(/min-height:\s*44px/)
  })

  it('starts transparent so the button default grey never shows and hover can paint over it', () => {
    expect(rule('.ds-nav-item')).toMatch(/background:\s*transparent/)
  })

  it('the active item keeps the lighter background on hover', () => {
    expect(rule('.ds-nav-item[aria-current=page]:hover')).toMatch(/background:\s*var\(--ds-nav-active-hover\)/)
  })
})

describe('motion', () => {
  it('skeleton pulses and the spinner spins, each with its own keyframes', () => {
    expect(rule('.ds-skeleton')).toMatch(/animation:\s*ds-pulse 1\.5s ease-in-out infinite/)
    expect(rule('.ds-spin')).toMatch(/animation:\s*ds-spin 1s linear infinite/)
    expect(parsed.keyframes).toEqual(expect.arrayContaining(['ds-pulse', 'ds-spin']))
  })

  it('both stop under prefers-reduced-motion', () => {
    expect(rule('.ds-skeleton', REDUCED)).toMatch(/animation:\s*none/)
    expect(rule('.ds-spin', REDUCED)).toMatch(/animation:\s*none/)
  })
})

describe('overlay base rules', () => {
  it('dialog has a 6px radius and the overlay shadow variable', () => {
    const body = rule('.ds-dialog')
    expect(body).toMatch(/border-radius:\s*6px/)
    expect(body).toMatch(/box-shadow:\s*var\(--ds-shadow-overlay\)/)
  })

  it('the phone sheet has square corners and no shadow (IN-04)', () => {
    const body = rule('.ds-dialog', PHONE)
    expect(body).toMatch(/border-radius:\s*0/)
    expect(body).toMatch(/box-shadow:\s*none/)
  })

  it('has a visually-hidden helper using the clip pattern', () => {
    const body = rule('.ds-visually-hidden')
    expect(body).toMatch(/position:\s*absolute/)
    expect(body).toMatch(/clip(-path)?:/)
  })
})
