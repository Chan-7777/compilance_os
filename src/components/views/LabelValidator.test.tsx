import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { LabelValidator } from './LabelValidator'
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
