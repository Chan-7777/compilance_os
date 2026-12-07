// Run 3c: a CA asks for access by email; the client accepts, rejects or
// revokes. The CA sees each request's status, and data only for accepted
// links. All reads and writes of ca_relationships go through RPCs.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'

const { results, rpcCalls } = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  rpcCalls: [] as Array<{ fn: string; args: unknown }>,
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'in', 'not', 'order', 'limit', 'single']) b[m] = () => b
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve(results[table] ?? { data: [], error: null }).then(ok, fail)
    return b
  }
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: (fn: string, args?: unknown) => {
        rpcCalls.push({ fn, args })
        return Promise.resolve(results[`rpc:${fn}`] ?? { data: null, error: null })
      },
    },
  }
})

vi.mock('@/lib/api', () => ({
  fetchShipmentLineFigures: () => Promise.resolve(new Map()),
}))

import { CADashboard } from './CADashboard'

const ok = (data: unknown) => ({ data, error: null })
const failed = { data: null, error: { message: 'permission denied' } }
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

const link = (over: Record<string, unknown>) => ({
  id: 'l1', client_label: null, requested_email: 'a@client.test', status: 'pending',
  added_at: daysAgo(2), decided_at: null, client_company_id: null, ...over,
})

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  rpcCalls.length = 0
})

describe('CADashboard: request access', () => {
  it('offers Request access (email + label) instead of the paused notice', async () => {
    results['rpc:list_ca_links'] = ok([])
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByLabelText(/client email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/label/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /request access/i })).toBeInTheDocument()
    expect(screen.queryByText(/adding clients is paused/i)).toBeNull()
  })

  it('always gives the same answer, whether or not the email has an account', async () => {
    results['rpc:list_ca_links'] = ok([])
    results['rpc:request_ca_link'] = ok(null)
    render(<CADashboard companyId="ca-1" />)
    fireEvent.change(await screen.findByLabelText(/client email/i), { target: { value: ' Owner@Client.test ' } })
    fireEvent.change(screen.getByLabelText(/label/i), { target: { value: 'Client A' } })
    fireEvent.click(screen.getByRole('button', { name: /request access/i }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      "If that email has a ComplianceOS account, they'll see your request.")
    expect(rpcCalls).toContainEqual({
      fn: 'request_ca_link', args: { p_email: 'Owner@Client.test', p_label: 'Client A' },
    })
    // The list is reloaded after a request.
    expect(rpcCalls.filter(c => c.fn === 'list_ca_links').length).toBe(2)
  })

  it('reports a failed request as an alert', async () => {
    results['rpc:list_ca_links'] = ok([])
    results['rpc:request_ca_link'] = { data: null, error: { message: 'Too many access requests today' } }
    render(<CADashboard companyId="ca-1" />)
    fireEvent.change(await screen.findByLabelText(/client email/i), { target: { value: 'a@b.test' } })
    fireEvent.click(screen.getByRole('button', { name: /request access/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not send the request/i)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('CADashboard: link status', () => {
  it('shows each status; only active links show data', async () => {
    results['rpc:list_ca_links'] = ok([
      link({ id: 'p', client_label: 'Pending Co', status: 'pending' }),
      link({ id: 'a', client_label: 'Active Co', status: 'accepted', client_company_id: 'c1', decided_at: daysAgo(1) }),
      link({ id: 'r', client_label: 'Declined Co', status: 'rejected', decided_at: daysAgo(1) }),
      link({ id: 'v', client_label: 'Revoked Co', status: 'revoked', decided_at: daysAgo(40) }),
    ])
    results.companies = ok([{ id: 'c1', name: 'Client One Pvt Ltd', plan: 'growth' }])
    results.shipments = ok([])
    render(<CADashboard companyId="ca-1" />)

    const pending = await screen.findByTestId('ca-link-p')
    expect(within(pending).getByText(/awaiting approval/i)).toBeInTheDocument()
    expect(within(pending).queryByText(/unclaimed rodtep/i)).toBeNull()

    const active = screen.getByTestId('ca-link-a')
    expect(within(active).getByText(/^active$/i)).toBeInTheDocument()
    expect(within(active).getByText('Client One Pvt Ltd')).toBeInTheDocument()
    expect(within(active).getByText(/unclaimed rodtep/i)).toBeInTheDocument()

    expect(within(screen.getByTestId('ca-link-r')).getByText('Declined')).toBeInTheDocument()
    expect(within(screen.getByTestId('ca-link-v')).getByText('Revoked')).toBeInTheDocument()

    // Only the accepted client counts as a client in the summary.
    expect(screen.getByText('Clients').nextSibling).toHaveTextContent('1')
  })

  it('does not offer Remove on a declined or revoked link during the 30-day cool-down', async () => {
    results['rpc:list_ca_links'] = ok([link({ id: 'r', status: 'rejected', decided_at: daysAgo(3) })])
    render(<CADashboard companyId="ca-1" />)
    const row = await screen.findByTestId('ca-link-r')
    expect(within(row).queryByRole('button', { name: /remove/i })).toBeNull()
    expect(within(row).getByText(/can remove this after/i)).toBeInTheDocument()
  })

  it('shows an error, not "No clients", when the list fails to load', async () => {
    results['rpc:list_ca_links'] = failed
    render(<CADashboard companyId="ca-1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load/i)
    expect(screen.queryByText(/no clients/i)).toBeNull()
  })
})

describe('CADashboard: Remove reports failures', () => {
  beforeEach(() => {
    results['rpc:list_ca_links'] = ok([link({ id: 'p', client_label: 'Pending Co' })])
  })

  it('the remove control is a labelled lucide X, not a dingbat (D-17, D-11)', async () => {
    render(<CADashboard companyId="ca-1" />)
    const remove = within(await screen.findByTestId('ca-link-p')).getByRole('button', { name: 'Remove client' })
    expect(remove.querySelector('svg.lucide-x')).not.toBeNull()
    expect(remove.textContent).toBe('')
  })

  it('a failed remove shows an alert and keeps the row', async () => {
    results['rpc:remove_ca_link'] = failed
    render(<CADashboard companyId="ca-1" />)
    fireEvent.click(within(await screen.findByTestId('ca-link-p')).getByRole('button', { name: /remove/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not remove/i)
    expect(screen.getByTestId('ca-link-p')).toBeInTheDocument()
  })

  it('a remove that deletes no row shows an alert and keeps the row', async () => {
    results['rpc:remove_ca_link'] = ok(0)
    render(<CADashboard companyId="ca-1" />)
    fireEvent.click(within(await screen.findByTestId('ca-link-p')).getByRole('button', { name: /remove/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not remove/i)
    expect(screen.getByTestId('ca-link-p')).toBeInTheDocument()
  })

  it('a remove that deletes the row takes it off the list', async () => {
    results['rpc:remove_ca_link'] = ok(1)
    render(<CADashboard companyId="ca-1" />)
    fireEvent.click(within(await screen.findByTestId('ca-link-p')).getByRole('button', { name: /remove/i }))
    await screen.findByText(/no clients linked yet/i)
    expect(rpcCalls).toContainEqual({ fn: 'remove_ca_link', args: { p_link_id: 'p' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

// D-25: the CA Dashboard prints rupees through the shared formatMoneyCompact.
// A zero total keeps its own rule (the em dash); a non-zero one is compact with
// U+00A0 between the figure and L or Cr, so it cannot wrap.
describe('CADashboard: money text (D-25)', () => {
  const activeLink = () => link({
    id: 'a', client_label: 'Active Co', status: 'accepted', client_company_id: 'c1', decided_at: daysAgo(1),
  })

  it('a zero total shows the em dash in the stat and in the client row', async () => {
    results['rpc:list_ca_links'] = ok([activeLink()])
    results.companies = ok([{ id: 'c1', name: 'Client One Pvt Ltd', plan: 'growth' }])
    results.shipments = ok([])
    render(<CADashboard companyId="ca-1" />)

    const row = await screen.findByTestId('ca-link-a')
    expect(screen.getByText('Total unclaimed RoDTEP').nextSibling?.textContent).toBe('\u2014')
    expect(within(row).getByText(/unclaimed rodtep/i).previousSibling?.textContent).toBe('\u2014')
  })

  it('a non-zero total is compact, with a U+00A0 before L', async () => {
    results['rpc:list_ca_links'] = ok([activeLink()])
    results.companies = ok([{ id: 'c1', name: 'Client One Pvt Ltd', plan: 'growth' }])
    results.shipments = ok([{
      id: 's1', company_id: 'c1', hs_code: '72081000', shipping_bill_no: 'SB-1', rodtep_rate: 1,
      rodtep_match_type: 'exact', shipment_value: 1_25_00_000, value_currency: 'INR',
      rodtep_claimed: false, rodtep_claim_status: 'unclaimed', status: 'pending', date: '2026-03-10',
    }])
    render(<CADashboard companyId="ca-1" />)

    const row = await screen.findByTestId('ca-link-a')
    expect(await within(row).findByText(/unclaimed rodtep/i)).toBeInTheDocument()
    expect(screen.getByText('Total unclaimed RoDTEP').nextSibling?.textContent).toBe('\u20b91.25\u00a0L')
    expect(within(row).getByText(/unclaimed rodtep/i).previousSibling?.textContent).toBe('\u20b91.25\u00a0L')
  })
})

describe('CADashboard: waiting for wider access', () => {
  const waiting = 'Waiting for the client to approve wider access'

  it.each([[1, true], [2, false]])('scope %s: notice shown is %s', async (scope_version, shown) => {
    results['rpc:list_ca_links'] = ok([link({ status: 'accepted', client_company_id: 'c1', scope_version })])
    render(<CADashboard companyId="ca-1" />)
    await screen.findByText('Active')
    expect(screen.queryByText(waiting) !== null).toBe(shown)
  })
})
