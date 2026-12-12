import { describe, it, expect } from 'vitest'
import { VIEW_PATHS, HOME_PATH, pathFor, toolPath, viewForPath, isPublicLocation, clientPath, clientPathParts } from './routes'
import type { ViewType } from '@/types'

const VIEWS = Object.keys(VIEW_PATHS) as ViewType[]

describe('routes', () => {
  it('has a flat path for each of the 19 views', () => {
    expect(VIEWS).toHaveLength(19)
    for (const view of VIEWS) {
      const p = VIEW_PATHS[view]
      expect(p.startsWith('/')).toBe(true)
      expect(p.indexOf('/', 1)).toBe(-1)
    }
  })

  it('has unique paths', () => {
    expect(new Set(Object.values(VIEW_PATHS)).size).toBe(VIEWS.length)
  })

  it('round-trips pathFor through viewForPath', () => {
    for (const view of VIEWS) expect(viewForPath(pathFor(view))).toBe(view)
  })

  it('HOME_PATH is the dashboard path', () => {
    expect(HOME_PATH).toBe(VIEW_PATHS.dashboard)
  })

  it('ignores case, trailing slash, query and hash', () => {
    expect(viewForPath('/RISK')).toBe('risk')
    expect(viewForPath('/risk/')).toBe('risk')
    expect(viewForPath('/risk?x=1')).toBe('risk')
    expect(viewForPath('/risk#top')).toBe('risk')
  })

  it('returns null for the root and unknown paths', () => {
    expect(viewForPath('/')).toBeNull()
    expect(viewForPath('/nowhere')).toBeNull()
  })

  it('allows a nested path only under shipments', () => {
    expect(viewForPath('/shipments/abc-123')).toBe('shipments')
    expect(viewForPath('/invoices/abc')).toBeNull()
  })

  it('VIEW_PATHS is exhaustive over ViewType (compile-time)', () => {
    const check: Record<ViewType, string> = VIEW_PATHS
    expect(check).toBe(VIEW_PATHS)
  })
})

describe('isPublicLocation', () => {
  it('is true for /cbam-check, with or without a trailing slash', () => {
    expect(isPublicLocation('/cbam-check', '')).toBe(true)
    expect(isPublicLocation('/cbam-check/', '')).toBe(true)
  })

  it('is true for any path with public=cbam', () => {
    expect(isPublicLocation('/', '?public=cbam')).toBe(true)
    expect(isPublicLocation('/dashboard', '?x=1&public=cbam')).toBe(true)
  })

  it('is false for the root, screens and other public values', () => {
    expect(isPublicLocation('/', '')).toBe(false)
    expect(isPublicLocation('/dashboard', '')).toBe(false)
    expect(isPublicLocation('/', '?public=other')).toBe(false)
  })
})

describe('client view addresses (06-06)', () => {
  it('resolves client sub-paths to the CA view and parses them', () => {
    for (const p of ['/ca-dashboard/c1', '/ca-dashboard/c1/shipments', '/ca-dashboard/c1/shipments/s1']) {
      expect(viewForPath(p)).toBe('ca-dashboard')
    }
    expect(clientPathParts('/ca-dashboard')).toBeNull()
    expect(clientPathParts('/ca-dashboard/c1')).toEqual({ clientId: 'c1', screen: 'dashboard', shipmentId: null })
    expect(clientPathParts('/ca-dashboard/c1/shipments/s1')).toEqual({ clientId: 'c1', screen: 'shipments', shipmentId: 's1' })
    expect(clientPathParts('/ca-dashboard/c1/settings')?.screen).toBeNull()
    expect(clientPathParts('/ca-dashboard/c1/masters')?.screen).toBeNull()
    expect(clientPath('c1', 'dashboard')).toBe('/ca-dashboard/c1')
    expect(clientPath('c1', 'shipments', 's1')).toBe('/ca-dashboard/c1/shipments/s1')
  })
})

describe('isInviteLocation', () => {
  it('matches /invite only, and it is not a public page', async () => {
    const { isInviteLocation } = await import('./routes')
    expect(isInviteLocation('/invite')).toBe(true)
    expect(isInviteLocation('/invite/')).toBe(true)
    expect(isInviteLocation('/dashboard')).toBe(false)
    expect(isPublicLocation('/invite', '')).toBe(false)
  })
})

describe('toolPath (08-05)', () => {
  it('puts the shipment id in the query, encoded', () => {
    expect(toolPath('rodtep', 'abc')).toBe('/rodtep?shipment=abc')
    expect(toolPath('rodtep', 'a b/c')).toBe('/rodtep?shipment=a%20b%2Fc')
  })

  it('is the plain path with no shipment, and pathFor is unchanged', () => {
    expect(toolPath('rodtep')).toBe('/rodtep')
    expect(toolPath('rodtep', null)).toBe('/rodtep')
    expect(pathFor('rodtep')).toBe('/rodtep')
  })

  it('still reads as the same screen', () => {
    expect(viewForPath(toolPath('rodtep', 'abc'))).toBe('rodtep')
  })
})
