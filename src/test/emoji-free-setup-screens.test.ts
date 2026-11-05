import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Guard for Release B-2 plan 02.1-06 (D-17, DS-04, D-12): the setup, pipeline and
// checks screens carry no emoji, no flag emoji and render no `.flag` value. A country
// is a grey CountryChip. One it() per file, named by file name, so a task can run
// its own rows with -t.
const ROOT = resolve(__dirname, '..', '..')

const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const FLAG_RENDER = /\.flag\b/

const SCREEN_FILES = [
  'src/components/views/Settings.tsx',
  'src/components/Onboarding.tsx',
  'src/components/ProblemSelector.tsx',
  'src/components/views/LabelValidator.tsx',
  'src/components/views/Shipments.tsx',
  'src/components/views/EUCompliance.tsx',
  'src/components/views/FTASchemes.tsx',
  'src/components/views/RiskAnalysis.tsx',
]
const DATA_FILES = ['src/data/products.ts']

function offences(file: string, rules: RegExp[]): string[] {
  const lines = readFileSync(join(ROOT, file), 'utf8').split(/\r?\n/)
  const out: string[] = []
  lines.forEach((text, i) => {
    for (const rule of rules) {
      if (rule.test(text)) out.push(`${file}:${i + 1}: ${text.trim().slice(0, 100)}`)
    }
  })
  return out
}

describe('emoji-free setup, pipeline and checks screens', () => {
  it.each(SCREEN_FILES.map((f) => [f.split('/').pop() as string, f]))('%s has no emoji and no .flag render', (_name, file) => {
    expect(offences(file, [EMOJI, FLAG_RENDER])).toEqual([])
  })

  it.each(['Settings.tsx', 'ProblemSelector.tsx', 'LabelValidator.tsx', 'Shipments.tsx'].map((n) => [n, `src/components/${n === 'ProblemSelector.tsx' ? '' : 'views/'}${n}`]))(
    '%s renders no product icon (.icon)',
    (_name, file) => {
      expect(offences(file, [/\.icon\b/])).toEqual([])
    },
  )

  it('ProblemSelector.tsx cards do not lift or gain a shadow on hover (D-01)', () => {
    expect(offences('src/components/ProblemSelector.tsx', [/translateY/, /style\.boxShadow/, /style\.transform/])).toEqual([])
  })

  it.each(DATA_FILES.map((f) => [f.split('/').pop() as string, f]))('%s has no emoji', (_name, file) => {
    expect(offences(file, [EMOJI])).toEqual([])
  })
})
