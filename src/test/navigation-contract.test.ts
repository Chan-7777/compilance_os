import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PAGE_TITLES } from '@/components/page-titles'
import { NAV_ICONS } from '@/components/ds/icon-map'
import { navViewsInOrder } from '@/components/nav-config'
import { FEATURE_ACCESS } from '@/lib/feature-access'
import { VIEW_PATHS } from '@/lib/routes'

// Phase 3 contract (NAV-01 to NAV-06). A view needs one URL, one place in the sidebar, an icon,
// a title and a plan rule; the typed records fail to compile and this test fails by name when
// any of the five lists disagree. Each case names the requirement it protects.

const ROOT = resolve(__dirname, '..', '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')
const sorted = (xs: Iterable<string>) => [...xs].sort()

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [full] : []
  })
}

describe('navigation contract', () => {
  it('NAV-05: URLs, titles, icons, the navigation list and the plan map hold the same 19 views', () => {
    const views = sorted(Object.keys(PAGE_TITLES))
    expect(views).toHaveLength(19)
    expect(sorted(Object.keys(VIEW_PATHS))).toEqual(views)
    expect(sorted(Object.keys(NAV_ICONS).filter((k) => k !== 'logout'))).toEqual(views)
    expect(sorted(navViewsInOrder())).toEqual(views)
    expect(sorted(Object.keys(FEATURE_ACCESS).filter((k) => k !== 'public-cbam-checker' && k !== 'notifications'))).toEqual(views)
  })

  it('NAV-06: Regulatory Updates, Trade Deals, RoDTEP, the public checker and Notifications are open to every plan', () => {
    for (const key of ['alerts', 'fta', 'rodtep', 'public-cbam-checker', 'notifications'] as const) {
      expect(FEATURE_ACCESS[key].requires, key).toBe('every-plan')
    }
  })

  it('NAV-01: App.tsx holds no view-state hook, no per-screen paywall helper and no plan-name test for CA', () => {
    const app = read('src/App.tsx').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')
    expect(app).not.toMatch(/useState<ViewType/)
    expect(app).not.toMatch(/const gate = /)
    expect(app).not.toMatch(/\bisPaid\b|\bblockedFeature\b/)
    expect(app).not.toMatch(/plan\s*===\s*['"](ca|accountant)/i)
  })

  it('NAV-02: no non-test file under src assigns the URL hash', () => {
    const offenders = sourceFiles(join(ROOT, 'src')).filter((f) => /location\.hash\s*=[^=]/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('NAV-04: the Onboarding role list has no importer card', () => {
    const onboarding = read('src/components/Onboarding.tsx')
    expect(onboarding).not.toMatch(/id:\s*['"]importer['"]/)
  })

  it('NAV-02: vercel.json has the deep-link fallback after the /cbam-check rewrite', () => {
    const rewrites = JSON.parse(read('vercel.json')).rewrites as { source: string }[]
    const cbam = rewrites.findIndex((r) => r.source === '/cbam-check')
    const fallback = rewrites.findIndex((r) => r.source.startsWith('/((?!api/)'))
    expect(cbam).toBeGreaterThanOrEqual(0)
    expect(fallback).toBeGreaterThan(cbam)
  })
})
