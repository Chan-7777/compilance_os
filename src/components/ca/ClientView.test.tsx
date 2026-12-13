import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CLIENT, h, reset, seed, shipmentRow } from './test-supabase'

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./test-supabase')).supabase }))

const api = vi.hoisted(() => ({ alerts: [] as unknown[] }))
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchAlerts: (markets: string[], categories: string[]) => { api.alerts.push([markets, categories]); return Promise.resolve({ alerts: [] }) },
}))

import { ClientView } from './ClientView'

const base = `/ca-dashboard/${CLIENT}`
const go = vi.fn()
const show = (path = base) => render(<ClientView path={path} onNavigatePath={go} />)
const NOT_SHARED = 'Not shared yet. Acme Exports has not approved wider access.'

beforeEach(() => { reset(); go.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup(); sessionStorage.clear() })

describe('ClientView', () => {
  it('names the client, says read only and offers no Masters or Settings', async () => {
    seed()
    show()
    expect(await screen.findByText('Acme Exports')).toBeTruthy()
    expect(screen.getByText('You are viewing as their accountant. Read only.')).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: 'Client screens' })
    expect(Array.from(nav.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'Home', 'Shipments', 'Invoices', 'Checklist', 'Risk & CBAM', 'RoDTEP', 'EU Compliance',
      'Label Checker', 'IGST', 'BRC/FIRC', 'AA & EPCG',
    ])
    expect(screen.queryByRole('region', { name: 'Import your shipping bills' })).toBeNull()
  })

  it('refuses a client with no accepted link and reads nothing else', async () => {
    seed()
    show('/ca-dashboard/other-co')
    expect(await screen.findByText("You don't have access to this client.")).toBeTruthy()
    expect(h.tables).toEqual([])
    expect(h.rpcs).toEqual(['list_ca_links'])
  })

  it('lists the client shipments and opens one at a client address', async () => {
    seed()
    show(`${base}/shipments`)
    await userEvent.click(await screen.findByRole('button', { name: /Steel coils/ }))
    expect(go).toHaveBeenCalledWith(`${base}/shipments/${shipmentRow.id}`)
    expect(h.filters).toContainEqual({ table: 'shipments', col: 'company_id', val: CLIENT })
  })

  it('shows the shipment page with no link buttons', async () => {
    seed()
    show(`${base}/shipments/${shipmentRow.id}`)
    expect(await screen.findByRole('heading', { level: 1, name: 'Steel coils' })).toBeTruthy()
    await waitFor(() => expect(screen.getAllByText('Not linked').length).toBeGreaterThan(0))
    expect(document.querySelector('[data-link-control]')).toBeNull()
  })

  it.each(['igst-tracker', 'brc-firc', 'license-tracker', 'checklist', 'risk', 'eu-compliance', 'label-validator'])(
    'says Not shared yet on %s under the old scope', async (screenSlug) => {
      seed(1)
      show(`${base}/${screenSlug}`)
      expect(await screen.findByText(NOT_SHARED)).toBeTruthy()
      expect(screen.queryByText('No data yet')).toBeNull()
    })

  it('says Not shared yet for the home IGST and buyer figures under the old scope', async () => {
    seed(1)
    show()
    expect((await screen.findAllByText(NOT_SHARED)).length).toBeGreaterThanOrEqual(2)
  })
})

// 08-06 (D-05, D-06, T-08-17): the tool screens start from one of the client's shipments, read under the
// accountant's existing policies; with none readable they say so and show no form.
describe('ClientView tool screens start from a picked client shipment', () => {
  const picker = () => screen.findByRole('combobox', { name: 'Shipment' })

  it('RoDTEP lists the client shipments only, and the calculator waits for a pick', async () => {
    seed()
    show(`${base}/rodtep`)
    expect(await picker()).toBeTruthy()
    expect(screen.getByText('Pick a shipment to start')).toBeTruthy()
    expect(h.filters).toContainEqual({ table: 'shipments', col: 'company_id', val: CLIENT })
    expect(h.writes).toEqual([])
  })

  it('RoDTEP with no readable shipment says Add a shipment first', async () => {
    seed()
    h.rows.shipments = []
    show(`${base}/rodtep`)
    expect(await screen.findByText('Add a shipment first')).toBeTruthy()
    expect(screen.queryByRole('combobox', { name: 'Shipment' })).toBeNull()
  })

  it('Label Checker waits for a pick, then starts from that shipment and offers no save in this browser', async () => {
    seed()
    show(`${base}/label-validator`)
    await userEvent.selectOptions(await picker(), shipmentRow.id)
    expect(await screen.findByLabelText('Product category')).toHaveProperty('value', 'steel')
    expect(screen.queryByLabelText('Shipment to link')).toBeNull()
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull()
    expect(h.filters).toContainEqual({ table: 'shipments', col: 'company_id', val: CLIENT })
  })

  it('Label Checker with no readable shipment says Add a shipment first and shows no checker', async () => {
    seed()
    h.rows.shipments = []
    show(`${base}/label-validator`)
    expect(await screen.findByText('Add a shipment first')).toBeTruthy()
    expect(screen.queryByLabelText('Product category')).toBeNull()
  })

  it('EU Compliance lists open EU shipments of the client and says No shipment to the EU yet when there are none', async () => {
    seed()
    h.rows.shipments = [{ ...shipmentRow, country: 'US' }]
    show(`${base}/eu-compliance`)
    expect(await screen.findByText('No shipment to the EU yet')).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
  })

  it('EU Compliance waits for a pick and then for an invoice, with no form until there is one', async () => {
    seed()
    show(`${base}/eu-compliance`)
    await userEvent.selectOptions(await picker(), shipmentRow.id)
    expect(await screen.findByText('No invoice yet')).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
  })
})

describe('ClientView: risk, checklist and alerts come from the client shipments (08-09)', () => {
  const textiles = { ...shipmentRow, name: 'Cotton shirts', product: 'textiles', country: 'US', hs_code: '61091000' }
  const seedTextiles = () => { seed(); h.rows.shipments = [textiles] }
  const seedNone = () => { seed(); h.rows.shipments = [] }

  it('the checklist is grouped by the client shipment', async () => {
    seedTextiles()
    show(`${base}/checklist`)
    expect(await screen.findByText(/HS 61091000 to US: Cotton shirts/)).toBeInTheDocument()
    expect(h.writes).toEqual([])
  })

  it('the risk screen scores the client shipment', async () => {
    seedTextiles()
    show(`${base}/risk`)
    expect((await screen.findAllByText(/HS 61091000 to US/)).length).toBeGreaterThan(0)
  })

  it('the home summarises the client shipments and asks for their alerts', async () => {
    seedTextiles()
    show()
    expect(await screen.findByText('1 shipment, 1 market')).toBeInTheDocument()
    await waitFor(() => expect(api.alerts.at(-1)).toEqual([['EU', 'US', 'IN'], ['textiles']]))
  })

  it.each([
    ['/checklist', 'Add a shipment to see its checklist'],
    ['', 'No open shipments'],
  ])('with no shipment, %s shows its empty state and never the saved steel', async (path, empty) => {
    seedNone()
    show(`${base}${path}`)
    expect(await screen.findByText(empty)).toBeInTheDocument()
    expect(screen.queryByText(/Steel & Iron Products/)).toBeNull()
  })
})
