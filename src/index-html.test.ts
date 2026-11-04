import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Release B-2 (plan 02.1-01, D-17, D-10a/D-10b): the page loads IBM Plex Sans
// 400/600, Space Grotesk 400/600 and JetBrains Mono 400 only, and the browser
// chrome colours are no longer navy.
const html = readFileSync(resolve(__dirname, '..', 'index.html'), 'utf8')
const manifest = JSON.parse(
  readFileSync(resolve(__dirname, '..', 'public', 'manifest.json'), 'utf8'),
) as { theme_color: string; background_color: string }

function fontLinks(): string[] {
  return [...html.matchAll(/<link[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2[^"]*)"[^>]*>/g)].map(
    (m) => m[1],
  )
}

describe('index.html fonts', () => {
  it('has exactly one Google Fonts stylesheet link', () => {
    expect(fontLinks()).toHaveLength(1)
  })

  it('requests IBM Plex Sans 400/600, Space Grotesk 400/600 and JetBrains Mono 400', () => {
    const href = fontLinks()[0]
    expect(href).toContain('family=IBM+Plex+Sans:wght@400;600')
    expect(href).toContain('family=Space+Grotesk:wght@400;600')
    expect(href).toContain('family=JetBrains+Mono:wght@400')
    expect(href).toContain('display=swap')
  })

  it('requests no weight 300, 500 or 700', () => {
    const href = fontLinks()[0]
    const weights = [...href.matchAll(/wght@([0-9;]+)/g)].flatMap((m) => m[1].split(';'))
    expect(weights.length).toBeGreaterThan(0)
    for (const w of weights) expect(['400', '600']).toContain(w)
    expect(href).not.toMatch(/(300|500|700)/)
  })
})

describe('browser theme colours', () => {
  it('meta theme-color is white, not navy', () => {
    expect(html).toMatch(/<meta name="theme-color" content="#FFFFFF"\s*\/>/)
    expect(html).not.toContain('#1A2440')
  })

  it('manifest theme_color is white and background_color is the page colour', () => {
    expect(manifest.theme_color).toBe('#FFFFFF')
    expect(manifest.background_color).toBe('#FAFAF8')
  })
})
