// The one "pick a shipment first" shell (Phase 8, D-05 to D-08). Only the two network edges are
// mocked: the company's shipment list (RLS-scoped, so an id outside it is not in it) and the
// invoice read. The derivation and the routing run for real.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { invoiceDocumentFromRows, type InvoiceDocument } from '@/lib/invoice-documents'

const h = vi.hoisted(() => ({
  list: { shipments: [] as unknown[], loadFailed: false, loading: false },
  loadInvoicesFor: vi.fn(),
}))

vi.mock('@/components/views/ShipmentPicker', async () => {
  const actual = await vi.importActual<typeof import('@/components/views/ShipmentPicker')>('@/components/views/ShipmentPicker')
  return { ...actual, useToolShipments: () => h.list }
})
vi.mock('@/components/shipment/records', async () => {
  const actual = await vi.importActual<typeof import('@/components/shipment/records')>('@/components/shipment/records')
  return { ...actual, loadInvoicesFor: h.loadInvoicesFor }
})

import { ShipmentToolShell } from './ShipmentToolShell'

const SHIP = (id: string, name: string) => ({
  id, name, date: '2026-09-01', date_source: 'entered', shipping_bill_no: null, hs_code: '72081000',
  shipment_value: null, value_currency: null, status: 'pending', product: 'Steel coils', country: 'Germany',
  buyer_name: 'Muller Stahl GmbH', buyer_id: null,
})
const S1 = SHIP('s-1', 'Steel to Hamburg')
const S2 = SHIP('s-2', 'Steel to Lyon')

function inv(id: string, number: string, currency: string, amount: number): InvoiceDocument {
  return invoiceDocumentFromRows(
    { id, kind: 'commercial', status: 'issued', invoice_number: number, currency, buyer_country: 'Germany' },
    [{ invoice_id: id, line_no: 1, hs_code: '72081000', quantity: 1, unit_price: amount, amount }],
  )
}
const INV_12 = inv('i-12', 'INV-12', 'USD', 45000)
const INV_13 = inv('i-13', 'INV-13', 'EUR', 1000)

function Body({ needs = ['amount'] as ('amount' | 'hs' | 'buyerCountry')[], fixed, onGoShipments }: {
  needs?: ('amount' | 'hs' | 'buyerCountry')[]; fixed?: string; onGoShipments?: () => void
}) {
  return (
    <ShipmentToolShell companyId="co-1" needs={needs} fixedShipmentId={fixed} onGoShipments={onGoShipments}>
      {(input, ctx) => (
        <p data-testid="body">
          {ctx.shipment.name}|{input.amount?.state === 'ready' ? `${input.amount.value.source} ${input.amount.value.currency} ${input.amount.value.amount}` : 'no amount'}
        </p>
      )}
    </ShipmentToolShell>
  )
}

function at(url: string, ui = <Body />) {
  return render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>)
}

beforeEach(() => {
  cleanup()
  h.list = { shipments: [S1, S2], loadFailed: false, loading: false }
  h.loadInvoicesFor.mockReset()
  h.loadInvoicesFor.mockImplementation(async (id: string) => (id === 's-1' ? [INV_12] : [INV_12, INV_13]))
})

describe('ShipmentToolShell: empty states (D-06)', () => {
  it('with no shipments says Add a shipment first, offers Shipments, and shows no picker and no body', async () => {
    h.list = { shipments: [], loadFailed: false, loading: false }
    const go = vi.fn()
    at('/rodtep', <Body onGoShipments={go} />)
    expect(screen.getByText('Add a shipment first')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByTestId('body')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Shipments' }))
    expect(go).toHaveBeenCalledTimes(1)
  })

  it('with shipments but none picked shows only the picker and Pick a shipment to start', () => {
    at('/rodtep')
    expect(screen.getByRole('combobox', { name: 'Shipment' })).toBeInTheDocument()
    expect(screen.getByText('Pick a shipment to start')).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
    expect(h.loadInvoicesFor).not.toHaveBeenCalled()
  })

  it('treats a ?shipment= id that is not in the RLS-scoped list as not found: picker only, id never looked up (T-08-15)', () => {
    at('/rodtep?shipment=other-company-id')
    expect(screen.getByText('Pick a shipment to start')).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
    expect(h.loadInvoicesFor).not.toHaveBeenCalled()
  })

  it('shows the failure sentence, not an empty state, when the shipment list does not load', () => {
    h.list = { shipments: [], loadFailed: true, loading: false }
    at('/rodtep')
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your shipments.")
    expect(screen.queryByText('Add a shipment first')).toBeNull()
  })

  it('shows a loading state, not the empty state, while the list loads', () => {
    h.list = { shipments: [], loadFailed: false, loading: true }
    const { container } = at('/rodtep')
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByText('Add a shipment first')).toBeNull()
  })
})

describe('ShipmentToolShell: a picked shipment', () => {
  it('opens on ?shipment=ID with that shipment selected and its invoice amount in its own currency with its number as the source', async () => {
    at('/rodtep?shipment=s-1')
    expect(await screen.findByTestId('body')).toHaveTextContent('Steel to Hamburg|Invoice INV-12 USD 45000')
    expect(screen.getByRole('combobox', { name: 'Shipment' })).toHaveValue('s-1')
  })

  it('picking from the picker loads that shipment', async () => {
    at('/rodtep')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Shipment' }), 's-1')
    expect(await screen.findByTestId('body')).toHaveTextContent('Steel to Hamburg')
    expect(h.loadInvoicesFor).toHaveBeenCalledWith('s-1')
  })

  it('shows the failure sentence with a retry when the invoices do not load, never the body', async () => {
    h.loadInvoicesFor.mockRejectedValueOnce(new Error('down'))
    at('/rodtep?shipment=s-1')
    expect(await screen.findByText("Couldn't load invoices.")).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
    expect(await screen.findByTestId('body')).toBeInTheDocument()
  })

  it('works with no router around it (the ids then come from the picker only)', async () => {
    render(<Body />)
    expect(screen.getByText('Pick a shipment to start')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Shipment' }), 's-1')
    expect(await screen.findByTestId('body')).toBeInTheDocument()
  })
})

describe('ShipmentToolShell: required choices (D-08)', () => {
  it('asks which invoice when there are two, shows no default and hides the body until one is chosen', async () => {
    at('/rodtep?shipment=s-2')
    const choice = await screen.findByRole('combobox', { name: 'Invoice' })
    expect(choice).toHaveValue('')
    expect(screen.queryByTestId('body')).toBeNull()
    await userEvent.selectOptions(choice, 'i-13')
    await waitFor(() => expect(screen.getByTestId('body')).toHaveTextContent('Invoice INV-13 EUR 1000'))
  })

  it('forgets the choice when another shipment is picked', async () => {
    at('/rodtep?shipment=s-2')
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Invoice' }), 'i-13')
    await screen.findByTestId('body')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Shipment' }), 's-1')
    expect(await screen.findByTestId('body')).toHaveTextContent('Steel to Hamburg|Invoice INV-12')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Shipment' }), 's-2')
    expect(await screen.findByRole('combobox', { name: 'Invoice' })).toHaveValue('')
    expect(screen.queryByTestId('body')).toBeNull()
  })

  it('a tool that needs no value is not asked, even with two invoices', async () => {
    at('/rodtep?shipment=s-2', <Body needs={[]} />)
    expect(await screen.findByTestId('body')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Invoice' })).toBeNull()
  })

  it('says No invoice yet and hides the body when the tool needs an amount and there is none', async () => {
    h.loadInvoicesFor.mockResolvedValue([])
    at('/rodtep?shipment=s-1')
    expect(await screen.findByText('No invoice yet')).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
  })
})

describe('ShipmentToolShell: fixed shipment (embedded use, Pitfall 9)', () => {
  it('renders no picker and the body for that shipment', async () => {
    at('/shipments/s-1', <Body fixed="s-1" />)
    expect(await screen.findByTestId('body')).toHaveTextContent('Steel to Hamburg')
    expect(screen.queryByRole('combobox', { name: 'Shipment' })).toBeNull()
  })

  it('ignores ?shipment= and says nothing is found for an id outside the list', () => {
    at('/x?shipment=s-2', <Body fixed="gone" />)
    expect(screen.queryByTestId('body')).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Shipment' })).toBeNull()
  })
})

describe('ShipmentToolShell: a filtered list (08-06, OQ3)', () => {
  const EU_OPEN = { ...SHIP('s-eu', 'Steel to Hamburg'), country: 'EU', status: 'pending' }
  const EU_DONE = { ...SHIP('s-done', 'Old steel to Lyon'), country: 'EU', status: 'delivered' }
  const US_OPEN = { ...SHIP('s-us', 'Steel to Texas'), country: 'US', status: 'pending' }
  const euOpen = (s: { country: string | null; status: string | null }) => s.country === 'EU' && s.status !== 'delivered'

  function Filtered() {
    return (
      <ShipmentToolShell companyId="co-1" needs={[]} filter={euOpen} noMatchText="No shipment to the EU yet">
        {(_input, ctx) => <p data-testid="body">{ctx.shipment.name}</p>}
      </ShipmentToolShell>
    )
  }

  it('lists only the shipments the filter keeps', async () => {
    h.list = { shipments: [EU_OPEN, EU_DONE, US_OPEN], loadFailed: false, loading: false }
    at('/eu-compliance', <Filtered />)
    const names = within(screen.getByRole('combobox', { name: 'Shipment' })).getAllByRole('option').map(o => o.textContent)
    expect(names.some(n => n?.includes('Steel to Hamburg'))).toBe(true)
    expect(names.some(n => n?.includes('Old steel to Lyon'))).toBe(false)
    expect(names.some(n => n?.includes('Steel to Texas'))).toBe(false)
  })

  it('says so, with no picker and no body, when shipments exist but none match', () => {
    h.list = { shipments: [EU_DONE, US_OPEN], loadFailed: false, loading: false }
    at('/eu-compliance', <Filtered />)
    expect(screen.getByText('No shipment to the EU yet')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByTestId('body')).toBeNull()
  })

  it('treats an id the filter removed as not found, never as a pick', () => {
    h.list = { shipments: [EU_OPEN, US_OPEN], loadFailed: false, loading: false }
    at('/eu-compliance?shipment=s-us', <Filtered />)
    expect(screen.getByText('Pick a shipment to start')).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
    expect(h.loadInvoicesFor).not.toHaveBeenCalled()
  })

  it('with no shipments at all still says Add a shipment first', () => {
    h.list = { shipments: [], loadFailed: false, loading: false }
    at('/eu-compliance', <Filtered />)
    expect(screen.getByText('Add a shipment first')).toBeInTheDocument()
  })
})

describe('ShipmentToolShell: a tool that needs the product and destination (08-06, D-06)', () => {
  function NeedsFacts() {
    return (
      <ShipmentToolShell companyId="co-1" needs={[]} needsFacts>
        {(input) => <p data-testid="body">{input.product}|{input.destination}</p>}
      </ShipmentToolShell>
    )
  }

  it('draws the body when the shipment has both', async () => {
    at('/label-validator?shipment=s-1', <NeedsFacts />)
    expect(await screen.findByTestId('body')).toHaveTextContent('Steel coils|Germany')
  })

  it('names what is missing and draws no body when the shipment has no destination', async () => {
    h.list = { shipments: [{ ...S1, country: null }], loadFailed: false, loading: false }
    at('/label-validator?shipment=s-1', <NeedsFacts />)
    expect(await screen.findByText(/no product or destination yet/i)).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
  })
})

describe('ShipmentToolShell: an optional value (08-06)', () => {
  const NOBUYER = { ...S1, country: null }
  function Optional() {
    return (
      <ShipmentToolShell companyId="co-1" needs={['buyerCountry']} optional={['buyerCountry']}>
        {(input) => <p data-testid="body">{input.buyerCountry?.state === 'none' ? 'nothing to start from' : 'has a country'}</p>}
      </ShipmentToolShell>
    )
  }

  it('draws the body with nothing for the value when there is none, instead of stopping', async () => {
    h.list = { shipments: [NOBUYER], loadFailed: false, loading: false }
    h.loadInvoicesFor.mockResolvedValue([])
    at('/contract-review?shipment=s-1', <Optional />)
    expect(await screen.findByTestId('body')).toHaveTextContent('nothing to start from')
  })

  it('still asks first when the optional value has several options', async () => {
    h.loadInvoicesFor.mockResolvedValue([
      invoiceDocumentFromRows(
        { id: 'a', kind: 'commercial', status: 'issued', invoice_number: 'A', currency: 'USD', buyer_country: 'Germany' },
        [{ invoice_id: 'a', line_no: 1, hs_code: '72081000', quantity: 1, unit_price: 1, amount: 1 }],
      ),
      invoiceDocumentFromRows(
        { id: 'b', kind: 'commercial', status: 'issued', invoice_number: 'B', currency: 'USD', buyer_country: 'France' },
        [{ invoice_id: 'b', line_no: 1, hs_code: '72081000', quantity: 1, unit_price: 1, amount: 1 }],
      ),
    ])
    at('/contract-review?shipment=s-1', <Optional />)
    expect(await screen.findByRole('combobox', { name: 'Buyer country' })).toBeInTheDocument()
    expect(screen.queryByTestId('body')).toBeNull()
  })
})
