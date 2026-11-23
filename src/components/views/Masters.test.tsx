// Characterization of the Masters screen as it stands at 7eb7179, before the restyle and
// before the action wrapper moves into the shared useRun hook (02.3-01). Every path a user
// can take is pinned by what they see and by the exact arguments of every write. The
// lib's own validators run for real (importOriginal), so the messages shown are the
// messages the lib produces; only the three network functions are replaced. The restyle
// in 02.3-04 rewrites the selectors RED-first; this suite is what proves the saves,
// validation messages, deletes and error paths still work after it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'
import { isoDatesIn, pageText } from '@/test/rendered-dates'
import type { Buyer, Product, BankAccount, Signatory, Masters as MasterData } from '@/lib/masters'

vi.mock('@/lib/masters', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/masters')>()
  return { ...actual, loadMasters: vi.fn(), saveMaster: vi.fn(), deleteMaster: vi.fn() }
})

import { loadMasters, saveMaster, deleteMaster } from '@/lib/masters'
import { Masters } from './Masters'

const load = vi.mocked(loadMasters)
const save = vi.mocked(saveMaster)
const del = vi.mocked(deleteMaster)

const acme: Buyer = {
  id: 'b1', name: 'Acme GmbH', address: '1 Harbour Road', country: 'DE', taxId: 'DE123456789',
  paymentTerms: '30 days', currency: 'EUR', incoterm: 'FOB',
}
// A currency the select does not list: it must stay selected when this buyer is edited.
const globex: Buyer = {
  id: 'b2', name: 'Globex Ltd', address: null, country: 'GB', taxId: null, paymentTerms: null, currency: 'XYZ', incoterm: null,
}
const yarn: Product = { id: 'p1', description: 'Cotton yarn', hsCode: '520512', uom: 'KGS', unitPrice: null }
const fabric: Product = { id: 'p2', description: 'Cotton fabric', hsCode: '520811', uom: 'MTR', unitPrice: 0 }
const mainBank: BankAccount = {
  id: 'k1', bankName: 'State Bank', branch: 'Fort', accountNumber: '111222333', ifsc: 'SBIN0001234', swift: 'SBININBB',
  adCode: null, isDefault: true,
}
const otherBank: BankAccount = {
  id: 'k2', bankName: 'HDFC Bank', branch: null, accountNumber: '444555666', ifsc: null, swift: null, adCode: null, isDefault: false,
}
const director: Signatory = { id: 's1', name: 'R Shah', designation: 'Director', isDefault: true }

const FIXTURES: MasterData = {
  buyers: [acme, globex],
  products: [yarn, fabric],
  banks: [mainBank, otherBank],
  signatories: [director],
}

beforeEach(() => {
  load.mockReset()
  save.mockReset()
  del.mockReset()
  load.mockResolvedValue(FIXTURES)
  save.mockResolvedValue(undefined)
  del.mockResolvedValue(undefined)
  setViewport(1280)
})
afterEach(() => {
  // Unmount first, while the matchMedia stub still answers; restoreAllMocks wipes it.
  cleanup()
  vi.restoreAllMocks()
  resetViewport()
})

async function openScreen() {
  const user = userEvent.setup()
  render(<Masters companyId="c1" />)
  await screen.findByText('Acme GmbH')
  return user
}

const tab = (name: string) => screen.getByRole('tab', { name })
const button = (name: string) => screen.getByRole('button', { name })
const buttons = (name: string) => screen.getAllByRole('button', { name })

/** A promise the test settles itself, to hold a write in flight. */
function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('Masters, before the restyle (characterization)', () => {
  it('asks to sign in and does not load anything without a company', () => {
    render(<Masters companyId={null} />)
    expect(screen.getByText('Sign in to manage masters.')).toBeInTheDocument()
    expect(load).not.toHaveBeenCalled()
  })

  it('shows the four tabs with their counts and lists the buyers', async () => {
    await openScreen()
    expect(load).toHaveBeenCalledWith('c1')
    expect(tab('Buyers (2)')).toBeInTheDocument()
    expect(tab('Products (2)')).toBeInTheDocument()
    expect(tab('Bank accounts (2)')).toBeInTheDocument()
    expect(tab('Signatories (1)')).toBeInTheDocument()
    expect(screen.getByText('Acme GmbH')).toBeInTheDocument()
    expect(screen.getByText('Globex Ltd')).toBeInTheDocument()
    expect(screen.queryByText('default')).not.toBeInTheDocument()
  })

  it('marks the default bank account and lists each tab\'s own rows', async () => {
    const user = await openScreen()
    await user.click(tab('Bank accounts (2)'))
    expect(screen.getByText('State Bank · 111222333')).toBeInTheDocument()
    expect(screen.getByText('HDFC Bank · 444555666')).toBeInTheDocument()
    expect(screen.getAllByText('default')).toHaveLength(1)
    await user.click(tab('Products (2)'))
    expect(screen.getByText('Cotton yarn')).toBeInTheDocument()
    expect(screen.getByText('HS 520512 · KGS')).toBeInTheDocument()
    expect(screen.getByText('HS 520811 · MTR · @ 0')).toBeInTheDocument()
    await user.click(tab('Signatories (1)'))
    expect(screen.getByText('R Shah')).toBeInTheDocument()
    expect(screen.getByText('default')).toBeInTheDocument()
  })

  it('closes the open form and clears a shown message when another tab is picked', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.click(button('Save'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('New buyer')).toBeInTheDocument()
    await user.click(tab('Products (2)'))
    expect(screen.queryByText('New buyer')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(button('Add product')).toBeInTheDocument()
  })

  it('adds a buyer: exact write, "Buyer saved", form closed, list loaded again', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    expect(screen.getByText('New buyer')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Buyer name/), 'Acme GmbH')
    await user.type(screen.getByLabelText(/^Country/), 'DE')
    await user.click(button('Save'))
    expect(await screen.findByRole('status')).toHaveTextContent('Buyer saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('buyers', 'c1', null, {
      name: 'Acme GmbH', address: null, country: 'DE', tax_id: null, payment_terms: null, currency: null, incoterm: null,
    })
    expect(screen.queryByText('New buyer')).not.toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('edits a buyer: the form is filled and the save carries that buyer\'s id', async () => {
    const user = await openScreen()
    await user.click(buttons('Edit')[0])
    expect(screen.getByText('Edit buyer')).toBeInTheDocument()
    expect((screen.getByLabelText(/^Buyer name/) as HTMLInputElement).value).toBe('Acme GmbH')
    expect((screen.getByLabelText(/^Country/) as HTMLInputElement).value).toBe('DE')
    expect((screen.getByLabelText(/^Address/) as HTMLTextAreaElement).value).toBe('1 Harbour Road')
    expect((screen.getByLabelText(/^Default currency/) as HTMLSelectElement).value).toBe('EUR')
    expect((screen.getByLabelText(/^Default Incoterm/) as HTMLSelectElement).value).toBe('FOB')
    await user.click(button('Save'))
    expect(await screen.findByRole('status')).toHaveTextContent('Buyer saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('buyers', 'c1', 'b1', {
      name: 'Acme GmbH', address: '1 Harbour Road', country: 'DE', tax_id: 'DE123456789',
      payment_terms: '30 days', currency: 'EUR', incoterm: 'FOB',
    })
  })

  it('keeps a stored select value that is not among the options selected', async () => {
    const user = await openScreen()
    await user.click(buttons('Edit')[1])
    const select = screen.getByLabelText(/^Default currency/) as HTMLSelectElement
    expect(select.value).toBe('XYZ')
    expect(Array.from(select.options).map(o => o.value)).toContain('XYZ')
  })

  it('shows the lib\'s validation messages one per line and writes nothing', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.click(button('Save'))
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe('Buyer name is required\nCountry is required')
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByText('New buyer')).toBeInTheDocument()
  })

  it('shows the raw error text of a rejected save and keeps the typed values', async () => {
    save.mockRejectedValue(new Error('duplicate key value violates unique constraint'))
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.type(screen.getByLabelText(/^Buyer name/), 'Acme GmbH')
    await user.type(screen.getByLabelText(/^Country/), 'DE')
    await user.click(button('Save'))
    expect(await screen.findByRole('alert')).toHaveTextContent('duplicate key value violates unique constraint')
    expect(screen.getByText('New buyer')).toBeInTheDocument()
    expect((screen.getByLabelText(/^Buyer name/) as HTMLInputElement).value).toBe('Acme GmbH')
    expect((screen.getByLabelText(/^Country/) as HTMLInputElement).value).toBe('DE')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('disables Save and Cancel while a save is held, and settles when it answers', async () => {
    const held = deferred()
    save.mockReturnValue(held.promise)
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.type(screen.getByLabelText(/^Buyer name/), 'Acme GmbH')
    await user.type(screen.getByLabelText(/^Country/), 'DE')
    await user.click(button('Save'))
    await waitFor(() => expect(button('Save')).toBeDisabled())
    expect(button('Cancel')).toBeDisabled()
    held.resolve()
    expect(await screen.findByRole('status')).toHaveTextContent('Buyer saved')
    expect(screen.queryByText('New buyer')).not.toBeInTheDocument()
  })

  it('cancels the form and clears the message', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.click(button('Save'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await user.click(button('Cancel'))
    expect(screen.queryByText('New buyer')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('validates and saves a product', async () => {
    const user = await openScreen()
    await user.click(tab('Products (2)'))
    await user.click(button('Add product'))
    await user.click(button('Save'))
    expect(screen.getByRole('alert').textContent).toBe(
      'Description is required\nHS code must be 4 to 8 digits\nUnit is required',
    )
    expect(save).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText(/^Description of goods/), 'Silk scarf')
    await user.type(screen.getByLabelText(/^HS code/), '6214 10')
    await user.type(screen.getByLabelText(/^Unit \*/), 'PCS')
    await user.type(screen.getByLabelText(/^Default unit price/), '12.5')
    await user.click(button('Save'))
    expect(await screen.findByRole('status')).toHaveTextContent('Product saved')
    expect(save).toHaveBeenCalledWith('products', 'c1', null, {
      description: 'Silk scarf', hs_code: '621410', uom: 'PCS', unit_price: 12.5,
    })
  })

  it('validates and saves a bank account, with the default box', async () => {
    const user = await openScreen()
    await user.click(tab('Bank accounts (2)'))
    await user.click(button('Add bank account'))
    await user.click(button('Save'))
    expect(screen.getByRole('alert').textContent).toBe('Bank name is required\nAccount number is required')
    expect(save).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText(/^Bank \*/), 'Axis Bank')
    await user.type(screen.getByLabelText(/^Account number/), '9100 2000')
    await user.click(screen.getByLabelText('Fill into new invoices'))
    await user.click(button('Save'))
    // The default badge is also a status, so find the message by its text.
    expect(await screen.findByText('Bank account saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith('bank_accounts', 'c1', null, {
      bank_name: 'Axis Bank', branch: null, account_number: '91002000', ifsc: null, swift: null, ad_code: null, is_default: true,
    })
  })

  it('validates and saves a signatory', async () => {
    const user = await openScreen()
    await user.click(tab('Signatories (1)'))
    await user.click(button('Add signatory'))
    await user.click(button('Save'))
    expect(screen.getByRole('alert').textContent).toBe('Signatory name is required')
    expect(save).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText(/^Name/), 'A Mehta')
    await user.type(screen.getByLabelText(/^Designation/), 'Proprietor')
    await user.click(button('Save'))
    expect(await screen.findByText('Signatory saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith('signatories', 'c1', null, { name: 'A Mehta', designation: 'Proprietor', is_default: false })
  })

  it('deletes nothing when the confirm is declined', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const user = await openScreen()
    await user.click(buttons('Delete')[0])
    expect(confirm).toHaveBeenCalledWith('Delete Acme GmbH? Invoices that used it keep their own copy.')
    expect(del).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('deletes through the native confirm: exact write, "Deleted", list loaded again', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = await openScreen()
    await user.click(buttons('Delete')[0])
    expect(confirm).toHaveBeenCalledWith('Delete Acme GmbH? Invoices that used it keep their own copy.')
    expect(await screen.findByRole('status')).toHaveTextContent('Deleted')
    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('buyers', 'b1')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('shows the raw error text of a rejected delete and keeps the row', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    del.mockRejectedValue(new Error('row is still referenced'))
    const user = await openScreen()
    await user.click(buttons('Delete')[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('row is still referenced')
    expect(screen.getByText('Acme GmbH')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('known gap (02.3-04): a failed load also shows the empty sentence', async () => {
    load.mockRejectedValue(new Error('permission denied'))
    render(<Masters companyId="c1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('permission denied')
    expect(screen.getByText('No buyers yet.')).toBeInTheDocument()
  })

  it('prints no ISO date anywhere on the loaded screen', async () => {
    await openScreen()
    expect(isoDatesIn(pageText())).toEqual([])
  })
})
