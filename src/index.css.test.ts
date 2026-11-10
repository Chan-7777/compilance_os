import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

// jsdom cannot evaluate a media query cascade, so this checks the CSS text.
// Button (src/components/Button.tsx) sets an inline min-height (36px for sm).
// An inline style beats any normal class rule, so .tap-44 only wins on phones
// if its min-height and min-width are !important. Live check on A-7 measured
// 36px tall tap-44 Buttons before this was fixed.
const css = readFileSync(resolve(__dirname, 'index.css'), 'utf8')

function tap44Rule(): string {
  const media = css.match(/@media \(max-width: 640px\)\s*\{[^@]*?\.tap-44\s*\{([^}]*)\}/)
  expect(media, '.tap-44 rule inside the 640px media query').not.toBeNull()
  return (media as RegExpMatchArray)[1]
}

describe('.tap-44 phone tap target', () => {
  it('forces a 44px min-height that beats the inline min-height on Button', () => {
    expect(tap44Rule()).toMatch(/min-height:\s*44px\s*!important/)
  })

  it('forces a 44px min-width the same way', () => {
    expect(tap44Rule()).toMatch(/min-width:\s*44px\s*!important/)
  })
})

// Release B-2 (plan 02.1-01, D-17): the global stylesheet holds no hex literal.
// Colours come from the --ds-* custom properties that applyDsRoot sets on <html>
// at startup (plan 02.1-14), so ds.ts stays the single source of colour values.
function block(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))
  expect(m, `${selector} rule`).not.toBeNull()
  return (m as RegExpMatchArray)[1]
}

describe('index.css on design-system variables (B-2)', () => {
  it('holds no hex literal', () => {
    expect(css.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull()
  })

  it(':root font starts with the ds UI font variable, keeps the 16px base and font-synthesis none', () => {
    const root = block(':root')
    expect(root).toMatch(/font-family:\s*var\(--ds-font-ui,\s*'IBM Plex Sans'/)
    expect(root).toMatch(/font-size:\s*16px/)
    expect(root).toMatch(/font-synthesis:\s*none/)
  })

  it('body reads page and text colours from variables', () => {
    const body = block('body')
    expect(body).toMatch(/background-color:\s*var\(--ds-page\)/)
    expect(body).toMatch(/color:\s*var\(--ds-text\)/)
  })

  it('links and the three focus-visible outlines use the accent', () => {
    expect(block('a')).toMatch(/color:\s*var\(--ds-accent\)/)
    expect(block('button:focus-visible')).toMatch(/outline:\s*2px solid var\(--ds-accent\)/)
    const inputs = css.match(
      /input:focus-visible, select:focus-visible, textarea:focus-visible\s*\{([^}]*)\}/,
    )
    expect(inputs).not.toBeNull()
    expect((inputs as RegExpMatchArray)[1]).toMatch(/outline:\s*2px solid var\(--ds-accent\)/)
    // One rule for the button, one shared rule for input, select and textarea.
    expect(css.match(/outline:\s*2px solid var\(--ds-accent\)/g)?.length).toBe(2)
  })

  it('code uses the JetBrains Mono stack', () => {
    expect(block('code')).toMatch(/font-family:\s*'JetBrains Mono'/)
  })

  it('JargonTip popup uses design-system variables, 6px radius and the overlay shadow', () => {
    const popup = block('.jargon-tip__popup')
    expect(popup).toMatch(/background:\s*var\(--ds-text\)/)
    expect(popup).toMatch(/color:\s*var\(--ds-surface\)/)
    expect(popup).toMatch(/border-radius:\s*6px/)
    expect(popup).toMatch(/box-shadow:\s*var\(--ds-shadow-overlay\)/)
    expect(block('.jargon-tip__trigger')).toMatch(/font-weight:\s*600/)
  })

  it('scrollbar and selection read variables', () => {
    expect(block('::-webkit-scrollbar-track')).toMatch(/var\(--ds-page\)/)
    expect(block('::-webkit-scrollbar-thumb')).toMatch(/var\(--ds-divider\)/)
    expect(block('::-webkit-scrollbar-thumb:hover')).toMatch(/var\(--ds-divider-strong\)/)
    expect(block('::selection')).toMatch(/var\(--ds-/)
  })

  // 02.2-09 (review IN-09): every tracker moved to the ds StatStrip, so the old four-card
  // stats rule is gone and nothing in src may name its class again.
  it('the old four-card stats rule is gone and no src file names its class', () => {
    const name = 'stats' + '-4'
    expect(css).not.toContain(name)
    const used: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (entry.name !== 'test' && entry.name !== '__snapshots__') walk(full)
        } else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
          if (readFileSync(full, 'utf8').includes(name)) used.push(full)
        }
      }
    }
    walk(__dirname)
    expect(used).toEqual([])
  })

  it('keeps the .tap-44 and .table-wrap rules that other screens still use', () => {
    expect(tap44Rule()).toMatch(/min-height:\s*44px/)
    expect(block('.table-wrap')).toMatch(/overflow-x:\s*auto/)
  })
})
