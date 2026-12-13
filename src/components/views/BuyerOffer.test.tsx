import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Buyer } from '@/lib/masters'

vi.mock('@/lib/masters', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/masters')>()
  return { ...actual, addBuyer: vi.fn() }
})

import { addBuyer } from '@/lib/masters'
import { BuyerOffer } from './BuyerOffer'

const add = vi.mocked(addBuyer)
const master: Buyer = {
  id: 'b1', name: 'ACME GmbH.', address: null, country: 'Germany', taxId: null, paymentTerms: null, currency: null, incoterm: null,
}

beforeEach(() => { add.mockReset() })

describe('BuyerOffer', () => {
  it('offers a new name, writes nothing until the user adds it with a country', async () => {
    const onPicked = vi.fn()
    add.mockResolvedValue({ ...master, id: 'new', name: 'Acme GmbH' })
    render(<BuyerOffer companyId="c1" name="Acme GmbH" masters={[]} onPicked={onPicked} />)
    expect(screen.getByText('Add Acme GmbH to Masters?')).toBeInTheDocument()
    expect(add).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Add to Masters' }))
    const country = screen.getByLabelText(/Buyer country/)
    // Real countries only: no market codes.
    expect(screen.queryByRole('option', { name: 'EU' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save buyer' })).toBeDisabled()
    await userEvent.selectOptions(country, 'Germany')
    await userEvent.click(screen.getByRole('button', { name: 'Save buyer' }))

    await waitFor(() => expect(onPicked).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' })))
    expect(add).toHaveBeenCalledTimes(1)
    expect(add).toHaveBeenCalledWith('c1', expect.objectContaining({ name: 'Acme GmbH', country: 'Germany' }))
  })

  it('prefills a country it was given, but never a market code', async () => {
    const view = render(<BuyerOffer companyId="c1" name="Acme" masters={[]} initialCountry="germany" onPicked={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add to Masters' }))
    expect(screen.getByLabelText(/Buyer country/)).toHaveValue('Germany')
    view.unmount()
    render(<BuyerOffer companyId="c1" name="Acme" masters={[]} initialCountry="EU" onPicked={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add to Masters' }))
    expect(screen.getByLabelText(/Buyer country/)).toHaveValue('')
  })

  it('suggests the existing master for a near-duplicate and creates nothing', async () => {
    const onPicked = vi.fn()
    render(<BuyerOffer companyId="c1" name="acme gmbh" masters={[master]} onPicked={onPicked} />)
    expect(screen.getByText('ACME GmbH. is already in Masters. Use it?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Use it' }))
    expect(onPicked).toHaveBeenCalledWith(master)
    expect(add).not.toHaveBeenCalled()
  })

  it('shows the refusal sentence and picks nothing when the save fails', async () => {
    const onPicked = vi.fn()
    add.mockRejectedValue(new Error('A buyer with this name and country already exists.'))
    render(<BuyerOffer companyId="c1" name="Acme" masters={[]} initialCountry="Germany" onPicked={onPicked} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add to Masters' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save buyer' }))
    expect(await screen.findByText('A buyer with this name and country already exists.')).toBeInTheDocument()
    expect(onPicked).not.toHaveBeenCalled()
  })

  it('renders nothing for a blank name', () => {
    const { container } = render(<BuyerOffer companyId="c1" name="  " masters={[]} onPicked={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })
})
