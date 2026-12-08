// 06-09 CA-04: the Clients screen.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  links: [] as unknown[],
  rows: {} as Record<string, Record<string, unknown[]>>,
  broken: new Set<string>(),
  asked: [] as { table: string; company: string }[],
  gate: Promise.resolve() as Promise<unknown>,
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let company = ''
    let single = false
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'in', 'not', 'order', 'limit']) b[m] = () => b
    b.eq = (col: string, val: string) => {
      if (col === 'company_id' || col === 'client_company_id' || (table === 'companies' && col === 'id')) company = val
      return b
    }
    b.single = () => { single = true; return b }
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
      h.asked.push({ table, company })
      const rows = h.rows[company]?.[table] ?? []
      const result = h.broken.has(company)
        ? { data: null, error: { message: 'no' } }
        : { data: single ? rows[0] ?? null : rows, error: null }
      return h.gate.then(() => result).then(ok, fail)
    }
    return b
  }
  return {
    supabase: {
      from: builder,
      rpc: (fn: string) => Promise.resolve({ data: fn === 'list_ca_links' ? h.links : null, error: null }),
    },
  }
})
vi.mock('@/lib/api', () => ({ fetchShipmentLineFigures: () => Promise.resolve(new Map()) }))

import { CAHome } from './CAHome'

const link = (id: string, scope = 2) => ({
  id: `l-${id}`, client_label: `${id} Exports`, requested_email: null, status: 'accepted',
  added_at: '2026-11-01', decided_at: '2026-11-02', client_company_id: id, scope_version: scope,
})
const ship = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `Order ${id}`, date: '2026-09-01', date_source: 'entered', shipping_bill_no: null,
  shipment_value: 1000, value_currency: 'INR', gate_status: 'pending', status: 'pending', ...over,
})
const company = (id: string) => [{ id, name: `${id} Pvt Ltd`, plan: 'free' }]

const navigate = vi.fn()
const show = () => render(<CAHome companyId="firm" onNavigatePath={navigate} />)
const rowOf = async (name: string) => (await screen.findByRole('button', { name: `Open ${name}` })).closest('tr')!
const cells = (row: HTMLElement) => within(row).getAllByRole('cell').map(c => c.textContent)

beforeEach(() => {
  window.innerWidth = 1280
  navigate.mockClear()
  h.asked.length = 0
  h.broken.clear()
  h.gate = Promise.resolve()
  h.links = [link('busy'), link('quiet')]
  h.rows = {
    busy: { companies: company('busy'), shipments: [1, 2, 3, 4].map(n => ship(`s${n}`, { gate_status: 'blocked' })) },
    quiet: { companies: company('quiet'), shipments: [] },
  }
})

describe('CAHome', () => {
  it('has the heading, the filters with counts, and EDPMS disabled', async () => {
    show()
    expect(screen.getByRole('heading', { level: 1, name: 'Clients' })).toBeInTheDocument()
    expect(screen.getByText('Your clients, by what needs attention.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Failed checks 1' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'All 2' })).toHaveAttribute('aria-pressed', 'true')
    for (const n of ['Docs to sign off 0', 'Deadlines within 30 days 0', 'Overdue receivables 0']) {
      expect(screen.getByRole('button', { name: n })).toHaveAttribute('aria-pressed', 'false')
    }
    expect(screen.getByRole('button', { name: 'Open EDPMS · Not recorded yet' })).toBeDisabled()
    expect(screen.getByText(/does not record EDPMS closure yet/)).toBeInTheDocument()
  })

  it('shows the seven columns and Open goes to the client home', async () => {
    show()
    const row = await rowOf('busy Exports')
    expect(screen.getAllByRole('columnheader').map(c => c.textContent)).toEqual(
      ['Client', 'Shipments', 'To sign off', 'Failed checks', 'Next deadline', 'Unclaimed RoDTEP', ''])
    await waitFor(() => expect(cells(row)).toEqual(['busy Exports', '4', 'None', '4 blocked', 'None', '—', 'Open']))
    fireEvent.click(within(row).getByRole('button', { name: 'Open busy Exports' }))
    expect(navigate).toHaveBeenCalledWith('/ca-dashboard/busy')
  })

  it('a filter shows matching clients with three items and a count of the rest', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Failed checks 1' }))
    expect(screen.queryByRole('button', { name: 'Open quiet Exports' })).toBeNull()
    expect(screen.getByText('and 1 more')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Order s4' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Order s1' }))
    expect(navigate).toHaveBeenCalledWith('/ca-dashboard/busy/shipments/s1')
  })

  it('scope 1 says not shared and reads no bank, invoice or review rows', async () => {
    h.links = [link('busy', 1)]
    show()
    const row = await rowOf('busy Exports')
    await waitFor(() => expect(cells(row)[1]).toBe('4'))
    expect(cells(row)).toEqual(['busy Exports', '4', 'Not shared yet', '4 blocked', 'Not shared yet', '—', 'Open'])
    expect(h.asked.map(a => a.table).sort()).toEqual(['companies', 'shipments'])
  })

  it('one client failing keeps the others, and Retry reloads only that one', async () => {
    h.broken.add('busy')
    show()
    const row = await rowOf('busy Exports')
    await waitFor(() => expect(within(row).getByText(/Couldn't load\./)).toBeInTheDocument())
    await waitFor(() => expect(cells(screen.getByRole('button', { name: 'Open quiet Exports' }).closest('tr')!)[1]).toBe('0'))
    expect(screen.queryByText(/Total unclaimed RoDTEP/)).toBeNull()
    h.broken.clear()
    h.asked.length = 0
    fireEvent.click(within(row).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(cells(row)[1]).toBe('4'))
    expect(new Set(h.asked.map(a => a.company))).toEqual(new Set(['busy']))
  })

  it('loads at most four clients at once and every client in the end', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    h.links = ids.map(id => link(id))
    h.rows = Object.fromEntries(ids.map(id => [id, { companies: company(id), shipments: [] }]))
    let release = () => {}
    h.gate = new Promise<void>(done => { release = done })
    show()
    const started = () => h.asked.filter(a => a.table === 'companies').map(a => a.company)
    await waitFor(() => expect(started()).toHaveLength(4))
    await new Promise(done => setTimeout(done, 20))
    expect(started()).toEqual(['a', 'b', 'c', 'd'])
    release()
    await waitFor(() => expect(screen.getByText(/Total unclaimed RoDTEP/)).toBeInTheDocument())
    expect(started()).toEqual(ids)
    expect(h.asked.every(a => a.company !== '')).toBe(true)
  })

  it('with no clients, points to the request form', async () => {
    h.links = []
    show()
    expect(await screen.findByText('No clients linked yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Request access' })).toBeInTheDocument()
  })
})
