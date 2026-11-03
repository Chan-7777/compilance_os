import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Plan 02-09 task 3 (T-02-16, T-02-18): ?demo pages tell crawlers not to index
// them, and the same edit leaves the cron and the /cbam-check rewrite exactly as
// they were. A bad vercel.json edit would break the daily feed fetch or the
// public CBAM checker for every user.

const config = JSON.parse(readFileSync(resolve(__dirname, '..', '..', '..', 'vercel.json'), 'utf8')) as Record<string, unknown>

describe('vercel.json', () => {
  it('keeps the single cron exactly', () => {
    expect(config.crons).toEqual([{ path: '/api/cron/fetch-feeds', schedule: '0 2 * * *' }])
  })

  it('keeps the single /cbam-check rewrite exactly', () => {
    expect(config.rewrites).toEqual([{ source: '/cbam-check', destination: '/?public=cbam' }])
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
