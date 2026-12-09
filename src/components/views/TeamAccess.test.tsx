import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { TeamAccess } from './TeamAccess'
import { captureInviteToken, clearInviteToken, INVITE_TOKEN_KEY } from '@/lib/team'

const members = [
  { id: 'u1', email: 'owner@x.com', full_name: 'Olive Owner', role: 'owner' },
  { id: 'u2', email: 'view@x.com', full_name: null, role: 'viewer' },
]
const invites = [{ id: 'i1', email: 'new@x.com', role: 'admin', created_at: '2026-12-01T00:00:00Z', expires_at: '2026-12-08T00:00:00Z' }]

function answer(over: Record<string, unknown> = {}) {
  rpc.mockImplementation((fn: string) => {
    if (fn in over) return Promise.resolve(over[fn])
    if (fn === 'list_team') return Promise.resolve({ data: members, error: null })
    if (fn === 'list_invites') return Promise.resolve({ data: invites, error: null })
    if (fn === 'create_invite') return Promise.resolve({ data: 'TOKEN123', error: null })
    return Promise.resolve({ data: null, error: null })
  })
}

const props = { myId: 'u1', myRole: 'owner', billingOn: false, everBought: true, onBuyCredits: vi.fn() }

beforeEach(() => { rpc.mockReset(); answer(); sessionStorage.clear() })

describe('TeamAccess', () => {
  it('lists members and pending invites; the owner has no role change or Remove', async () => {
    render(<TeamAccess {...props} />)
    expect(await screen.findByTestId('member-u2')).toBeInTheDocument()
    expect(screen.getByTestId('member-u1')).not.toHaveTextContent('Remove')
    expect(screen.getByLabelText('Role for view@x.com')).toBeInTheDocument()
    expect(screen.getByTestId('invite-i1')).toHaveTextContent('new@x.com')
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeInTheDocument()
  })

  it('shows the copyable link once after an invite', async () => {
    render(<TeamAccess {...props} />)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'Pat@X.com' } })
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'admin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create invite link' }))
    expect(await screen.findByText(/Copy this link and send it to pat@x.com. It works once, for 7 days./)).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('create_invite', { p_email: 'Pat@X.com', p_role: 'admin' })
    expect((screen.getByLabelText('Invite link') as HTMLInputElement).value).toMatch(/\/invite#TOKEN123$/)
    expect(sessionStorage.getItem(INVITE_TOKEN_KEY)).toBeNull()
  })

  it('changes a role and removes a member through the database calls', async () => {
    render(<TeamAccess {...props} />)
    fireEvent.change(await screen.findByLabelText('Role for view@x.com'), { target: { value: 'admin' } })
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('set_member_role', { p_user: 'u2', p_role: 'admin' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0])
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('remove_member', { p_user: 'u2' }))
  })

  it('shows a Locked card with Buy credits when the paywall is on and nothing was bought', async () => {
    render(<TeamAccess {...props} billingOn everBought={false} />)
    expect(await screen.findByText('Add team members after your first credit purchase')).toBeInTheDocument()
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Buy credits' }))
    expect(props.onBuyCredits).toHaveBeenCalled()
  })

  it('shows the same card when the server answers TEAM_NEEDS_PURCHASE', async () => {
    answer({ create_invite: { data: null, error: { code: 'PT402', hint: 'TEAM_NEEDS_PURCHASE', message: 'x' } } })
    render(<TeamAccess {...props} />)
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'a@b.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create invite link' }))
    expect(await screen.findByText('Add team members after your first credit purchase')).toBeInTheDocument()
  })

  it('shows a viewer the member list only', async () => {
    render(<TeamAccess {...props} myId="u2" myRole="viewer" />)
    expect(await screen.findByTestId('member-u1')).toBeInTheDocument()
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalledWith('list_invites', undefined)
  })
})

describe('invite token', () => {
  it('is kept from the fragment and cleared after use', () => {
    expect(captureInviteToken('/invite', '#abc')).toBe('abc')
    expect(sessionStorage.getItem(INVITE_TOKEN_KEY)).toBe('abc')
    expect(captureInviteToken('/dashboard', '')).toBe('abc')
    clearInviteToken()
    expect(captureInviteToken('/dashboard', '')).toBeNull()
  })
})
