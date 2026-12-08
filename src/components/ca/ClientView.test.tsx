import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CLIENT, h, reset, seed, shipmentRow } from './test-supabase'

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./test-supabase')).supabase }))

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
