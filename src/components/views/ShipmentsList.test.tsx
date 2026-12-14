import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'
import { ShipmentsList, type ShipmentsListProps } from './ShipmentsList'
import { loadRealisedShipmentIds } from '@/lib/stage-write'
import { localToday } from '@/lib/date'
import type { CompanyProfile, Shipment } from '@/types'
import {
  RISK_TITLE,
  shipmentStatusLabel,
  shipmentStatusTone,
  gateBadge,
  sanctionsBadge,
  riskBand,
} from './ShipmentsList.helpers'

vi.mock('@/lib/stage-write', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stage-write')>()),
  loadRealisedShipmentIds: vi.fn(),
}))

// Pure helpers behind the Shipments list (02.4-04). The component itself is tested
// through Shipments.test.tsx, where it renders with the real panels.

describe('riskBand', () => {
  it('a missing, zero or negative score has no band', () => {
    expect(riskBand(undefined)).toBeNull()
    expect(riskBand(0)).toBeNull()
    expect(riskBand(-3)).toBeNull()
  })

  it('1 to 29 is Low (success)', () => {
    expect(riskBand(1)).toEqual({ label: 'Low', tone: 'success' })
    expect(riskBand(29)).toEqual({ label: 'Low', tone: 'success' })
  })

  it('30 to 59 is Medium (warning)', () => {
    expect(riskBand(30)).toEqual({ label: 'Medium', tone: 'warning' })
    expect(riskBand(59)).toEqual({ label: 'Medium', tone: 'warning' })
  })

  it('60 and over is High (danger)', () => {
    expect(riskBand(60)).toEqual({ label: 'High', tone: 'danger' })
    expect(riskBand(100)).toEqual({ label: 'High', tone: 'danger' })
  })
})

describe('shipmentStatusLabel', () => {
  it('turns underscores into spaces and capitalises the first letter only', () => {
    expect(shipmentStatusLabel('in_progress')).toBe('In progress')
    expect(shipmentStatusLabel('in_transit')).toBe('In transit')
    expect(shipmentStatusLabel('delivered')).toBe('Delivered')
    expect(shipmentStatusLabel('preparing')).toBe('Preparing')
    expect(shipmentStatusLabel('pending')).toBe('Pending')
  })

  it('an unknown value is sentence-cased', () => {
    expect(shipmentStatusLabel('on_hold')).toBe('On hold')
  })
})

describe('shipmentStatusTone', () => {
  it('delivered is success, preparing is warning', () => {
    expect(shipmentStatusTone('delivered')).toBe('success')
    expect(shipmentStatusTone('preparing')).toBe('warning')
  })

  it('in transit, in progress, pending and unknown are neutral', () => {
    expect(shipmentStatusTone('in_transit')).toBe('neutral')
    expect(shipmentStatusTone('in_progress')).toBe('neutral')
    expect(shipmentStatusTone('pending')).toBe('neutral')
    expect(shipmentStatusTone('something_else')).toBe('neutral')
  })
})

describe('gateBadge', () => {
  it('names the gate and carries its tone', () => {
    expect(gateBadge('approved')).toEqual({ label: 'Gate approved', tone: 'success' })
    expect(gateBadge('blocked')).toEqual({ label: 'Gate blocked', tone: 'danger' })
    expect(gateBadge('pending')).toEqual({ label: 'Gate pending', tone: 'warning' })
  })

  it('an unset gate shows nothing', () => {
    expect(gateBadge(undefined)).toBeNull()
    expect(gateBadge('')).toBeNull()
  })
})

describe('sanctionsBadge', () => {
  it('flag is a warning and block is danger', () => {
    expect(sanctionsBadge('flag')).toEqual({ label: 'Sanctions flag', tone: 'warning' })
    expect(sanctionsBadge('block')).toEqual({ label: 'Sanctions block', tone: 'danger' })
  })

  it('clear and unset show nothing', () => {
    expect(sanctionsBadge('clear')).toBeNull()
    expect(sanctionsBadge(undefined)).toBeNull()
  })
})

describe('RISK_TITLE', () => {
  it('says the number rates the destination, not the exporter', () => {
    expect(RISK_TITLE).toBe('Risk of this product and destination market, not a rating of your own compliance')
  })
})

// ----------------------------------------------------------------------------
// Phase 9: filters, quarter, bulk declaration and bulk close
// ----------------------------------------------------------------------------
const bill = (id: string, over: Partial<Shipment> = {}) => ({
  id, name: `Ship ${id}`, product: 'steel', country: 'DE', date: '2026-05-10', dateSource: 'shipping_bill',
  status: 'pending', shippingBillNo: `SB-${id}`, valueCurrency: 'INR', shipmentValue: 400000, ...over,
}) as Shipment

const rows = [
  bill('a'),
  bill('b', { date: '2026-08-01', shipmentValue: 500000 }),
  bill('over', { shipmentValue: 1000001 }),
  bill('typed', { dateSource: 'entered' }),
  bill('unpaid'),
  bill('done', { edpmsClosedOn: '2026-06-01', edpmsClosedHow: 'bank_marked_off' }),
]
const REALISED = new Set(['a', 'b', 'over', 'typed', 'done'])

const writerOf = () => ({ save: vi.fn().mockResolvedValue(undefined) })
function renderList(over: Partial<ShipmentsListProps> = {}) {
  const props = {
    shipments: rows, companyProfile: { name: 'Acme', products: [] } as unknown as CompanyProfile,
    onOpen: vi.fn(), companyId: 'co', writer: writerOf(), onClosed: vi.fn(), ...over,
  }
  render(<ShipmentsList {...props} />)
  return props
}
const openReady = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^Ready to close/ }))
  await screen.findByRole('button', { name: 'Select all eligible' })
}
// jsdom renders the table layout; names are on the opener buttons.
const shown = () => rows.filter((r) => screen.queryByRole('button', { name: r.name })).map((r) => r.id)
const box = (id: string) => screen.getByRole('checkbox', { name: `Select Ship ${id}` })

describe('ShipmentsList closure filters (Phase 9)', () => {
  beforeEach(() => { vi.mocked(loadRealisedShipmentIds).mockReset().mockResolvedValue(REALISED) })
  afterEach(cleanup)

  it('Active hides closed shipments, Closed shows only them, Ready to close needs a realised bill', async () => {
    renderList()
    expect(shown()).toEqual(['a', 'b', 'over', 'typed', 'unpaid'])
    fireEvent.click(screen.getByRole('button', { name: /^Closed/ }))
    expect(shown()).toEqual(['done'])
    await openReady()
    expect(shown()).toEqual(['a', 'b', 'over', 'typed'])
  })

  it('loading and a failed read are said, never an empty list', async () => {
    vi.mocked(loadRealisedShipmentIds).mockReturnValue(new Promise(() => {}))
    renderList()
    fireEvent.click(screen.getByRole('button', { name: /^Ready to close/ }))
    expect(screen.getByText('Loading BRC records…')).toBeInTheDocument()
    cleanup()
    vi.mocked(loadRealisedShipmentIds).mockRejectedValueOnce(new Error('x')).mockResolvedValue(REALISED)
    renderList()
    fireEvent.click(screen.getByRole('button', { name: /^Ready to close/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Retry loading' }))
    expect(await screen.findByRole('button', { name: 'Select all eligible' })).toBeInTheDocument()
  })

  it('the quarter filter uses only dates that came from the shipping bill', async () => {
    renderList()
    await openReady()
    fireEvent.change(screen.getByLabelText('Quarter'), { target: { value: '2026-04' } })
    expect(shown()).toEqual(['a', 'over'])
  })

  it('only declaration-eligible rows can be selected; others say why', async () => {
    renderList()
    await openReady()
    expect(box('a')).toBeEnabled()
    expect(box('over')).toBeDisabled()
    expect(screen.getByText('Over Rs 10 lakh: your bank marks it off after realisation.')).toBeInTheDocument()
  })

  it('print writes nothing; cancel writes nothing; Mark closed is one call with every id', async () => {
    const doc = { write: vi.fn(), close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue({ document: doc } as unknown as Window)
    const props = renderList()
    await openReady()
    fireEvent.click(box('a'))
    fireEvent.click(box('b'))
    expect(screen.getByText('2 selected, ₹9,00,000 in total')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Print declaration' }))
    expect(doc.write).toHaveBeenCalledWith(expect.stringContaining('SB-b'))
    open.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Mark 2 closed' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep open' }))
    expect(props.writer!.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Mark 2 closed' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark 2 closed' }))
    await waitFor(() => expect(props.onClosed).toHaveBeenCalled())
    expect(props.writer!.save).toHaveBeenCalledTimes(1)
    expect(props.writer!.save).toHaveBeenCalledWith(['a', 'b'], {
      edpms_closed_on: localToday(), edpms_closed_how: 'exporter_declaration', edpms_closure_ref: null,
    })
  })

  it('a failed bulk close says nothing was saved', async () => {
    renderList({ writer: { save: vi.fn().mockRejectedValue(new Error('x')) } })
    await openReady()
    fireEvent.click(screen.getByRole('button', { name: 'Select all eligible' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mark 3 closed' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark 3 closed' }))
    expect(await screen.findByText('Nothing was saved. Try again.')).toBeInTheDocument()
  })

  it('without a writer the filters work and the checkboxes and actions are greyed', async () => {
    renderList({ writer: undefined })
    fireEvent.click(screen.getByRole('button', { name: /^Ready to close/ }))
    await screen.findByRole('checkbox', { name: 'Select Ship a' })
    expect(box('a')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Select all eligible' })).toHaveAttribute('aria-disabled', 'true')
  })
})
