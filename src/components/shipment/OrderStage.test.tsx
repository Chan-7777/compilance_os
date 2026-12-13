import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Buyer } from '@/lib/masters'
import type { Shipment } from '@/types'

vi.mock('@/lib/masters', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/masters')>()
  return { ...actual, loadShipmentBuyer: vi.fn(), linkShipmentBuyer: vi.fn(), addBuyer: vi.fn() }
})

import { addBuyer, linkShipmentBuyer, loadShipmentBuyer } from '@/lib/masters'
import { OrderStage } from './OrderStage'
import { ShipmentPageContext } from './page-context'

const load = vi.mocked(loadShipmentBuyer)
const linkBuyer = vi.mocked(linkShipmentBuyer)
const add = vi.mocked(addBuyer)
const master: Buyer = {
  id: 'b1', name: 'ACME GmbH.', address: null, country: 'Germany', taxId: null, paymentTerms: null, currency: null, incoterm: null,
}
const shipment = {
  id: 's1', name: 'Batch 1', product: 'steel', country: 'EU', date: '2026-01-10', status: 'pending', buyerName: 'acme gmbh',
} as Shipment

function show() {
  return render(
    <ShipmentPageContext.Provider value={{ lockedViews: new Set(), onUpgrade: () => {}, companyId: 'c1' }}>
      <OrderStage shipment={shipment} companyProfile={{ name: 'X', size: 'small' }} toolOpen={() => false} onToggleTool={() => {}} />
    </ShipmentPageContext.Provider>,
  )
}

beforeEach(() => {
  load.mockReset().mockResolvedValue({ buyerId: null, name: 'acme gmbh', masters: [master] })
  linkBuyer.mockReset().mockResolvedValue()
  add.mockReset()
})

describe('OrderStage buyer link', () => {
  it('shows an unlinked old buyer and links the existing master on click', async () => {
    show()
    expect(await screen.findByText('Not linked to Masters')).toBeInTheDocument()
    expect(linkBuyer).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Use it' }))
    expect(linkBuyer).toHaveBeenCalledWith('s1', 'b1')
    await waitFor(() => expect(screen.queryByText('Not linked to Masters')).toBeNull())
    expect(add).not.toHaveBeenCalled()
  })

  it('keeps the offer and says so when the link writes nothing', async () => {
    linkBuyer.mockRejectedValue(new Error("Couldn't link the buyer. Reload and try again."))
    show()
    await userEvent.click(await screen.findByRole('button', { name: 'Use it' }))
    expect(await screen.findByText("Couldn't link the buyer. Reload and try again.")).toBeInTheDocument()
    expect(screen.getByText('Not linked to Masters')).toBeInTheDocument()
  })

  it('shows nothing for a linked shipment', async () => {
    load.mockResolvedValue({ buyerId: 'b1', name: 'acme gmbh', masters: [master] })
    show()
    await waitFor(() => expect(load).toHaveBeenCalled())
    expect(screen.queryByText('Not linked to Masters')).toBeNull()
  })
})
