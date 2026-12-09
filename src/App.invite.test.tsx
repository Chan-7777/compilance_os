// An invite link joins the signed-in person to the company before onboarding, and
// shows a refusal plainly (07-12, PLAN-12).
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

vi.setConfig({ testTimeout: 20000 })
vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')

const { accept } = vi.hoisted(() => ({ accept: { tokens: [] as string[], error: null as null | { code: string; hint: string; message: string } } }))

vi.mock('@/hooks/useAuth', () => {
  const auth = {
    user: { id: 'user-3', email: 'new@example.com' },
    session: null,
    profile: {
      id: 'user-3', email: 'new@example.com', company_id: 'co-9', role: 'owner',
      company: { id: 'co-9', name: 'My Company', size: 'small', iec: null, plan: 'free', onboarded_at: null },
    },
    loading: false,
    signUp: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), refreshSession: vi.fn(),
  }
  return { useAuth: () => auth }
})

vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = new Proxy({} as Record<string, unknown>, {
    get: (_t, prop) => prop === 'then'
      ? (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve)
      : () => chain,
  })
  return {
    supabase: {
      from: () => chain,
      rpc: (fn: string, args?: { p_token?: string }) => {
        if (fn === 'accept_invite') {
          accept.tokens.push(args?.p_token ?? '')
          return Promise.resolve({ data: null, error: accept.error })
        }
        return Promise.resolve({ data: [], error: null })
      },
      functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
      auth: {
        getSession: () => Promise.resolve({ data: { session: null } }),
        getUser: () => Promise.resolve({ data: { user: null }, error: null }),
        refreshSession: () => Promise.resolve({}),
      },
    },
  }
})

let App: typeof import('./App').default
const replace = vi.fn()

beforeAll(async () => { App = (await import('./App')).default })
beforeEach(() => {
  accept.tokens = []
  accept.error = null
  replace.mockReset()
  sessionStorage.clear()
  localStorage.clear()
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...window.location, pathname: '/invite', hash: '#TOK42', search: '', origin: 'http://localhost', replace },
  })
})

describe('invite link', () => {
  it('accepts the token, clears it, and opens the company home', async () => {
    render(<App />)
    await waitFor(() => expect(accept.tokens).toEqual(['TOK42']), { timeout: 10000 })
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'))
    expect(sessionStorage.getItem('cos_invite_token')).toBeNull()
  })

  it('shows the refusal plainly and clears the token', async () => {
    accept.error = { code: 'PT403', hint: 'INVITE_OTHER_EMAIL', message: 'x' }
    render(<App />)
    expect(await screen.findByText(/different email address/i, undefined, { timeout: 10000 })).toBeInTheDocument()
    expect(sessionStorage.getItem('cos_invite_token')).toBeNull()
    expect(replace).not.toHaveBeenCalled()
  })
})
