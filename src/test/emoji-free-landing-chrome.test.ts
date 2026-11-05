import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { colors } from '@theme/index'
import { ds } from '@theme/ds'
import { JargonTip } from '@/components/JargonTip'
import { ErrorBoundary } from '@/components/ErrorBoundary'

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

/** What the browser computes for a CSS value, so hex and rgb() forms compare equal. */
function normalise(prop: 'backgroundColor' | 'borderTopColor' | 'boxShadow', value: string): string {
  const probe = document.createElement('div')
  probe.style[prop] = value
  return probe.style[prop]
}

describe('JargonTip tooltip on the new tokens (D-08)', () => {
  it('is dark slate with white text, a 6px radius, the overlay shadow and a matching arrow', () => {
    render(createElement(JargonTip, { term: 'CBAM', definition: 'A fee on carbon-heavy imports' }))
    fireEvent.mouseEnter(screen.getByRole('definition'))
    const tip = screen.getByRole('tooltip')
    expect(tip.style.backgroundColor).toBe(normalise('backgroundColor', colors.primary))
    expect(tip.style.color).toBe(normalise('backgroundColor', colors.white))
    expect(tip.style.borderRadius).toBe(ds.radius.overlay)
    expect(tip.style.boxShadow).toBe(normalise('boxShadow', ds.shadow.overlay))
    const arrow = tip.querySelector('span') as HTMLElement
    expect(arrow.style.borderTopColor).toBe(normalise('borderTopColor', colors.primary))
  })
})

describe('ErrorBoundary on the new tokens (D-08)', () => {
  it('draws the reload button in teal (colors.accent)', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Boom(): never {
      throw new Error('boom')
    }
    render(createElement(ErrorBoundary, { label: 'test view', children: createElement(Boom) }))
    const button = screen.getByRole('button', { name: 'Try again' })
    expect(button.style.backgroundColor).toBe(normalise('backgroundColor', colors.accent))
    spy.mockRestore()
  })
})
