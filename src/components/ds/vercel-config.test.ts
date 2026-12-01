import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Plan 02-09 task 3 (T-02-16, T-02-18): ?demo pages tell crawlers not to index
// them, and the same edit leaves the cron and the /cbam-check rewrite exactly as
// they were. A bad vercel.json edit would break the daily feed fetch or the
// public CBAM checker for every user.

const config = JSON.parse(readFileSync(resolve(__dirname, '..', '..', '..', 'vercel.json'), 'utf8')) as Record<string, unknown>

describe('vercel.json', () => {
  it('keeps the single cron exactly', () => {
    expect(config.crons).toEqual([{ path: '/api/cron/fetch-feeds', schedule: '0 2 * * *' }])
  })

  it('keeps the /cbam-check rewrite exactly, first', () => {
    const rewrites = config.rewrites as Array<{ source: string; destination: string }>
    expect(rewrites[0]).toEqual({ source: '/cbam-check', destination: '/?public=cbam' })
  })

  it('has exactly two rewrites: /cbam-check, then a fallback to /index.html', () => {
    const rewrites = config.rewrites as Array<{ source: string; destination: string }>
    expect(rewrites).toHaveLength(2)
    expect(rewrites[1].destination).toBe('/index.html')
  })

  it('the fallback matches screen paths and leaves /api alone', () => {
    const rewrites = config.rewrites as Array<{ source: string; destination: string }>
    const re = new RegExp('^' + rewrites[1].source + '$')
    for (const p of ['/shipments', '/shipments/abc', '/settings']) expect(re.test(p), p).toBe(true)
    expect(re.test('/api/cron/fetch-feeds')).toBe(false)
  })

  it('sends X-Robots-Tag noindex, nofollow for any request with the demo query key, and nothing else', () => {
    expect(config.headers).toEqual([
      {
        source: '/(.*)',
        has: [{ type: 'query', key: 'demo' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ])
  })

  it('has no other top-level key than crons, rewrites and headers', () => {
    expect(Object.keys(config).sort()).toEqual(['crons', 'headers', 'rewrites'])
  })
})

// Known limitation (f): the ?demo section 12 frame embeds ?demo=brc from the same
// origin. A header that forbids all framing (X-Frame-Options DENY, or a
// frame-ancestors 'none' policy) would blank that frame. SAMEORIGIN and 'self'
// still let a future anti-clickjacking header be added without breaking ?demo.
interface HeaderRule {
  source?: string
  headers?: { key: string; value: string }[]
}

function framingBlockers(cfg: { headers?: HeaderRule[] }): string[] {
  const found: string[] = []
  for (const rule of cfg.headers ?? []) {
    for (const h of rule.headers ?? []) {
      const key = h.key.toLowerCase()
      if (key === 'x-frame-options' && /^\s*deny\s*$/i.test(h.value)) found.push(`${rule.source}: X-Frame-Options ${h.value}`)
      if (key === 'content-security-policy' && /frame-ancestors[^;]*'none'/i.test(h.value)) found.push(`${rule.source}: ${h.value}`)
    }
  }
  return found
}

describe('vercel.json framing (known limitation f)', () => {
  it("sets no X-Frame-Options DENY and no frame-ancestors 'none': the ?demo section 12 frame needs same-origin framing", () => {
    expect(framingBlockers(config as { headers?: HeaderRule[] })).toEqual([])
  })

  it('the guard catches a blocking header and allows SAMEORIGIN and self (fixture)', () => {
    const rule = (key: string, value: string) => ({ headers: [{ source: '/(.*)', headers: [{ key, value }] }] })
    expect(framingBlockers(rule('X-Frame-Options', 'DENY'))).toHaveLength(1)
    expect(framingBlockers(rule('x-frame-options', 'deny'))).toHaveLength(1)
    expect(framingBlockers(rule('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'"))).toHaveLength(1)
    expect(framingBlockers(rule('X-Frame-Options', 'SAMEORIGIN'))).toEqual([])
    expect(framingBlockers(rule('Content-Security-Policy', "frame-ancestors 'self'"))).toEqual([])
  })
})

// D-13: the only links to a ?demo page are inside the preview itself. A link from
// the app, the landing page, the sitemap or the manifest would invite crawlers and
// customers to a page that holds fictional data.
const ROOT = resolve(__dirname, '..', '..', '..')
const LINK_TO_DEMO = /(href|to|src|url|path|action|location(\.href)?)\s*[=:]\s*[`'"][^`'"\n]*[?&]demo\b/

function filesUnder(dir: string, skip: (full: string) => boolean): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (skip(full)) continue
    if (statSync(full).isDirectory()) out.push(...filesUnder(full, skip))
    else out.push(full)
  }
  return out
}

describe('?demo is not linked from outside the preview', () => {
  const dsDir = resolve(__dirname)
  const sources = [
    ...filesUnder(resolve(ROOT, 'src'), full => full.startsWith(dsDir) || /node_modules/.test(full)),
    ...filesUnder(resolve(ROOT, 'public'), () => false),
    resolve(ROOT, 'index.html'),
  ].filter(f => /\.(ts|tsx|html|json|xml|txt|webmanifest)$/.test(f) && !/\.test\.(ts|tsx)$/.test(f))

  it('reads the app sources, public files and index.html', () => {
    const names = sources.map(f => f.split('\\').join('/'))
    expect(names.some(n => n.endsWith('/src/main.tsx'))).toBe(true)
    expect(names.some(n => n.endsWith('/public/manifest.json'))).toBe(true)
    expect(names.some(n => n.endsWith('/index.html'))).toBe(true)
  })

  it('has no href, route, url or location pointing at a ?demo page', () => {
    const offences = sources.filter(f => LINK_TO_DEMO.test(readFileSync(f, 'utf8'))).map(f => f.replace(ROOT, ''))
    expect(offences).toEqual([])
  })

  it('has no sitemap or robots file that mentions demo, and the manifest does not', () => {
    const skipDirs = ['node_modules', '.git', 'dist', '.planning', '.claude', 'supabase']
    const named = filesUnder(ROOT, full => skipDirs.includes(full.split('\\').join('/').split('/').pop() ?? '') || full.endsWith('.docx'))
      .filter(f => /(sitemap.*|robots\.txt|manifest\.json)$/i.test(f))
    for (const f of named) expect(readFileSync(f, 'utf8')).not.toMatch(/demo/i)
  })

  it('the scanner catches a link (fixture)', () => {
    expect(LINK_TO_DEMO.test("<a href=\"/?demo=brc\">Design preview</a>")).toBe(true)
    expect(LINK_TO_DEMO.test("window.location.href = '/?demo'")).toBe(true)
    expect(LINK_TO_DEMO.test("// Access at: http://localhost:5173/?demo=1")).toBe(false)
  })
})
