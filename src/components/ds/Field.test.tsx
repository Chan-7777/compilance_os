import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TextField, SelectField, TextAreaField } from './Field'
import { OptionCard } from './OptionCard'

// Plan 02-06 task 2: labelled fields at phone size and the selected-option card (DS-08, D-23).

describe('ds TextField', () => {
  it('is an input labelled above, with the ds-control class, 1px #7B8798 border and 4px radius', () => {
    render(<TextField id="f1" label="Bank name" />)
    const input = screen.getByLabelText('Bank name')
    expect(input.tagName).toBe('INPUT')
    expect(input).toHaveClass('ds-control')
    expect(input).toHaveStyle({ border: '1px solid #7B8798', borderRadius: '4px' })
    expect(input).toHaveAttribute('id', 'f1')
    const label = screen.getByText('Bank name')
    expect(label.tagName).toBe('LABEL')
    expect(label).toHaveAttribute('for', 'f1')
    expect(label).toHaveStyle({ fontSize: '12px', fontWeight: '600', color: '#475569', display: 'block' })
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')
  })

  it('uses the body size variable so phones get 16px', () => {
    render(<TextField id="f1" label="Bank name" />)
    expect(screen.getByLabelText('Bank name').getAttribute('style')).toContain('var(--ds-fs-body, 14px)')
  })

  it('error: aria-invalid, described by red text with a CircleAlert icon', () => {
    render(<TextField id="f1" label="Invoice amount" error="Enter the invoice amount." />)
    const input = screen.getByLabelText('Invoice amount')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const error = screen.getByText('Enter the invoice amount.')
    expect(input.getAttribute('aria-describedby')).toBe(error.id)
    expect(error.id).not.toBe('')
    const row = error.parentElement as HTMLElement
    expect(row).toHaveStyle({ color: '#991B1B' })
    expect(row.querySelector('svg')?.getAttribute('class')).toContain('lucide-circle-alert')
  })

  it('hint is linked with aria-describedby; error and hint are both referenced', () => {
    const { rerender } = render(<TextField id="f1" label="Bank name" hint="As on the BRC" />)
    const input = screen.getByLabelText('Bank name')
    const hint = screen.getByText('As on the BRC')
    expect(input.getAttribute('aria-describedby')).toBe(hint.id)
    expect(input).not.toHaveAttribute('aria-invalid')

    rerender(<TextField id="f1" label="Bank name" hint="As on the BRC" error="Enter the bank." />)
    const error = screen.getByText('Enter the bank.')
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toContain(error.id)
    expect(ids).toContain(hint.id)
    expect(error.id).not.toBe(hint.id)
  })

  it('passes native props through', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<TextField id="amt" label="Amount" type="number" step="0.01" required placeholder="0.00" value="" onChange={onChange} />)
    const input = screen.getByLabelText('Amount') as HTMLInputElement
    expect(input.type).toBe('number')
    expect(input).toHaveAttribute('step', '0.01')
    expect(input).toBeRequired()
    expect(input).toHaveAttribute('placeholder', '0.00')
    await user.type(input, '5')
    expect(onChange).toHaveBeenCalled()
  })
})

describe('ds SelectField and TextAreaField', () => {
  it('SelectField renders a select labelled by its label with the given options', () => {
    render(
      <SelectField id="cur" label="Currency" defaultValue="USD">
        <option value="USD">USD</option>
        <option value="EUR">EUR</option>
      </SelectField>,
    )
    const select = screen.getByLabelText('Currency') as HTMLSelectElement
    expect(select.tagName).toBe('SELECT')
    expect(select).toHaveClass('ds-control')
    expect(select).toHaveStyle({ border: '1px solid #7B8798', borderRadius: '4px' })
    expect(select.value).toBe('USD')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['USD', 'EUR'])
  })

  it('SelectField error and hint wire aria attributes', () => {
    render(
      <SelectField id="cur" label="Currency" error="Choose a currency." hint="Invoice currency">
        <option value="USD">USD</option>
      </SelectField>,
    )
    const select = screen.getByLabelText('Currency')
    expect(select).toHaveAttribute('aria-invalid', 'true')
    const ids = (select.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toContain(screen.getByText('Choose a currency.').id)
    expect(ids).toContain(screen.getByText('Invoice currency').id)
  })

  it('TextAreaField renders a textarea labelled by its label', () => {
    render(<TextAreaField id="notes" label="Notes" rows={3} error="Too long." />)
    const area = screen.getByLabelText('Notes')
    expect(area.tagName).toBe('TEXTAREA')
    expect(area).toHaveClass('ds-control')
    expect(area).toHaveAttribute('rows', '3')
    expect(area).toHaveAttribute('aria-invalid', 'true')
    expect(area.getAttribute('aria-describedby')).toBe(screen.getByText('Too long.').id)
  })
})

// Review WR-06: the fields merge what the caller passes with their own look and
// wiring instead of overwriting it.
describe('ds fields keep the caller attributes (WR-06)', () => {
  it('TextField merges className, style and aria-describedby', () => {
    render(
      <TextField
        id="f1"
        label="Bank name"
        className="x"
        style={{ width: 120 }}
        aria-describedby="note"
        error="Enter the bank."
      />,
    )
    const input = screen.getByLabelText('Bank name')
    expect(input).toHaveClass('ds-control')
    expect(input).toHaveClass('x')
    expect(input).toHaveStyle({ width: '120px', border: '1px solid #7B8798' })
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toContain('note')
    expect(ids).toContain(screen.getByText('Enter the bank.').id)
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('TextField with only the caller aria-describedby keeps it and nothing else', () => {
    render(<TextField id="f1" label="Bank name" aria-describedby="note" />)
    expect(screen.getByLabelText('Bank name')).toHaveAttribute('aria-describedby', 'note')
  })

  it('SelectField merges className, style and aria-describedby', () => {
    render(
      <SelectField id="cur" label="Currency" className="x" style={{ width: 120 }} aria-describedby="note" error="Choose.">
        <option value="USD">USD</option>
      </SelectField>,
    )
    const select = screen.getByLabelText('Currency')
    expect(select).toHaveClass('ds-control')
    expect(select).toHaveClass('x')
    expect(select).toHaveStyle({ width: '120px', border: '1px solid #7B8798' })
    const ids = (select.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toContain('note')
    expect(ids).toContain(screen.getByText('Choose.').id)
  })

  it('TextAreaField merges className, style and aria-describedby and keeps its own padding', () => {
    render(
      <TextAreaField id="notes" label="Notes" className="x" style={{ width: 120 }} aria-describedby="note" error="Too long." />,
    )
    const area = screen.getByLabelText('Notes')
    expect(area).toHaveClass('ds-control')
    expect(area).toHaveClass('x')
    expect(area).toHaveStyle({ width: '120px', border: '1px solid #7B8798', padding: '8px 12px' })
    const ids = (area.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toContain('note')
    expect(ids).toContain(screen.getByText('Too long.').id)
  })
})

describe('ds OptionCard (D-23)', () => {
  it('selected: 2px solid #1E293B border, one Check icon, aria-pressed true', () => {
    render(<OptionCard selected onSelect={() => {}} title="Export" description="I ship goods" />)
    const card = screen.getByRole('button', { name: /Export/ })
    expect(card).toHaveAttribute('aria-pressed', 'true')
    expect(card).toHaveStyle({ border: '2px solid #1E293B' })
    const checks = card.querySelectorAll('svg.lucide-check')
    expect(checks).toHaveLength(1)
    expect(card.getAttribute('type')).toBe('button')
    expect(screen.getByText('I ship goods')).toBeInTheDocument()
  })

  it('not selected: 1px solid #E2E8F0 border, no Check, aria-pressed false', () => {
    render(<OptionCard selected={false} onSelect={() => {}} title="Export" />)
    const card = screen.getByRole('button', { name: 'Export' })
    expect(card).toHaveAttribute('aria-pressed', 'false')
    expect(card).toHaveStyle({ border: '1px solid #E2E8F0' })
    expect(card.querySelector('svg.lucide-check')).toBeNull()
  })

  it('uses neither teal nor navy in either state', () => {
    for (const selected of [true, false]) {
      const { container, unmount } = render(<OptionCard selected={selected} onSelect={() => {}} title="Export" description="d" />)
      const html = container.innerHTML.toLowerCase()
      for (const banned of ['#0f766e', 'rgb(15, 118, 110)', '#1a2440', 'rgb(26, 36, 64)']) {
        expect(html).not.toContain(banned)
      }
      unmount()
    }
  })

  it('click calls onSelect once', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(<OptionCard selected={false} onSelect={onSelect} title="Export" />)
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('disabled does not call onSelect', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(<OptionCard selected={false} onSelect={onSelect} title="Export" disabled />)
    await user.click(screen.getByRole('button', { name: 'Export' }))
    expect(onSelect).not.toHaveBeenCalled()
  })
})
