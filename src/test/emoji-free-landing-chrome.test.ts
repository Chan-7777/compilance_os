import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Guard for Release B-2 plan 02.1-13 (D-17, DS-04, D-20): the landing page, Invoices,
// JargonTip and ErrorBoundary carry no emoji, no flag emoji, no dingbat and render no
// `.flag` value. One it() per file, named by file name, so a task can run its own rows
// with -t.
const ROOT = resolve(__dirname, '..', '..')

const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
const FLAG_RENDER = /\.flag\b/

const FILES = [
  'src/components/LandingPage.tsx',
  'src/components/views/Invoices.tsx',
  'src/components/JargonTip.tsx',
  'src/components/ErrorBoundary.tsx',
]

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

describe('emoji-free landing page and shared chrome', () => {
  it.each(FILES.map((f) => [f.split('/').pop() as string, f]))('%s has no emoji and no .flag render', (_name, file) => {
    expect(offences(file, [EMOJI, FLAG_RENDER])).toEqual([])
  })
})
