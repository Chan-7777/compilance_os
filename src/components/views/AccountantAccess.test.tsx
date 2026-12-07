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
const active = { id: 'a1', ca_display_name: 'Mehta Associates', status: 'accepted', added_at: '2026-09-01T10:00:00Z', decided_at: '2026-09-02T10:00:00Z', scope_version: 2, can_write: false, ca_membership_no: null }
const oldScope = { ...active, id: 'o1', scope_version: 1 }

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
    expect(screen.getByText(/immediately loses all access to your data/i)).toBeInTheDocument()
  })

  it('Accept calls respond_ca_link(true), reloads and tells the parent', async () => {
    results['rpc:list_incoming_ca_links'] = ok([pending])
    const onChange = vi.fn()
    render(<AccountantAccess onChange={onChange} />)
    fireEvent.click(within(await screen.findByTestId('incoming-p1')).getByRole('button', { name: /accept/i }))
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(rpcCalls).toContainEqual({ fn: 'respond_ca_link', args: { p_link_id: 'p1', p_accept: true, p_scope: 2 } })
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

describe('AccountantAccess: scope, data entry and membership number', () => {
  const lists = () => rpcCalls.filter(c => c.fn === 'list_incoming_ca_links').length
  const entry = () => screen.getByRole('switch', { name: /can enter data/i })

  it('says what a CA will see before the client accepts', async () => {
    results['rpc:list_incoming_ca_links'] = ok([pending])
    render(<AccountantAccess />)
    const row = await screen.findByTestId('incoming-p1')
    expect(row).toHaveTextContent('Shah & Co CAs will be able to see your company profile, shipments, invoices and invoice lines, IGST refund claims')
    expect(row).toHaveTextContent('It cannot see your buyers, products, bank accounts, signatories or settings.')
  })

  it('an old link offers Approve wider access, and no data entry switch', async () => {
    results['rpc:list_incoming_ca_links'] = ok([oldScope])
    render(<AccountantAccess />)
    const row = await screen.findByTestId('incoming-o1')
    expect(row).toHaveTextContent('can now see your company profile, shipments and invoices. If you approve')
    expect(screen.queryByRole('switch')).toBeNull()
    fireEvent.click(within(row).getByRole('button', { name: /approve wider access/i }))
    await vi.waitFor(() => expect(lists()).toBe(2))
    expect(rpcCalls.filter(c => c.fn === 'approve_ca_scope')).toEqual([{ fn: 'approve_ca_scope', args: { p_link_id: 'o1' } }])
  })

  it('a full-scope link has no approve button, and the switch is off', async () => {
    results['rpc:list_incoming_ca_links'] = ok([active])
    render(<AccountantAccess />)
    await screen.findByTestId('incoming-a1')
    expect(screen.queryByRole('button', { name: /approve/i })).toBeNull()
    expect(entry()).not.toBeChecked()
  })

  it.each([[false, true], [true, false]])('switch from %s calls set_ca_write(%s) once and reloads', async (was, to) => {
    results['rpc:list_incoming_ca_links'] = ok([{ ...active, can_write: was }])
    render(<AccountantAccess />)
    await screen.findByTestId('incoming-a1')
    fireEvent.click(entry())
    await vi.waitFor(() => expect(lists()).toBe(2))
    expect(rpcCalls.filter(c => c.fn === 'set_ca_write')).toEqual([{ fn: 'set_ca_write', args: { p_link_id: 'a1', p_on: to } }])
    expect(rpcCalls.some(c => c.fn === 'revoke_ca_link')).toBe(false)
  })

  it.each([
    ['set_ca_write', active, () => entry(), /could not change data entry/i],
    ['approve_ca_scope', oldScope, () => screen.getByRole('button', { name: /approve wider access/i }), /could not approve wider access/i],
  ])('a failed %s shows the fixed sentence and changes nothing', async (fn, row, control, message) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    results['rpc:list_incoming_ca_links'] = ok([row])
    results[`rpc:${fn}`] = failed
    render(<AccountantAccess />)
    await screen.findByTestId(`incoming-${row.id}`)
    fireEvent.click(control())
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    if (fn === 'set_ca_write') expect(entry()).not.toBeChecked()
    log.mockRestore()
  })

  it('shows the membership number as not verified, only when given', async () => {
    results['rpc:list_incoming_ca_links'] = ok([{ ...pending, ca_membership_no: '<b>123456</b>' }, active])
    render(<AccountantAccess />)
    expect(await screen.findByTestId('incoming-p1')).toHaveTextContent('ICAI/CHA no. <b>123456</b> (not verified)')
    expect(screen.getByTestId('incoming-a1')).not.toHaveTextContent('ICAI/CHA no.')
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
