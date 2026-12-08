import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'

const { auth } = vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
  return { auth: { profile: null as null | Record<string, unknown> } }
})

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@example.com' }, session: null, profile: auth.profile, loading: false, signOut: vi.fn() }),
}))

vi.mock('@/lib/supabase', () => {
  const chain: unknown = new Proxy({}, {
    get: (_t, key) => key === 'then'
      ? (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve({ data: [{ id: 'co-1' }], error: null }).then(ok, bad)
      : () => chain,
  })
  return { supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) }, rpc: vi.fn().mockResolvedValue({ data: [], error: null }), from: () => chain } }
})

vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchBatchRiskScore: vi.fn(() => new Promise(() => {})),
  fetchChecklist: vi.fn(() => new Promise(() => {})),
  fetchAlerts: vi.fn(() => new Promise(() => {})),
  loadFTAAgreements: vi.fn(() => new Promise(() => {})),
  fetchShipmentLineFigures: vi.fn().mockResolvedValue(new Map()),
}))

import App from './App'

const signIn = (account_role: string | null, role = 'owner') => {
  auth.profile = { id: 'u1', company_id: 'co-1', role, company: { id: 'co-1', name: 'Co', size: 'small', plan: 'pro', onboarded_at: '2026-01-01', account_role } }
}
const nav = () => screen.getByRole('navigation')
const item = (name: string) => within(nav()).queryByRole('button', { name })

beforeEach(() => {
  localStorage.clear()
  window.history.pushState(null, '', '/dashboard')
})

describe('App follows the account role (CA-03, D-13, D-14)', () => {
  it('a CA account gets the CA menu and exporter addresses open the CA home', async () => {
    signIn('ca')
    window.history.pushState(null, '', '/shipments/abc')
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/ca-dashboard'))
    await waitFor(() => expect(item('Clients')).not.toBeNull())
    for (const gone of ['Dashboard', 'Shipments', 'Invoices', 'Masters', 'IGST Refunds', 'Risk Score', 'My Checklist']) expect(item(gone)).toBeNull()
    expect(within(nav()).queryByRole('group', { name: 'Exporter / CA' })).toBeNull()
  })

  it('an exporter has no CA home in the menu and no switch', async () => {
    signIn('exporter')
    render(<App />)
    expect(item('Shipments')).not.toBeNull()
    expect(item('Clients')).toBeNull()
    expect(item('CA Dashboard')).toBeNull()
    expect(within(nav()).queryByRole('group', { name: 'Exporter / CA' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a both account switches home and menu from the sidebar', async () => {
    signIn('both')
    render(<App />)
    const group = within(nav()).getByRole('group', { name: 'Exporter / CA' })
    fireEvent.click(within(group).getByRole('button', { name: 'CA' }))
    await waitFor(() => expect(window.location.pathname).toBe('/ca-dashboard'))
    await waitFor(() => expect(item('Clients')).not.toBeNull())
    expect(item('Shipments')).toBeNull()
    fireEvent.click(within(nav()).getByRole('button', { name: 'Exporter' }))
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    await waitFor(() => expect(item('Shipments')).not.toBeNull())
  })

  it('a NULL role asks once; answering changes the menu at once', async () => {
    signIn(null)
    render(<App />)
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: /^CA or CHA/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(window.location.pathname).toBe('/ca-dashboard'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(item('Clients')).not.toBeNull())
    expect(item('Shipments')).toBeNull()
  })

  it('a viewer is never asked, and nothing is asked while the profile loads', () => {
    signIn(null, 'viewer')
    const first = render(<App />)
    expect(screen.queryByRole('dialog')).toBeNull()
    first.unmount()
    auth.profile = null
    render(<App />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
