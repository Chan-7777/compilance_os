// The Masters screen on the design system (02.3-04). Every path a user can take is pinned
// by what they see and by the exact arguments of every write. The lib's own validators run
// for real (importOriginal), so the messages shown are the messages the lib produces; only
// the three network functions are replaced. The suite began as the characterization of the
// screen at 7eb7179 (02.3-01); 02.3-04 rewrote the layout cases RED-first.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'
import { isoDatesIn, pageText } from '@/test/rendered-dates'
import { PAGE_TITLES } from '@/components/page-titles'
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

const SUBTITLE = 'Save your buyers, products, banks and signatories once, then fill them into invoices.'
const COPY_KEEPS =
  'The invoice keeps its own copy: changing or deleting a master here never changes an invoice already saved or issued.'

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

/** The header cells of the one table on screen. */
const headers = () => within(screen.getByRole('table')).getAllByRole('columnheader').map(h => h.textContent)
/** The body rows of the one table on screen, each as its cell texts without the Actions cell. */
const bodyRows = () =>
  within(screen.getByRole('table')).getAllByRole('row').slice(1).map(r =>
    within(r).getAllByRole('cell').slice(0, -1).map(c => c.textContent))

/** A promise the test settles itself, to hold a write in flight. */
function deferred() {
  let resolve!: () => void
  let reject!: (e: unknown) => void
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('Masters page frame', () => {
  it('without a company: one h1, the subtitle, the sign-in note, no tabs and nothing loaded', () => {
    render(<Masters companyId={null} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES.masters)
    expect(screen.getByText(SUBTITLE)).toBeInTheDocument()
    expect(screen.getByText('Sign in to manage masters.')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Masters' })).not.toBeInTheDocument()
    expect(load).not.toHaveBeenCalled()
  })

  it('with a company: one h1 "Buyers, Products, Banks & Signatories", the subtitle (at most 90 characters), no "Masters" heading', async () => {
    await openScreen()
    expect(PAGE_TITLES.masters).toBe('Buyers, Products, Banks & Signatories')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Buyers, Products, Banks & Signatories')
    expect(SUBTITLE.length).toBeLessThanOrEqual(90)
    expect(screen.getByText(SUBTITLE)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Masters' })).not.toBeInTheDocument()
  })

  it('shows the copy-keeps note verbatim in an info banner', async () => {
    await openScreen()
    expect(screen.getByText(COPY_KEEPS)).toBeInTheDocument()
  })

  it('has one primary button on screen with no form open: the header Add', async () => {
    await openScreen()
    const primaries = Array.from(document.querySelectorAll('button[data-variant="primary"]'))
    expect(primaries).toHaveLength(1)
    expect(primaries[0]).toHaveTextContent('Add buyer')
  })

  it('prints no ISO date anywhere on the loaded screen', async () => {
    await openScreen()
    expect(isoDatesIn(pageText())).toEqual([])
  })
})

describe('Masters tabs', () => {
  it('shows the four tabs with their counts, Buyers selected first, and the header Add follows the tab', async () => {
    const user = await openScreen()
    expect(load).toHaveBeenCalledWith('c1')
    expect(tab('Buyers (2)')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Products (2)')).toHaveAttribute('aria-selected', 'false')
    expect(tab('Bank accounts (2)')).toBeInTheDocument()
    expect(tab('Signatories (1)')).toBeInTheDocument()
    expect(button('Add buyer')).toBeInTheDocument()
    await user.click(tab('Products (2)'))
    expect(tab('Products (2)')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('table', { name: 'Products' })).toBeInTheDocument()
    expect(button('Add product')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add buyer' })).not.toBeInTheDocument()
    await user.click(tab('Bank accounts (2)'))
    expect(button('Add bank account')).toBeInTheDocument()
    await user.click(tab('Signatories (1)'))
    expect(button('Add signatory')).toBeInTheDocument()
  })

  it('mounts only the selected panel and moves focus with the arrow keys', async () => {
    const user = await openScreen()
    await user.click(tab('Products (2)'))
    expect(screen.queryByText('Acme GmbH')).not.toBeInTheDocument()
    expect(screen.getByText('Cotton yarn')).toBeInTheDocument()
    tab('Products (2)').focus()
    await user.keyboard('{ArrowRight}')
    expect(tab('Bank accounts (2)')).toHaveFocus()
  })

  it('counts each tab by its rows, in the order the lib returns them, and prints no count sentence', async () => {
    load.mockResolvedValue({ ...FIXTURES, buyers: [globex, acme] })
    const user = userEvent.setup()
    render(<Masters companyId="c1" />)
    await screen.findByText('Acme GmbH')
    expect(bodyRows().map(r => r[0])).toEqual(['Globex Ltd', 'Acme GmbH'])
    expect(tab('Buyers (2)')).toBeInTheDocument()
    for (const [name, n] of [['Products', 2], ['Bank accounts', 2], ['Signatories', 1]] as const) {
      await user.click(tab(`${name} (${n})`))
      expect(bodyRows()).toHaveLength(n)
    }
    expect(screen.queryByText(/\d+ (buyers|products|signatories)/)).not.toBeInTheDocument()
  })

  it('while the masters load: StateLoading, tab labels without counts, no "No ... yet"', async () => {
    load.mockReturnValue(new Promise(() => {}))
    render(<Masters companyId="c1" />)
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Buyers', 'Products', 'Bank accounts', 'Signatories'])
    expect(screen.queryByText(/^No .* yet$/)).not.toBeInTheDocument()
  })

  it('closes the open form and clears a shown message when another tab is picked', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.click(button('Save buyer'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Add buyer' })).toBeInTheDocument()
    await user.click(tab('Products (2)'))
    expect(screen.queryByRole('heading', { name: 'Add buyer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(button('Add product')).toBeInTheDocument()
  })
})

describe('Masters failed load', () => {
  it('shows only the header, the raw error and Retry loading: no tabs, counts, empty states or Add', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    load.mockRejectedValue(new Error('permission denied'))
    render(<Masters companyId="c1" />)
    expect(await screen.findByRole('alert')).toHaveTextContent('permission denied')
    expect(button('Retry loading')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES.masters)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByText(/^No .* yet$/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\(\d+\)/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Add / })).not.toBeInTheDocument()
    expect(log).toHaveBeenCalledWith('Masters load failed', expect.any(Error))
  })

  it('Retry loading pressed twice (fails, then succeeds) reads again each time and ends as one clean load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load
      .mockRejectedValueOnce(new Error('permission denied'))
      .mockRejectedValueOnce(new Error('still down'))
      .mockResolvedValueOnce(FIXTURES)
    const user = userEvent.setup()
    render(<Masters companyId="c1" />)
    await screen.findByText('permission denied')
    await user.click(button('Retry loading'))
    await screen.findByText('still down')
    expect(load).toHaveBeenCalledTimes(2)
    await user.click(button('Retry loading'))
    expect(await screen.findByRole('tab', { name: 'Buyers (2)' })).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Acme GmbH')).toBeInTheDocument()
  })
})

describe('Masters ledgers', () => {
  it('Buyers: Name, Country, Tax ID, Default currency, Default Incoterm, Actions; empty cells print a dash', async () => {
    await openScreen()
    expect(headers()).toEqual(['Name', 'Country', 'Tax ID', 'Default currency', 'Default Incoterm', 'Actions'])
    expect(bodyRows()).toEqual([
      ['Acme GmbH', 'DE', 'DE123456789', 'EUR', 'FOB'],
      ['Globex Ltd', 'GB', '—', 'XYZ', '—'],
    ])
    const taxId = screen.getByText('DE123456789')
    expect(taxId).toHaveClass('ds-id')
    expect(taxId).toHaveAttribute('title', 'DE123456789')
  })

  it('an id cell is capped at 160px (the Invoices id width) and keeps the full value in its title', async () => {
    await openScreen()
    const taxId = screen.getByText('DE123456789')
    expect(taxId.style.maxWidth).toBe('160px')
    expect(taxId).toHaveAttribute('title', 'DE123456789')
  })

  it('Products: Description, HS code, Unit, Default unit price; 0 prints 0, none prints a dash, the price is unrounded', async () => {
    load.mockResolvedValue({ ...FIXTURES, products: [yarn, fabric, { id: 'p3', description: 'Linen', hsCode: '530610', uom: 'MTR', unitPrice: 12.3456 }] })
    const user = await openScreen()
    await user.click(tab('Products (3)'))
    expect(headers()).toEqual(['Description', 'HS code', 'Unit', 'Default unit price', 'Actions'])
    expect(bodyRows()).toEqual([
      ['Cotton yarn', '520512', 'KGS', '—'],
      ['Cotton fabric', '520811', 'MTR', '0'],
      ['Linen', '530610', 'MTR', '12.3456'],
    ])
    expect(screen.getByText('520512')).toHaveClass('ds-num')
    expect(screen.getByText('12.3456')).toHaveClass('ds-num')
  })

  it('Bank accounts: the id columns, and a neutral Default badge on the default account only', async () => {
    const user = await openScreen()
    await user.click(tab('Bank accounts (2)'))
    expect(headers()).toEqual(['Bank', 'Account number', 'Branch', 'IFSC', 'SWIFT / BIC', 'AD code', 'Default', 'Actions'])
    expect(bodyRows()).toEqual([
      ['State Bank', '111222333', 'Fort', 'SBIN0001234', 'SBININBB', '—', 'Default'],
      ['HDFC Bank', '444555666', '—', '—', '—', '—', '—'],
    ])
    for (const id of ['111222333', 'SBIN0001234', 'SBININBB']) {
      expect(screen.getByText(id)).toHaveClass('ds-id')
      expect(screen.getByText(id)).toHaveAttribute('title', id)
    }
    const badges = Array.from(document.querySelectorAll('.ds-badge'))
    expect(badges).toHaveLength(1)
    expect(badges[0]).toHaveTextContent('Default')
    expect(badges[0]).toHaveAttribute('data-variant', 'neutral')
  })

  it('Signatories: Name, Designation, Default, Actions', async () => {
    const user = await openScreen()
    await user.click(tab('Signatories (1)'))
    expect(headers()).toEqual(['Name', 'Designation', 'Default', 'Actions'])
    expect(bodyRows()).toEqual([['R Shah', 'Director', 'Default']])
    expect(document.querySelector('.ds-badge')).toHaveAttribute('data-variant', 'neutral')
  })

  it('names each row action after its record, as ghost buttons', async () => {
    await openScreen()
    expect(button('Edit Acme GmbH')).toHaveAttribute('data-variant', 'ghost')
    expect(button('Delete Acme GmbH')).toHaveAttribute('data-variant', 'ghost')
    expect(button('Edit Globex Ltd')).toBeInTheDocument()
  })

  it('an empty tab shows its EmptyState with a secondary Add action', async () => {
    load.mockResolvedValue({ ...FIXTURES, signatories: [] })
    const user = userEvent.setup()
    render(<Masters companyId="c1" />)
    await user.click(await screen.findByRole('tab', { name: 'Signatories (0)' }))
    expect(screen.getByRole('heading', { name: 'No signatories yet' })).toBeInTheDocument()
    expect(screen.getByText('Save the person who signs your invoices, and mark one as the default for new invoices.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const adds = buttons('Add signatory')
    expect(adds).toHaveLength(2)
    expect(adds.map(a => a.getAttribute('data-variant')).sort()).toEqual(['primary', 'secondary'])
  })

  it('at 390px each tab is a list of cards, not a table, with the Default badge as status', async () => {
    setViewport(390)
    const user = await openScreen()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Acme GmbH')
    expect(within(items[0]).getByText('Tax ID')).toBeInTheDocument()
    expect(within(items[0]).getByRole('button', { name: 'Edit Acme GmbH' })).toBeInTheDocument()
    await user.click(tab('Bank accounts (2)'))
    const banks = screen.getAllByRole('listitem')
    expect(banks).toHaveLength(2)
    expect(within(banks[0]).getByText('State Bank')).toBeInTheDocument()
    expect(banks[0].querySelector('.ds-badge')).toHaveAttribute('data-variant', 'neutral')
    expect(banks[1].querySelector('.ds-badge')).toBeNull()
  })
})

describe('Masters delete dialog', () => {
  it('opens a ds dialog naming the record, with Keep focused first, and never calls the native confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = await openScreen()
    await user.click(button('Delete Acme GmbH'))
    const dialog = screen.getByRole('dialog', { name: 'Delete this buyer?' })
    expect(dialog).toHaveTextContent('Acme GmbH')
    expect(dialog).toHaveTextContent('Invoices that used it keep their own copy.')
    expect(dialog).toHaveTextContent("It can't be undone.")
    await waitFor(() => expect(button('Keep buyer')).toHaveFocus())
    expect(button('Delete buyer')).toHaveAttribute('data-variant', 'danger')
    expect(confirm).not.toHaveBeenCalled()
    expect(del).not.toHaveBeenCalled()
  })

  it('Keep and Escape write nothing', async () => {
    const user = await openScreen()
    await user.click(button('Delete Acme GmbH'))
    await user.click(button('Keep buyer'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(button('Delete Globex Ltd'))
    expect(screen.getByRole('dialog', { name: 'Delete this buyer?' })).toHaveTextContent('Globex Ltd')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(del).not.toHaveBeenCalled()
    expect(screen.queryByText('Deleted')).not.toBeInTheDocument()
  })

  it('Delete buyer deletes the named record, closes, shows "Deleted" and loads the list again', async () => {
    const user = await openScreen()
    await user.click(button('Delete Acme GmbH'))
    await user.click(button('Delete buyer'))
    expect(await screen.findByText('Deleted')).toBeInTheDocument()
    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('buyers', 'b1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })

  // Review WR-01/WR-02: on desktop the form sits inline above the list. Deleting the record the
  // form is editing would leave the form on a deleted id: Save then updates nothing, says
  // "Buyer saved", and for banks and signatories clears the company's default first. A failed
  // delete would also show inside the form as if the save had failed. So no row is deleted
  // while a form is open; Discard (or Save) first.
  it('row Delete buttons are disabled while the add or edit form is open, and come back when it closes', async () => {
    const user = await openScreen()
    await user.click(button('Edit Acme GmbH'))
    expect(button('Delete Acme GmbH')).toBeDisabled()
    expect(button('Delete Globex Ltd')).toBeDisabled()
    expect(button('Edit Globex Ltd')).toBeEnabled()
    await user.click(button('Discard changes'))
    expect(button('Delete Acme GmbH')).toBeEnabled()

    await user.click(button('Add buyer'))
    expect(button('Delete Globex Ltd')).toBeDisabled()
    expect(del).not.toHaveBeenCalled()
  })

  it('deletes a product, a bank account and a signatory by their own table and id', async () => {
    const user = await openScreen()
    await user.click(tab('Products (2)'))
    await user.click(button('Delete Cotton fabric'))
    expect(screen.getByRole('dialog', { name: 'Delete this product?' })).toBeInTheDocument()
    await user.click(button('Delete product'))
    await screen.findByText('Deleted')
    expect(del).toHaveBeenLastCalledWith('products', 'p2')
    await user.click(tab('Bank accounts (2)'))
    await user.click(button('Delete HDFC Bank · 444555666'))
    expect(screen.getByRole('dialog', { name: 'Delete this bank account?' })).toBeInTheDocument()
    await user.click(button('Delete bank account'))
    await waitFor(() => expect(del).toHaveBeenLastCalledWith('bank_accounts', 'k2'))
    await user.click(tab('Signatories (1)'))
    await user.click(button('Delete R Shah'))
    await user.click(button('Delete signatory'))
    await waitFor(() => expect(del).toHaveBeenLastCalledWith('signatories', 's1'))
  })

  it('while the delete runs, confirm shows loading and Keep and Escape do nothing', async () => {
    const held = deferred()
    del.mockReturnValue(held.promise)
    const user = await openScreen()
    await user.click(button('Delete Acme GmbH'))
    await user.click(button('Delete buyer'))
    await waitFor(() => expect(button('Delete buyer')).toHaveAttribute('aria-busy', 'true'))
    await user.click(button('Keep buyer'))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Delete this buyer?' })).toBeInTheDocument()
    await user.click(button('Delete buyer'))
    expect(del).toHaveBeenCalledTimes(1)
    held.resolve()
    expect(await screen.findByText('Deleted')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a rejected delete closes the dialog, keeps the row and shows the raw text in the page banner', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    del.mockRejectedValue(new Error('row is still referenced'))
    const user = await openScreen()
    await user.click(button('Delete Acme GmbH'))
    await user.click(button('Delete buyer'))
    expect(await screen.findByRole('alert')).toHaveTextContent('row is still referenced')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Acme GmbH')).toBeInTheDocument()
    expect(screen.queryByText('Deleted')).not.toBeInTheDocument()
  })
})

const panel = () => document.querySelector('.ds-form-panel') as HTMLElement
/** The labels of the open form, in order. */
const formLabels = () => Array.from(panel().querySelectorAll('label')).map(l => l.textContent)

describe('Masters add and edit form', () => {
  it('Add buyer opens a panel with its heading focused and every field of the old form in order', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    const heading = screen.getByRole('heading', { level: 2, name: 'Add buyer' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(formLabels()).toEqual([
      'Buyer name', 'Country', 'Address', 'Tax ID / EORI / VAT', 'Default payment terms', 'Default currency', 'Default Incoterm',
    ])
    expect(within(panel()).getByRole('button', { name: 'Save buyer' })).toHaveAttribute('data-variant', 'primary')
    expect(within(panel()).getByRole('button', { name: 'Discard changes' })).toBeInTheDocument()
    // The header Add stays while the form is open; the form's Save is the only other primary.
    expect(button('Add buyer')).toBeInTheDocument()
    expect(document.querySelectorAll('button[data-variant="primary"]')).toHaveLength(2)
  })

  it('the bank account form ends with a native checkbox "Fill into new invoices" in a 44px-tap label', async () => {
    const user = await openScreen()
    await user.click(tab('Bank accounts (2)'))
    await user.click(button('Add bank account'))
    expect(formLabels()).toEqual(['Bank', 'Branch', 'Account number', 'IFSC', 'SWIFT / BIC', 'AD code', 'Fill into new invoices'])
    const box = screen.getByRole('checkbox', { name: 'Fill into new invoices' })
    expect(box.closest('label')).toHaveClass('ds-tap')
    expect(screen.getByRole('heading', { name: 'Add bank account' })).toBeInTheDocument()
    expect(button('Save bank account')).toBeInTheDocument()
  })

  it('at 390px the form is a dialog named after the action', async () => {
    setViewport(390)
    const user = await openScreen()
    await user.click(button('Add buyer'))
    expect(screen.getByRole('dialog', { name: 'Add buyer' })).toBeInTheDocument()
    expect(panel()).toBeNull()
  })

  it('adds a buyer: one exact write, "Buyer saved", panel closed, list loaded again, focus back on Add buyer', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.type(screen.getByLabelText('Buyer name'), 'Acme GmbH')
    await user.type(screen.getByLabelText('Country'), 'DE')
    await user.click(button('Save buyer'))
    expect(await screen.findByText('Buyer saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('buyers', 'c1', null, {
      name: 'Acme GmbH', address: null, country: 'DE', tax_id: null, payment_terms: null, currency: null, incoterm: null,
    })
    expect(panel()).toBeNull()
    expect(load).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(button('Add buyer')).toHaveFocus())
  })

  it('edits a buyer: the form is filled, the save carries that id, Discard changes writes nothing and returns focus to Edit', async () => {
    const user = await openScreen()
    await user.click(button('Edit Acme GmbH'))
    expect(screen.getByRole('heading', { level: 2, name: 'Edit buyer' })).toBeInTheDocument()
    expect((screen.getByLabelText('Buyer name') as HTMLInputElement).value).toBe('Acme GmbH')
    expect((screen.getByLabelText('Country') as HTMLInputElement).value).toBe('DE')
    expect((screen.getByLabelText('Address') as HTMLTextAreaElement).value).toBe('1 Harbour Road')
    expect((screen.getByLabelText('Default currency') as HTMLSelectElement).value).toBe('EUR')
    expect((screen.getByLabelText('Default Incoterm') as HTMLSelectElement).value).toBe('FOB')
    await user.click(button('Discard changes'))
    expect(panel()).toBeNull()
    expect(save).not.toHaveBeenCalled()
    await waitFor(() => expect(button('Edit Acme GmbH')).toHaveFocus())
    await user.click(button('Edit Acme GmbH'))
    await user.click(button('Save buyer'))
    expect(await screen.findByText('Buyer saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith('buyers', 'c1', 'b1', {
      name: 'Acme GmbH', address: '1 Harbour Road', country: 'DE', tax_id: 'DE123456789',
      payment_terms: '30 days', currency: 'EUR', incoterm: 'FOB',
    })
  })

  it('keeps a stored select value that is not among the options selected', async () => {
    const user = await openScreen()
    await user.click(button('Edit Globex Ltd'))
    const select = screen.getByLabelText('Default currency') as HTMLSelectElement
    expect(select.value).toBe('XYZ')
    expect(Array.from(select.options).map(o => o.value)).toContain('XYZ')
  })

  it("shows the lib's validation messages one per line inside the panel and writes nothing", async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.click(button('Save buyer'))
    const alerts = screen.getAllByRole('alert')
    expect(alerts).toHaveLength(1)
    expect(panel()).toContainElement(alerts[0])
    expect(alerts[0].textContent).toBe('Buyer name is required\nCountry is required')
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Add buyer', level: 2 })).toBeInTheDocument()
  })

  it('shows the raw error text of a rejected save inside the panel and keeps every typed value', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    save.mockRejectedValue(new Error('duplicate key value violates unique constraint'))
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.type(screen.getByLabelText('Buyer name'), 'Acme GmbH')
    await user.type(screen.getByLabelText('Country'), 'DE')
    await user.click(button('Save buyer'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('duplicate key value violates unique constraint')
    expect(panel()).toContainElement(alert)
    expect((screen.getByLabelText('Buyer name') as HTMLInputElement).value).toBe('Acme GmbH')
    expect((screen.getByLabelText('Country') as HTMLInputElement).value).toBe('DE')
    expect(screen.queryByText('Buyer saved')).not.toBeInTheDocument()
  })

  it('Save shows loading while the write is held, a second click writes once, and the panel closes on success', async () => {
    const held = deferred()
    save.mockReturnValue(held.promise)
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.type(screen.getByLabelText('Buyer name'), 'Acme GmbH')
    await user.type(screen.getByLabelText('Country'), 'DE')
    await user.dblClick(button('Save buyer'))
    await waitFor(() => expect(button('Save buyer')).toHaveAttribute('aria-busy', 'true'))
    expect(button('Discard changes')).toBeDisabled()
    expect(save).toHaveBeenCalledTimes(1)
    held.resolve()
    expect(await screen.findByText('Buyer saved')).toBeInTheDocument()
    expect(panel()).toBeNull()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('Discard changes clears the message and writes nothing', async () => {
    const user = await openScreen()
    await user.click(button('Add buyer'))
    await user.click(button('Save buyer'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await user.click(button('Discard changes'))
    expect(panel()).toBeNull()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('opens from the empty state too', async () => {
    load.mockResolvedValue({ ...FIXTURES, signatories: [] })
    const user = userEvent.setup()
    render(<Masters companyId="c1" />)
    await user.click(await screen.findByRole('tab', { name: 'Signatories (0)' }))
    const secondary = buttons('Add signatory').find(b => b.getAttribute('data-variant') === 'secondary')!
    await user.click(secondary)
    expect(screen.getByRole('heading', { level: 2, name: 'Add signatory' })).toBeInTheDocument()
  })

  it('validates and saves a product', async () => {
    const user = await openScreen()
    await user.click(tab('Products (2)'))
    await user.click(button('Add product'))
    await user.click(button('Save product'))
    expect(screen.getByRole('alert').textContent).toBe(
      'Description is required\nHS code must be 4 to 8 digits\nUnit is required',
    )
    expect(save).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Description of goods'), 'Silk scarf')
    await user.type(screen.getByLabelText('HS code'), '6214 10')
    await user.type(screen.getByLabelText('Unit'), 'PCS')
    await user.type(screen.getByLabelText('Default unit price'), '12.5')
    await user.click(button('Save product'))
    expect(await screen.findByText('Product saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith('products', 'c1', null, {
      description: 'Silk scarf', hs_code: '621410', uom: 'PCS', unit_price: 12.5,
    })
  })

  it('validates and saves a bank account, with the default box', async () => {
    const user = await openScreen()
    await user.click(tab('Bank accounts (2)'))
    await user.click(button('Add bank account'))
    await user.click(button('Save bank account'))
    expect(screen.getByRole('alert').textContent).toBe('Bank name is required\nAccount number is required')
    expect(save).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Bank'), 'Axis Bank')
    await user.type(screen.getByLabelText('Account number'), '9100 2000')
    await user.click(screen.getByLabelText('Fill into new invoices'))
    await user.click(button('Save bank account'))
    expect(await screen.findByText('Bank account saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith('bank_accounts', 'c1', null, {
      bank_name: 'Axis Bank', branch: null, account_number: '91002000', ifsc: null, swift: null, ad_code: null, is_default: true,
    })
  })

  it('validates and saves a signatory', async () => {
    const user = await openScreen()
    await user.click(tab('Signatories (1)'))
    await user.click(button('Add signatory'))
    await user.click(button('Save signatory'))
    expect(screen.getByRole('alert').textContent).toBe('Signatory name is required')
    expect(save).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Name'), 'A Mehta')
    await user.type(screen.getByLabelText('Designation'), 'Proprietor')
    await user.click(button('Save signatory'))
    expect(await screen.findByText('Signatory saved')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith('signatories', 'c1', null, { name: 'A Mehta', designation: 'Proprietor', is_default: false })
  })
})
