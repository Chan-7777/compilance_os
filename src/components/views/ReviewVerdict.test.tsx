import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ReviewVerdict } from './ReviewVerdict'

const base = { verdictLabel: 'Review needed', verdictTone: 'warning' as const, counts: [], score: 40, summary: 'Mixed contract.' }

describe('ReviewVerdict', () => {
  it('is a region named Review result and never an alert', () => {
    render(<ReviewVerdict {...base} />)
    expect(screen.getByRole('region', { name: 'Review result' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['success', 'Clear to sign'],
    ['warning', 'Review needed'],
    ['danger', 'Do not sign'],
  ] as const)('the %s verdict badge carries its word and tone', (tone, label) => {
    render(<ReviewVerdict {...base} verdictLabel={label} verdictTone={tone} />)
    expect(screen.getByText(label).closest('[data-variant]')?.getAttribute('data-variant')).toBe(tone)
  })

  it('prints each count badge, the score, detected type and summary', () => {
    render(
      <ReviewVerdict
        {...base}
        counts={[{ text: '1 critical', tone: 'danger' }, { text: '2 high-risk', tone: 'warning' }]}
        detected="sale_contract"
      />,
    )
    expect(screen.getByText('1 critical')).toBeInTheDocument()
    expect(screen.getByText('2 high-risk')).toBeInTheDocument()
    expect(screen.getByText('40/100').parentElement?.textContent).toBe('Risk score: 40/100')
    expect(screen.getByText('sale_contract').parentElement?.textContent).toBe('Detected: sale_contract')
    expect(screen.getByText('Mixed contract.')).toBeInTheDocument()
  })

  it('prints no detected line without a detected type', () => {
    render(<ReviewVerdict {...base} />)
    expect(screen.queryByText(/Detected:/)).toBeNull()
  })
})
