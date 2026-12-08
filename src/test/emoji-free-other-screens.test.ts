import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Guard for Release B-2 plan 02.1-07 (D-17, DS-04, D-12): the updates, home, CA, tracker
// and review screens carry no emoji, no flag emoji, no dingbat, and render no `.flag`
// value. A country is a grey CountryChip. One it() per file, named by file name, so a
// task can run its own rows with -t.
const ROOT = resolve(__dirname, '..', '..')

const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const FLAG_RENDER = /\.flag\b/

const TSX_FILES = [
  'src/components/views/Alerts.tsx',
  'src/components/views/Dashboard.tsx',
  'src/components/views/Checklist.tsx',
  'src/components/ca/CAHome.tsx',
  'src/components/ca/CaLinks.tsx',
  'src/components/views/IGSTTracker.tsx',
  'src/components/views/LicenseTracker.tsx',
  'src/components/views/ContractReview.tsx',
  'src/components/views/DocumentReview.tsx',
]
const DATA_FILES = ['src/lib/api.ts']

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

describe('emoji-free updates, home, CA, tracker and review screens', () => {
  it.each(TSX_FILES.map((f) => [f.split('/').pop() as string, f]))('%s has no emoji and no .flag render', (_name, file) => {
    expect(offences(file, [EMOJI, FLAG_RENDER])).toEqual([])
  })

  it.each(DATA_FILES.map((f) => [f.split('/').pop() as string, f]))('%s has no emoji', (_name, file) => {
    expect(offences(file, [EMOJI])).toEqual([])
  })

  it.each(['Dashboard.tsx', 'Checklist.tsx'].map((n) => [n, `src/components/views/${n}`]))(
    '%s hover handlers do not lift (no translateY) (D-01)',
    (_name, file) => {
      expect(offences(file, [/translateY/])).toEqual([])
    },
  )
})
