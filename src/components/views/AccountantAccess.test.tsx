// Run 3c: the client side of CA consent. Owners/admins see pending requests
// (Accept / Reject) and active CAs (Revoke) under Settings -> Accountant
// access; every failed action is reported as an alert.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

const { results, rpcCalls } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  rpcCalls: [] as Array<{ fn: string; args: unknown }>,
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args?: unknown) => {
      rpcCalls.push({ fn, args })
      return Promise.resolve(results[`rpc:${fn}`] ?? { data: null, error: null })
    },
  },
}))

vi.mock('@/lib/api', () => ({
  fetchNotificationSettings: () => Promise.resolve({ whatsapp_number: null, whatsapp_alerts: false }),
  updateNotificationSettings: vi.fn(),
  sendWhatsAppAlert: vi.fn(),
}))

import { AccountantAccess } from './AccountantAccess'
import { Settings } from './Settings'
import { Sidebar } from '../Sidebar'

const ok = (data: unknown) => ({ data, error: null })
const failed = { data: null, error: { message: 'No pending request' } }

const pending = { id: 'p1', ca_display_name: 'Shah & Co CAs', status: 'pending', added_at: '2026-09-20T10:00:00Z', decided_at: null }
const active = { id: 'a1', ca_display_name: 'Mehta Associates', status: 'accepted', added_at: '2026-09-01T10:00:00Z', decided_at: '2026-09-02T10:00:00Z' }

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  rpcCalls.length = 0
})

describe('AccountantAccess', () => {
  it('lists pending requests with the CA name and date, and active CAs', async () => {
    results['rpc:list_incoming_ca_links'] = ok([pending, active])
    render(<AccountantAccess />)
    const req = await screen.findByTestId('incoming-p1')
    expect(within(req).getByText('Shah & Co CAs')).toBeInTheDocument()
    expect(within(req).getByText(/20 Sept 2026|20 Sep 2026/)).toBeInTheDocument()
    expect(within(req).getByRole('button', { name: /accept/i })).toBeInTheDocument()
    expect(within(req).getByRole('button', { name: /reject/i })).toBeInTheDocument()

    const ca = screen.getByTestId('incoming-a1')
    expect(within(ca).getByText('Mehta Associates')).toBeInTheDocument()
    expect(within(ca).getByRole('button', { name: /revoke/i })).toBeInTheDocument()
    expect(screen.getByText(/immediately loses access to your shipments and invoices/i)).toBeInTheDocument()
  })

  it('Accept calls respond_ca_link(true), reloads and tells the parent', async () => {
    results['rpc:list_incoming_ca_links'] = ok([pending])
    const onChange = vi.fn()
    render(<AccountantAccess onChange={onChange} />)
    fireEvent.click(within(await screen.findByTestId('incoming-p1')).getByRole('button', { name: /accept/i }))
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(rpcCalls).toContainEqual({ fn: 'respond_ca_link', args: { p_link_id: 'p1', p_accept: true } })
    expect(rpcCalls.filter(c => c.fn === 'list_incoming_ca_links').length).toBe(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Reject calls respond_ca_link(false)', async () => {
    results['rpc:list_incoming_ca_links'] = ok([pending])
    render(<AccountantAccess />)
    fireEvent.click(within(await screen.findByTestId('incoming-p1')).getByRole('button', { name: /reject/i }))
    await vi.waitFor(() =>
      expect(rpcCalls).toContainEqual({ fn: 'respond_ca_link', args: { p_link_id: 'p1', p_accept: false } }))
  })

  it('Revoke calls revoke_ca_link', async () => {
    results['rpc:list_incoming_ca_links'] = ok([active])
    render(<AccountantAccess />)
    fireEvent.click(within(await screen.findByTestId('incoming-a1')).getByRole('button', { name: /revoke/i }))
    await vi.waitFor(() =>
      expect(rpcCalls).toContainEqual({ fn: 'revoke_ca_link', args: { p_link_id: 'a1' } }))
  })

  it.each([
    ['accept', 'respond_ca_link', pending, /could not accept/i],
    ['reject', 'respond_ca_link', pending, /could not reject/i],
    ['revoke', 'revoke_ca_link', active, /could not revoke/i],
  ])('a failed %s shows an alert and keeps the row', async (action, fn, row, message) => {
    results['rpc:list_incoming_ca_links'] = ok([row])
    results[`rpc:${fn}`] = failed
    render(<AccountantAccess />)
    const item = await screen.findByTestId(`incoming-${row.id}`)
    fireEvent.click(within(item).getByRole('button', { name: new RegExp(action, 'i') }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByTestId(`incoming-${row.id}`)).toBeInTheDocument()
  })

  it('shows an error, not "no requests", when the list fails to load', async () => {
    results['rpc:list_incoming_ca_links'] = { data: null, error: { message: 'boom' } }
    render(<AccountantAccess />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no accountant/i)).toBeNull()
  })

  it('says so when there are no requests and no active CAs', async () => {
    results['rpc:list_incoming_ca_links'] = ok([])
    render(<AccountantAccess />)
    expect(await screen.findByText(/no accountant has access/i)).toBeInTheDocument()
  })
})

describe('Settings: Accountant access tab', () => {
  const props = {
    companyProfile: { name: 'Test Co', size: 'small' as const },
    selectedProduct: 'steel',
    selectedCountries: [],
    onUpdateProfile: vi.fn(),
    onSelectProduct: vi.fn(),
    onToggleCountry: vi.fn(),
  }

  it('is shown to owners and admins', async () => {
    results['rpc:list_incoming_ca_links'] = ok([pending])
    render(<Settings {...props} canManageAccountants />)
    fireEvent.click(screen.getByRole('tab', { name: /accountant access/i }))
    expect(await screen.findByTestId('incoming-p1')).toBeInTheDocument()
  })

  it('is not shown to viewers', () => {
    render(<Settings {...props} canManageAccountants={false} />)
    expect(screen.queryByRole('tab', { name: /accountant access/i })).toBeNull()
  })
})

describe('Sidebar: pending request badge on Settings', () => {
  it('shows the number of pending CA requests', () => {
    render(<Sidebar currentView="dashboard" onNavigate={vi.fn()} settingsBadge={2} />)
    expect(screen.getByTestId('settings-badge')).toHaveTextContent('2')
    expect(screen.getByRole('button', { name: /settings/i })).toHaveAccessibleName(/2 pending accountant requests/i)
  })

  it('shows no badge when nothing is pending', () => {
    render(<Sidebar currentView="dashboard" onNavigate={vi.fn()} settingsBadge={0} />)
    expect(screen.queryByTestId('settings-badge')).toBeNull()
  })
})
