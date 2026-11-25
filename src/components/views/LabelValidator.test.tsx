import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { LabelValidator } from './LabelValidator'
import { analyzeLabelVision } from '@/lib/api'
import { getLabelRulesForProduct } from '@/data/label-rules'
import type { CountryCode } from '@/types'

vi.mock('@/lib/api', () => ({
  analyzeLabelVision: vi.fn(),
}))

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

describe('Characterisation before the 02.5 restyle', () => {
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

  it('known gap (02.5-06): a non-image file calls alert', () => {
    const { alertSpy } = stubDialogs()
    const { container } = renderView()
    upload(container, new File(['x'], 'notes.txt', { type: 'text/plain' }))
    expect(alertSpy).toHaveBeenCalledWith('Please upload an image file (JPG, PNG).')
    expect(screen.queryByAltText('Uploaded label')).not.toBeInTheDocument()
  })

  it('an image/png file shows the uploaded label', async () => {
    const { container } = renderView()
    await uploadImage(container)
    expect(screen.getByRole('button', { name: 'Verify with AI Vision' })).toBeInTheDocument()
  })

  it('known gap (02.5-06): a failed scan logs the error and calls alert', async () => {
    const { alertSpy } = stubDialogs()
    const errorSpy = watch(vi.spyOn(console, 'error').mockImplementation(() => {}))
    const failure = new Error('vision down')
    vi.mocked(analyzeLabelVision).mockRejectedValue(failure)
    const { container } = renderView()
    await uploadImage(container)
    fireEvent.click(screen.getByRole('button', { name: 'Verify with AI Vision' }))
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Failed to scan label with AI. Please try answering manually.'))
    expect(errorSpy).toHaveBeenCalledWith('Scan failed:', failure)
  })

  it('scanner off: shows the warning, calls console.warn and applies no answer', async () => {
    const warnSpy = watch(vi.spyOn(console, 'warn').mockImplementation(() => {}))
    vi.mocked(analyzeLabelVision).mockResolvedValue({ mock: true, answers: { [rules()[0].id]: true } } as never)
    const { container } = renderView()
    await uploadImage(container)
    fireEvent.click(screen.getByRole('button', { name: 'Verify with AI Vision' }))
    expect(await screen.findByText('Automatic label scanning is not available.')).toBeInTheDocument()
    expect(warnSpy).toHaveBeenCalled()
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument()
  })

  it('a successful scan applies the answers and auto-expands each rule answered no', async () => {
    const [first, second] = rules()
    vi.mocked(analyzeLabelVision).mockResolvedValue({ answers: { [first.id]: true, [second.id]: false } } as never)
    const { container } = renderView()
    await uploadImage(container)
    fireEvent.click(screen.getByRole('button', { name: 'Verify with AI Vision' }))
    expect(await screen.findByText(/Label Compliance Score/i)).toBeInTheDocument()
    expect(screen.getByText(/\d+%/)).toBeInTheDocument()
    expect(screen.getByText(second.guidance)).toBeInTheDocument()
    expect(screen.queryByText(first.guidance)).not.toBeInTheDocument()
  })

  it('known gap (02.5-06): Mark All Compliant gives 100% and Compliant', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: /Mark All Compliant/ }))
    expect(screen.getAllByText(/100%/).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Compliant').length).toBeGreaterThan(0)
  })

  it('Reset All after Mark All Compliant returns the neutral prompt', () => {
    renderView()
    fireEvent.click(screen.getByRole('button', { name: /Mark All Compliant/ }))
    fireEvent.click(screen.getByRole('button', { name: /Reset All/ }))
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
  })

  it('changing the country after answering returns the neutral prompt', () => {
    renderView()
    answerFirstRule()
    expect(screen.queryByText(NEUTRAL_PROMPT)).not.toBeInTheDocument()
    const us = screen.getAllByRole('button').find(b => b.textContent === 'US')
    if (!us) throw new Error('no US country button')
    fireEvent.click(us)
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
  })

  it('changing the product after answering returns the neutral prompt', () => {
    renderView()
    answerFirstRule()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'textiles' } })
    expect(screen.getByText(NEUTRAL_PROMPT)).toBeInTheDocument()
  })

  it('expanding a rule shows its reference and guidance', () => {
    renderView()
    const [first] = rules()
    fireEvent.click(screen.getAllByTitle('Show details')[0])
    expect(screen.getByText('Regulation:')).toBeInTheDocument()
    expect(screen.getByText(first.reference)).toBeInTheDocument()
    expect(screen.getByText('Guidance:')).toBeInTheDocument()
    expect(screen.getByText(first.guidance)).toBeInTheDocument()
  })

  it('a rule answered no shows the Action Required sentence when expanded', () => {
    renderView()
    answerFirstRule()
    answerFirstRule()
    fireEvent.click(screen.getAllByTitle('Show details')[0])
    expect(screen.getByText(/Action Required: This is a \w+ requirement\. Please review and address before shipping\./)).toBeInTheDocument()
  })

  it('known gap (02.5-06): the Issues heading reads N Issue(s) Found', () => {
    renderView()
    fireEvent.click(screen.getAllByText(rules()[0].rule)[0])
    fireEvent.click(screen.getAllByText(rules()[0].rule)[0])
    expect(screen.getByText(/^\d+ Issues? Found$/)).toBeInTheDocument()
  })

  it('Issues summary quirk (Pitfall 12): after one yes the heading shows while the list holds no row', () => {
    renderView()
    answerFirstRule()
    const heading = screen.getByText(/^\d+ Issues? Found$/)
    const box = heading.closest('div')
    expect(box).not.toBeNull()
    expect(box?.querySelectorAll('li')).toHaveLength(0)
  })

  it('saves the score payload under the unchanged key', () => {
    renderView(true)
    answerFirstRule()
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

  it('never calls confirm or prompt through upload, scan, answer, mark all, reset and save', async () => {
    const { confirmSpy, promptSpy } = stubDialogs()
    vi.mocked(analyzeLabelVision).mockResolvedValue({ answers: { [rules()[0].id]: true } } as never)
    const { container } = renderView(true)
    await uploadImage(container)
    fireEvent.click(screen.getByRole('button', { name: 'Verify with AI Vision' }))
    await screen.findByText(/Label Compliance Score/i)
    answerFirstRule()
    fireEvent.click(screen.getByRole('button', { name: /Mark All Compliant/ }))
    chooseShipment('s1')
    fireEvent.click(screen.getByRole('button', { name: 'Save score in this browser' }))
    fireEvent.click(screen.getByRole('button', { name: /Reset All/ }))
    expect(confirmSpy).not.toHaveBeenCalled()
    expect(promptSpy).not.toHaveBeenCalled()
  })
})
