import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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
