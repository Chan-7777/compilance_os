import { describe, it, expect, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DateInput } from './DateInput'

// Plan 02-06 task 1 (tracer): a typed dd/mm/yyyy date becomes an ISO value (DS-03, T-02-09).

function setup(value = '', extra: { error?: string; hint?: string } = {}) {
  const onChange = vi.fn()
  const utils = render(<DateInput id="inv" label="Invoice date" value={value} onChange={onChange} {...extra} />)
  const input = screen.getByLabelText('Invoice date') as HTMLInputElement
  return { onChange, input, ...utils }
}

/** A parent that keeps the value, as real forms do. */
function Controlled({ onChange }: { onChange: (iso: string) => void }) {
  const [v, setV] = useState('')
  return (
    <DateInput
      id="inv"
      label="Invoice date"
      value={v}
      onChange={iso => {
        onChange(iso)
        setV(iso)
      }}
    />
  )
}

describe('ds DateInput', () => {
  const proto = HTMLInputElement.prototype as unknown as { showPicker?: () => void }

  afterEach(() => {
    delete proto.showPicker
  })

  it('is a text field labelled by its own label with the dd/mm/yyyy affordances', () => {
    const { input } = setup()
    expect(input.tagName).toBe('INPUT')
    expect(input.type).toBe('text')
    expect(input).toHaveAttribute('placeholder', 'dd/mm/yyyy')
    expect(input).toHaveAttribute('inputmode', 'numeric')
    expect(input).toHaveAttribute('maxlength', '10')
    expect(input).toHaveAttribute('autocomplete', 'off')
    expect(input).toHaveClass('ds-control')
    expect(input.value).toBe('')
  })

  it('typing 15072026 shows 15/07/2026 and calls onChange once with the ISO date', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const input = screen.getByLabelText('Invoice date') as HTMLInputElement
    await user.type(input, '15072026')
    expect(input.value).toBe('15/07/2026')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('2026-07-15')
  })

  it('typing with slashes also works', async () => {
    const user = userEvent.setup()
    const { input, onChange } = setup()
    await user.type(input, '15/07/2026')
    expect(input.value).toBe('15/07/2026')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('2026-07-15')
  })

  it('accepts a typed or pasted ISO value (existing tests fire ISO at date fields)', () => {
    const { input, onChange } = setup()
    fireEvent.change(input, { target: { value: '2027-06-30' } })
    expect(input.value).toBe('30/06/2027')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('2027-06-30')
  })

  it('empty: shows the placeholder, never fills in today and never emits on mount', () => {
    const { input, onChange } = setup('')
    expect(input.value).toBe('')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByText('Enter a date as dd/mm/yyyy.')).toBeNull()
  })

  it('an impossible date shows the error, marks the field invalid and never emits a date', async () => {
    const user = userEvent.setup()
    const { input, onChange } = setup()
    await user.type(input, '31022026')
    expect(input.value).toBe('31/02/2026')
    const error = screen.getByText('Enter a date as dd/mm/yyyy.')
    expect(error).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toBe(error.id)
    expect(error.id).not.toBe('')
    expect(document.getElementById(error.id)).toBe(error)
    // The error row carries the CircleAlert icon.
    expect(error.parentElement?.querySelector('svg')?.getAttribute('class')).toContain('lucide-circle-alert')
    // Every call, if there were any, passed an empty value; there was none here.
    for (const call of onChange.mock.calls) expect(call[0]).toBe('')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('a year outside 1900 to 2099 is not emitted', async () => {
    const user = userEvent.setup()
    const { input, onChange } = setup()
    await user.type(input, '15071850')
    expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    for (const call of onChange.mock.calls) expect(call[0]).toBe('')
  })

  it('a partial date emits nothing and never completes the year', async () => {
    const user = userEvent.setup()
    const { input, onChange } = setup()
    await user.type(input, '1507')
    expect(input.value).toBe('15/07')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByText('Enter a date as dd/mm/yyyy.')).toBeNull()
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
  })

  it('after a valid date was emitted, deleting a character calls onChange("") once', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const input = screen.getByLabelText('Invoice date') as HTMLInputElement
    await user.type(input, '15072026')
    onChange.mockClear()
    await user.type(input, '{Backspace}')
    expect(input.value).toBe('15/07/202')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('')
    await user.type(input, '{Backspace}')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('a valid date turned impossible emits "" once so the parent never holds a stale date', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const input = screen.getByLabelText('Invoice date') as HTMLInputElement
    await user.type(input, '15072026')
    onChange.mockClear()
    // Replace the day: 15 becomes 31 with month 07 and year 2026 still valid, so use month 02.
    fireEvent.change(input, { target: { value: '15/02/2026' } })
    expect(onChange).toHaveBeenLastCalledWith('2026-02-15')
    onChange.mockClear()
    fireEvent.change(input, { target: { value: '31/02/2026' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('')
    expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
  })

  it('on blur an incomplete non-empty entry shows the error; an empty field does not', async () => {
    const user = userEvent.setup()
    const { input } = setup()
    await user.click(input)
    await user.tab()
    expect(screen.queryByText('Enter a date as dd/mm/yyyy.')).toBeNull()
    await user.type(input, '1507')
    await user.tab()
    expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows a later ISO value prop as dd/mm/yyyy', () => {
    const onChange = vi.fn()
    const { rerender } = render(<DateInput id="inv" label="Invoice date" value="" onChange={onChange} />)
    const input = screen.getByLabelText('Invoice date') as HTMLInputElement
    expect(input.value).toBe('')
    rerender(<DateInput id="inv" label="Invoice date" value="2026-07-15" onChange={onChange} />)
    expect(input.value).toBe('15/07/2026')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows an initial ISO value as dd/mm/yyyy without emitting', () => {
    const { input, onChange } = setup('2026-01-05')
    expect(input.value).toBe('05/01/2026')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('without showPicker there is no Pick a date button and typing still works', async () => {
    delete proto.showPicker
    const user = userEvent.setup()
    const { input, onChange } = setup()
    expect(screen.queryByRole('button', { name: /pick a date/i })).toBeNull()
    await user.type(input, '01012030')
    expect(onChange).toHaveBeenCalledWith('2030-01-01')
  })

  it('with showPicker the button opens the hidden native input and a pick fills and emits the ISO value', async () => {
    const showPicker = vi.fn()
    proto.showPicker = showPicker
    const user = userEvent.setup()
    const { input, onChange, container } = setup()
    const button = screen.getByRole('button', { name: 'Pick a date' })
    expect(button.querySelector('svg')?.getAttribute('class')).toContain('lucide-calendar')
    await user.click(button)
    expect(showPicker).toHaveBeenCalledTimes(1)

    const hidden = container.querySelector('input[type="date"]') as HTMLInputElement
    expect(hidden).not.toBeNull()
    expect(hidden).toHaveAttribute('aria-hidden', 'true')
    expect(hidden).toHaveAttribute('tabindex', '-1')
    expect(hidden).toHaveClass('ds-visually-hidden')
    expect(hidden.id).toBe('')
    // Only the text input is found by the label.
    expect(screen.getAllByLabelText('Invoice date')).toHaveLength(1)

    fireEvent.change(hidden, { target: { value: '2026-08-01' } })
    expect(input.value).toBe('01/08/2026')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('2026-08-01')
  })

  it('a showPicker that throws does not crash the component', async () => {
    proto.showPicker = () => {
      throw new Error('NotAllowedError')
    }
    const user = userEvent.setup()
    const { input } = setup()
    await user.click(screen.getByRole('button', { name: 'Pick a date' }))
    expect(input).toBeInTheDocument()
  })

  it('an error prop shows that text in place of the internal one', async () => {
    const user = userEvent.setup()
    const { input } = setup('', { error: 'Enter the invoice date.' })
    const error = screen.getByText('Enter the invoice date.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input.getAttribute('aria-describedby')).toContain(error.id)
    await user.type(input, '31022026')
    expect(screen.queryByText('Enter a date as dd/mm/yyyy.')).toBeNull()
    expect(screen.getByText('Enter the invoice date.')).toBeInTheDocument()
  })

  it('a hint is linked with aria-describedby', () => {
    const { input } = setup('', { hint: 'As printed on the invoice' })
    const hint = screen.getByText('As printed on the invoice')
    expect(input.getAttribute('aria-describedby')).toBe(hint.id)
  })
})

// Review WR-04: a form must be able to tell that the field holds text that is
// not a date, because the field itself only ever emits an ISO date or ''.
describe('ds DateInput onValidityChange (WR-04)', () => {
  function withValidity(value = '') {
    const onChange = vi.fn()
    const onValidityChange = vi.fn()
    render(
      <DateInput id="inv" label="Invoice date" value={value} onChange={onChange} onValidityChange={onValidityChange} />,
    )
    const input = screen.getByLabelText('Invoice date') as HTMLInputElement
    return { input, onChange, onValidityChange }
  }

  it('an impossible full date reports true once', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.type(input, '31022026')
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
    expect(onValidityChange).toHaveBeenCalledTimes(1)
  })

  it('a partial entry reports true once the field is left', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.type(input, '120520')
    await user.tab()
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
  })

  it('clearing the text reports false', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.type(input, '31022026')
    onValidityChange.mockClear()
    await user.clear(input)
    expect(onValidityChange).toHaveBeenCalledTimes(1)
    expect(onValidityChange).toHaveBeenCalledWith(false)
  })

  it('correcting to a valid date reports false', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.type(input, '31022026')
    onValidityChange.mockClear()
    await user.clear(input)
    onValidityChange.mockClear()
    await user.type(input, '28022026')
    expect(onValidityChange).not.toHaveBeenCalled()
    // And from an unparsed state straight to a valid date:
    await user.clear(input)
    await user.type(input, '31022026')
    onValidityChange.mockClear()
    fireEvent.change(input, { target: { value: '28/02/2026' } })
    expect(onValidityChange).toHaveBeenCalledTimes(1)
    expect(onValidityChange).toHaveBeenCalledWith(false)
  })

  it('does not report again while the state does not change', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.type(input, '2')
    await user.tab()
    const calls = onValidityChange.mock.calls.length
    await user.type(input, '5')
    await user.tab()
    expect(onValidityChange).toHaveBeenCalledTimes(calls)
    expect(onValidityChange).toHaveBeenCalledTimes(1)
  })

  it('a valid date or an empty field never reports true', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.tab()
    await user.type(input, '15072026')
    await user.tab()
    expect(onValidityChange).not.toHaveBeenCalledWith(true)
  })

  it('pressing Enter on a partial entry reports true without a blur', async () => {
    const user = userEvent.setup()
    const { input, onValidityChange } = withValidity()
    await user.type(input, '1205')
    expect(onValidityChange).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
  })

  it('an external value change that replaces unparsed text reports false', () => {
    const onChange = vi.fn()
    const onValidityChange = vi.fn()
    const { rerender } = render(
      <DateInput id="inv" label="Invoice date" value="" onChange={onChange} onValidityChange={onValidityChange} />,
    )
    const input = screen.getByLabelText('Invoice date') as HTMLInputElement
    fireEvent.change(input, { target: { value: '31/02/2026' } })
    expect(onValidityChange).toHaveBeenLastCalledWith(true)
    rerender(
      <DateInput id="inv" label="Invoice date" value="2026-07-15" onChange={onChange} onValidityChange={onValidityChange} />,
    )
    expect(input.value).toBe('15/07/2026')
    expect(onValidityChange).toHaveBeenLastCalledWith(false)
  })

  it('without the prop typing an impossible date behaves as before', async () => {
    const user = userEvent.setup()
    const { input, onChange } = setup()
    await user.type(input, '31022026')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
  })
})
