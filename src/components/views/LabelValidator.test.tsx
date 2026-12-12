import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { LabelValidator, LabelValidatorForShipment } from './LabelValidator'
import { analyzeLabelVision } from '@/lib/api'
import { ds } from '@theme/ds'
import { LabelRuleRow } from './LabelRuleRow'
import { getLabelRulesForProduct } from '@/data/label-rules'
import type { CountryCode } from '@/types'

vi.mock('@/lib/api', () => ({
  analyzeLabelVision: vi.fn(),
}))

// The standalone checker reads the company's shipments (RLS-scoped) and the picked one's invoices.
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

const NEUTRAL_PROMPT = 'Upload a label image or answer the rules below to see a score.'

const shipments = [
  { id: 's1', name: 'Steel to Rotterdam', country: 'NL' },
  { id: 's2', name: 'Spices to Hamburg', country: 'DE' },
]

function renderView(withShipments = false) {
  return render(
    <LabelValidator
      selectedProduct="food"
      selectedCountries={['EU'] as CountryCode[]}
      shipments={withShipments ? shipments : undefined}
    />
  )
}

function firstRuleText(): string {
  return getLabelRulesForProduct('EU', 'food')[0].rule
}

function answerFirstRule() {
  fireEvent.click(screen.getByText(firstRuleText()))
}

function chooseShipment(id: string) {
  fireEvent.change(screen.getByLabelText('Shipment to link'), { target: { value: id } })
}

describe('LabelValidator neutral state', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('opens neutral: prompt shown, no verdict, no percentage', () => {
    renderView()
    expect(screen.getByText(/Upload a label image or answer the rules below/)).toBeInTheDocument()
    expect(screen.queryByText(/Non-Compliant/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/^\s*0%\s*$/)).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument()
  })

  it('switches to the scored view once one rule is answered', () => {
    renderView()
    answerFirstRule()
    expect(screen.queryByText(NEUTRAL_PROMPT)).not.toBeInTheDocument()
    expect(screen.getByText(/\d+%/)).toBeInTheDocument()
    expect(screen.getByText(/Label Compliance Score/i)).toBeInTheDocument()
  })

  it('counts an answered-as-no rule too: the decision is by answer keys, not by value', () => {
    renderView()
    // two clicks: true then false, so the key exists with a false value
    answerFirstRule()
    answerFirstRule()
    expect(screen.queryByText(NEUTRAL_PROMPT)).not.toBeInTheDocument()
    expect(screen.getByText(/Label Compliance Score/i)).toBeInTheDocument()
  })

  it('returns to neutral after Reset All', () => {
    renderView()
    answerFirstRule()
    fireEvent.click(screen.getByRole('button', { name: /reset all/i }))
    expect(screen.getByText(/Upload a label image or answer the rules below/)).toBeInTheDocument()
    expect(screen.queryByText(/Non-Compliant/i)).not.toBeInTheDocument()
  })
})

describe('LabelValidator save wording', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('saves under the unchanged key and says it is kept in this browser only', () => {
    renderView(true)
    answerFirstRule()
    chooseShipment('s1')
    fireEvent.click(screen.getByRole('button', { name: 'Save score in this browser' }))

    const stored = localStorage.getItem('label_validation_s1')
    expect(stored).not.toBeNull()
    expect(JSON.parse(stored as string)).toMatchObject({ country: 'EU', product: 'food' })
    expect(screen.getByText(/this browser only/i)).toBeInTheDocument()
    expect(screen.getByText(/not stored on the shipment record/i)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/saved to shipment record/i)
  })

  it('never says a score is saved to the shipment record before any save', () => {
    renderView(true)
    expect(document.body.textContent).not.toMatch(/saved to shipment record/i)
    expect(screen.getByRole('button', { name: 'Save score in this browser' })).toBeInTheDocument()
  })

  it('gives the save and reset buttons the 44px phone tap class', () => {
    renderView(true)
    expect(screen.getByRole('button', { name: 'Save score in this browser' })).toHaveClass('tap-44')
    expect(screen.getByRole('button', { name: /reset all/i })).toHaveClass('tap-44')
  })

  it('with no shipment chosen the save button is disabled, a hint says so, and nothing is written', () => {
    renderView(true)
    answerFirstRule()
    const save = screen.getByRole('button', { name: 'Save score in this browser' })
    expect(save).toBeDisabled()
    expect(screen.getByText('Choose a shipment first')).toBeInTheDocument()
    fireEvent.click(save)
    expect(localStorage.length).toBe(0)
  })

  it('does not save a score for a label nobody has checked yet', () => {
    renderView(true)
    chooseShipment('s1')
    const save = screen.getByRole('button', { name: 'Save score in this browser' })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(localStorage.length).toBe(0)
  })
})

describe('Label checker on the design system (02.5-06)', () => {
  const spies: Array<{ mockRestore: () => void }> = []
  const watch = <T extends { mockRestore: () => void }>(spy: T): T => { spies.push(spy); return spy }

  beforeEach(() => {
    localStorage.clear()
    vi.mocked(analyzeLabelVision).mockReset()
  })

  afterEach(() => {
    while (spies.length) spies.pop()?.mockRestore()
  })

  const rules = () => getLabelRulesForProduct('EU', 'food')

  function fileInput(container: HTMLElement): HTMLInputElement {
    const input = container.querySelector('input[type=file]')
    if (!input) throw new Error('no file input')
    return input as HTMLInputElement
  }

  function upload(container: HTMLElement, file: File) {
    fireEvent.change(fileInput(container), { target: { files: [file] } })
  }

  const png = () => new File(['x'], 'label.png', { type: 'image/png' })
  const verify = () => screen.getByRole('button', { name: 'Verify with AI Vision' })

  async function uploadImage(container: HTMLElement) {
    upload(container, png())
    await screen.findByAltText('Uploaded label')
  }

  function stubDialogs() {
    return {
      alertSpy: watch(vi.spyOn(window, 'alert').mockImplementation(() => {})),
      confirmSpy: watch(vi.spyOn(window, 'confirm').mockImplementation(() => true)),
      promptSpy: watch(vi.spyOn(window, 'prompt').mockImplementation(() => null)),
    }
  }

  function toggleFirstRule() {
    fireEvent.click(screen.getByRole('checkbox', { name: firstRuleText() }))
  }

  it('a non-image file shows an error Banner, calls no dialog and is not read', () => {
    const { alertSpy } = stubDialogs()
    const { container } = renderView()
    upload(container, new File(['x'], 'notes.txt', { type: 'text/plain' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Please upload an image file (JPG, PNG).')
    expect(alertSpy).not.toHaveBeenCalled()
    expect(screen.queryByAltText('Uploaded label')).not.toBeInTheDocument()
    expect(analyzeLabelVision).not.toHaveBeenCalled()
  })

  it('an image/png file shows the uploaded label and the one primary button', async () => {
    const { container } = renderView()
    expect(screen.queryAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')).toHaveLength(0)
    await uploadImage(container)
    expect(verify()).toHaveAttribute('data-variant', 'primary')
    expect(screen.getAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')).toHaveLength(1)
  })

  it('a failed scan shows the fixed error Banner, logs the error, calls no dialog and keeps focus on Verify', async () => {
    const { alertSpy } = stubDialogs()
    const errorSpy = watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    const failure = new Error('vision down')
    vi.mocked(analyzeLabelVision).mockRejectedValue(failure)
    const { container } = renderView()
    await uploadImage(container)
    verify().focus()
    fireEvent.click(verify())
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to scan label with AI. Please try answering manually.')
    expect(errorSpy).toHaveBeenCalledWith('Scan failed:', failure)
    expect(alertSpy).not.toHaveBeenCalled()
    expect(document.body.textContent).not.toContain('vision down')
    expect(document.activeElement).toBe(verify())
  })

  it('scanner off: a warn Banner holds the full warning, console.warn is called and no answer is applied', async () => {
    const warnSpy = watch(vi.spyOn(console, 'warn').mockImplementation(() => {}))
    vi.mocked(analyzeLabelVision).mockResolvedValue({ mock: true, answers: { [rules()[0].id]: true } } as never)
    const { container } = renderView()
    await uploadImage(container)
    fireEvent.click(verify())
    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent(
      'Automatic label scanning is not available. The vision service is not configured, so nothing was read from your artwork. We have not filled in any answers, because a score built from unread data would be worse than none. Work through the checklist below manually.',
    )
    expect(warnSpy).toHaveBeenCalled()
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument()
  })

  it('the message clears when a new scan starts, when an image is picked and when the image is removed', async () => {
    watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    const { container } = renderView()
    upload(container, new File(['x'], 'notes.txt', { type: 'text/plain' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await uploadImage(container)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    vi.mocked(analyzeLabelVision).mockRejectedValueOnce(new Error('y'))
    fireEvent.click(verify())
    await screen.findByRole('alert')
    fireEvent.click(screen.getByRole('button', { name: 'Remove image' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('a new scan clears the previous message while it runs', async () => {
    watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    const { container } = renderView()
    await uploadImage(container)
    vi.mocked(analyzeLabelVision).mockRejectedValueOnce(new Error('x'))
    fireEvent.click(verify())
    await screen.findByRole('alert')
    vi.mocked(analyzeLabelVision).mockReturnValueOnce(new Promise<never>(() => {}))
    fireEvent.click(verify())
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('the file input is named, accepts images, and Browse files is a secondary button that opens it', () => {
    const { container } = renderView()
    const input = screen.getByLabelText('Upload label artwork') as HTMLInputElement
    expect(input).toBe(fileInput(container))
    expect(input.accept).toBe('image/jpeg, image/png, image/webp')
    const clickSpy = vi.spyOn(input, 'click')
    const browse = screen.getByRole('button', { name: 'Browse files' })
    expect(browse).toHaveAttribute('data-variant', 'secondary')
    fireEvent.click(browse)
    expect(clickSpy).toHaveBeenCalled()
  })

  it('dropping an image shows it and dragging over turns the border to the accent colour', async () => {
    renderView()
    const zone = screen.getByRole('heading', { level: 2, name: 'Upload label artwork' }).closest('section') as HTMLElement
    fireEvent.dragOver(zone)
    const probe = document.createElement('div')
    probe.style.border = `1px dashed ${ds.colors.accent}`
    expect(zone.style.border).toBe(probe.style.border)
    fireEvent.drop(zone, { dataTransfer: { files: [png()] } })
    expect(await screen.findByAltText('Uploaded label')).toBeInTheDocument()
  })

  it('Remove image removes the image and moves focus to Browse files; the scan is a busy primary button', async () => {
    let release: (v: never) => void = () => {}
    vi.mocked(analyzeLabelVision).mockReturnValue(new Promise<never>(r => { release = r }))
    const { container } = renderView()
    await uploadImage(container)
    fireEvent.click(verify())
    const busy = await screen.findByRole('button', { name: 'Scanning with AI…' })
    expect(busy).toHaveAttribute('aria-busy', 'true')
    release({ answers: {} } as never)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Verify with AI Vision' })).not.toHaveAttribute('aria-busy'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove image' }))
    expect(screen.queryByAltText('Uploaded label')).not.toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Browse files' }))
  })

  it('a successful scan applies the answers and auto-expands each rule answered no', async () => {
    const [first, second] = rules()
    vi.mocked(analyzeLabelVision).mockResolvedValue({ answers: { [first.id]: true, [second.id]: false } } as never)
    const { container } = renderView()
    await uploadImage(container)
    fireEvent.click(verify())
    expect(await screen.findByText('Label compliance score')).toBeInTheDocument()
    expect(screen.getAllByText(/\d+%/)).toHaveLength(1)
    expect(screen.getByText(second.guidance)).toBeInTheDocument()
    expect(screen.queryByText(first.guidance)).not.toBeInTheDocument()
  })

  it('Product category is a select and Destination country a group of pressed buttons with ds-tap', () => {
    renderView()
    expect(screen.getByLabelText('Product category').tagName).toBe('SELECT')
    const group = screen.getByRole('group', { name: 'Destination country' })
    const buttons = within(group).getAllByRole('button')
    expect(buttons.length).toBeGreaterThan(3)
    buttons.forEach(b => expect(b).toHaveClass('ds-tap'))
    const pressed = buttons.filter(b => b.getAttribute('aria-pressed') === 'true')
    expect(pressed).toHaveLength(1)
    expect(pressed[0].querySelector('svg')).not.toBeNull()
  })

  it('Mark all compliant gives 100% and Compliant, Reset all returns the neutral prompt', () => {
    renderView()
    expect(screen.getByRole('button', { name: /Mark all compliant/ })).toHaveClass('tap-44')
    fireEvent.click(screen.getByRole('button', { name: /Mark all compliant/ }))
    expect(screen.getAllByText(/100%/)).toHaveLength(1)
    expect(screen.getByText('Compliant')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Reset all/ }))
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
  })

  it('changing the country or the product after answering returns the neutral prompt', () => {
    renderView()
    toggleFirstRule()
    expect(screen.queryByText(NEUTRAL_PROMPT)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Product category'), { target: { value: 'textiles' } })
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
    toggleFirstRule()
    expect(screen.queryByText(NEUTRAL_PROMPT)).not.toBeInTheDocument()
    const group = screen.getByRole('group', { name: 'Destination country' })
    const us = within(group).getAllByRole('button').find(b => b.textContent === 'US')
    if (!us) throw new Error('no US country button')
    fireEvent.click(us)
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
  })

  it('each rule is a checkbox: clicking its text toggles unchecked, checked, unchecked, checked with Met and Not met badges', () => {
    renderView()
    const box = () => screen.getByRole('checkbox', { name: firstRuleText() })
    expect(box()).not.toBeChecked()
    const list = box().closest('ul') as HTMLElement
    fireEvent.click(screen.getAllByText(firstRuleText())[0])
    expect(box()).toBeChecked()
    expect(within(list).getAllByText('Met')).toHaveLength(1)
    fireEvent.click(box())
    expect(box()).not.toBeChecked()
    expect(within(list).getAllByText('Not met')).toHaveLength(1)
    fireEvent.click(box())
    expect(box()).toBeChecked()
  })

  it('expanding a rule shows its regulation and guidance and links the button to the detail', () => {
    renderView()
    const [first] = rules()
    const button = screen.getAllByRole('button', { name: 'Show details' })[0]
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    const detail = document.getElementById(button.getAttribute('aria-controls') ?? '') as HTMLElement
    expect(detail).not.toBeNull()
    expect(within(detail).getByText('Regulation')).toBeInTheDocument()
    expect(within(detail).getByText(first.reference)).toBeInTheDocument()
    expect(within(detail).getByText('Guidance')).toBeInTheDocument()
    expect(within(detail).getByText(first.guidance)).toBeInTheDocument()
  })

  it('a mandatory rule answered no shows an alert with the action sentence', () => {
    renderView()
    toggleFirstRule()
    toggleFirstRule()
    fireEvent.click(screen.getAllByRole('button', { name: 'Show details' })[0])
    expect(screen.getByRole('alert')).toHaveTextContent('Action required: This is a mandatory requirement. Please review and address before shipping.')
  })

  it('an optional rule answered no shows the same sentence as a status', () => {
    const rule = { id: 'x', rule: 'Optional thing', category: 'Origin', appliesTo: 'all', severity: 'recommended', reference: 'Ref', guidance: 'Do it' } as const
    render(<ul><LabelRuleRow rule={rule} isAnswered isCompliant={false} isExpanded onToggle={() => {}} onExpand={() => {}} /></ul>)
    expect(screen.getByRole('status')).toHaveTextContent('Action required: This is a recommended requirement. Please review and address before shipping.')
    expect(screen.getByText('Recommended')).toBeInTheDocument()
  })

  it('a category heading is an h2 holding its name and the count badge', () => {
    renderView()
    const heading = screen.getByRole('heading', { level: 2, name: /^Language\s*\d+\/\d+$/ })
    expect(heading).toBeInTheDocument()
    expect(heading.querySelector('svg')).not.toBeNull()
  })

  it('the Issues heading counts the failed rules as N issues found', () => {
    renderView()
    toggleFirstRule()
    toggleFirstRule()
    expect(screen.getByRole('heading', { level: 2, name: /^\d+ issues? found$/ })).toBeInTheDocument()
  })

  it('Issues summary quirk (Pitfall 12): after one yes the heading shows while the list holds no row', () => {
    renderView()
    toggleFirstRule()
    const heading = screen.getByRole('heading', { level: 2, name: /^\d+ issues? found$/ })
    const box = heading.closest('section')
    expect(box).not.toBeNull()
    expect(box?.querySelectorAll('li')).toHaveLength(0)
  })

  it('scored: one percentage from the progress bar, a status badge and the four counts', () => {
    renderView()
    toggleFirstRule()
    expect(screen.getAllByText(/\d+%/)).toHaveLength(1)
    expect(screen.getByRole('progressbar', { name: 'Label compliance score' })).toBeInTheDocument()
    expect(screen.getByText('Non-compliant')).toBeInTheDocument()
    const strip = screen.getByRole('group', { name: 'Label compliance counts' })
    for (const label of ['Passed', 'Failed or unanswered', 'Total rules', 'Not applicable']) {
      expect(within(strip).getByText(label)).toBeInTheDocument()
    }
  })

  it('the link section has its heading, a select, a native-disabled save button and the saved info Banner', () => {
    renderView(true)
    expect(screen.getByRole('heading', { level: 2, name: 'Link to shipment' })).toBeInTheDocument()
    expect(screen.getByLabelText('Shipment to link').tagName).toBe('SELECT')
    expect(screen.getByRole('button', { name: 'Save score in this browser' })).toBeDisabled()
    toggleFirstRule()
    chooseShipment('s1')
    fireEvent.click(screen.getByRole('button', { name: 'Save score in this browser' }))
    expect(screen.getByRole('status')).toHaveTextContent('Score saved in this browser only. It is not stored on the shipment record.')
  })

  it('saves the score payload under the unchanged key', () => {
    renderView(true)
    toggleFirstRule()
    chooseShipment('s2')
    fireEvent.click(screen.getByRole('button', { name: 'Save score in this browser' }))
    const stored = JSON.parse(localStorage.getItem('label_validation_s2') as string)
    expect(stored).toMatchObject({ country: 'EU', product: 'food' })
    expect(typeof stored.score).toBe('number')
    expect(typeof stored.status).toBe('string')
    expect(typeof stored.failedRules).toBe('number')
    expect(typeof stored.totalRules).toBe('number')
    expect(typeof stored.savedAt).toBe('string')
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled()
  })

  it('never calls alert, confirm or prompt through upload, scan, answer, mark all, reset and save', async () => {
    const { alertSpy, confirmSpy, promptSpy } = stubDialogs()
    vi.mocked(analyzeLabelVision).mockResolvedValue({ answers: { [rules()[0].id]: true } } as never)
    const { container } = renderView(true)
    upload(container, new File(['x'], 'notes.txt', { type: 'text/plain' }))
    await uploadImage(container)
    fireEvent.click(verify())
    await screen.findByText('Label compliance score')
    toggleFirstRule()
    fireEvent.click(screen.getByRole('button', { name: /Mark all compliant/ }))
    chooseShipment('s1')
    fireEvent.click(screen.getByRole('button', { name: 'Save score in this browser' }))
    fireEvent.click(screen.getByRole('button', { name: /Reset all/ }))
    expect(alertSpy).not.toHaveBeenCalled()
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(promptSpy).not.toHaveBeenCalled()
  })

  it('has one h1, Label Checker, with the subtitle and no h2 of that name', () => {
    renderView()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Label Checker')
    expect(screen.getByText('Check if your product label meets destination country requirements')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2, name: 'Label Checker' })).not.toBeInTheDocument()
  })
})

// 08-06 (D-05, D-06): the standalone label checker starts from a picked shipment's product and destination.
describe('LabelValidatorForShipment', () => {
  const ROW = (over: Record<string, unknown> = {}) => ({
    id: 'ls-1', name: 'Steel to Texas', date: '2026-09-01', date_source: 'entered', shipping_bill_no: null, hs_code: '72081000',
    shipment_value: null, value_currency: null, status: 'pending', product: 'steel', country: 'US', buyer_name: 'Lone Star Inc', buyer_id: null,
    ...over,
  })
  const at = (url: string, allowSave?: boolean) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <LabelValidatorForShipment companyId="co-1" allowSave={allowSave} />
      </MemoryRouter>,
    )

  beforeEach(() => {
    localStorage.clear()
    h.list = { shipments: [ROW()], loadFailed: false, loading: false }
    h.loadInvoicesFor.mockReset()
    h.loadInvoicesFor.mockResolvedValue([])
  })

  it('with no shipments says Add a shipment first and draws no checker, no food and no EU', () => {
    h.list = { shipments: [], loadFailed: false, loading: false }
    at('/label-validator')
    expect(screen.getByText('Add a shipment first')).toBeInTheDocument()
    expect(screen.queryByLabelText('Product category')).toBeNull()
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()
  })

  it('with none picked shows only the picker', () => {
    at('/label-validator')
    expect(screen.getByRole('combobox', { name: 'Shipment' })).toBeInTheDocument()
    expect(screen.getByText('Pick a shipment to start')).toBeInTheDocument()
    expect(screen.queryByLabelText('Product category')).toBeNull()
  })

  it('a picked shipment sets the product and the destination, and offers to link to that shipment only', async () => {
    at('/label-validator?shipment=ls-1')
    const product = await screen.findByLabelText('Product category')
    expect(product).toHaveValue('steel')
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent('US')
    expect(screen.getByLabelText('Shipment to link')).toHaveValue('ls-1')
    expect(within(screen.getByLabelText('Shipment to link')).getAllByRole('option').map(o => o.textContent)).toEqual(['Select shipment', 'Steel to Texas (US)'])
  })

  it('a shipment with no destination draws no checker and does not fall back to the EU', async () => {
    h.list = { shipments: [ROW({ country: null })], loadFailed: false, loading: false }
    at('/label-validator?shipment=ls-1')
    expect(await screen.findByText(/no product or destination yet/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Product category')).toBeNull()
  })

  it('for an accountant (allowSave off) it offers no "link to shipment" and so no save in this browser', async () => {
    at('/label-validator?shipment=ls-1', false)
    expect(await screen.findByLabelText('Product category')).toHaveValue('steel')
    expect(screen.queryByLabelText('Shipment to link')).toBeNull()
  })
})
