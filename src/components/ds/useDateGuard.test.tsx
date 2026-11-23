import { describe, it, expect, vi } from 'vitest'
import { useId, useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DateInput } from './DateInput'
import { useDateGuard, DATE_FORMAT_ERROR } from './useDateGuard'

// useDateGuard is the half-typed-date guard FormPanel used to hold inline, extracted so the
// invoice editor (which is not a FormPanel) can reuse it (T-02.3-05). guard(action) refuses to
// run the action while a date field holds text that is not a date, flags those fields and
// focuses the first in dateKeys order. A record made under one layout reads as empty under
// another (WR-01): a layout change remounts every date field, and a fresh field never reports
// "valid again" for text it did not report.

const DATE_KEYS = ['start', 'end'] as const

function Harness({ save, layout }: { save: () => void; layout?: string | boolean }) {
  const uid = useId()
  const idOf = (key: string) => `${uid}-${key}`
  const [dates, setDates] = useState({ start: '', end: '' })
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: DATE_KEYS, idOf, layout })
  // The real screens remount their date fields when the layout changes, so key on it here.
  const remountKey = String(layout)
  return (
    <div>
      <DateInput
        key={`start-${remountKey}`}
        id={idOf('start')}
        label="Start date"
        value={dates.start}
        error={dateError('start')}
        onValidityChange={dateValidity('start')}
        onChange={iso => setDates(d => ({ ...d, start: iso }))}
      />
      <DateInput
        key={`end-${remountKey}`}
        id={idOf('end')}
        label="End date"
        value={dates.end}
        error={dateError('end')}
        onValidityChange={dateValidity('end')}
        onChange={iso => setDates(d => ({ ...d, end: iso }))}
      />
      <button type="button" onClick={() => guard(save)}>Go</button>
    </div>
  )
}

describe('useDateGuard', () => {
  it('exports the format message', () => {
    expect(DATE_FORMAT_ERROR).toBe('Enter a date as dd/mm/yyyy.')
  })

  it('runs the action when no date field holds unparsed text', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<Harness save={save} />)
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(DATE_FORMAT_ERROR)).toBeNull()
  })

  it('refuses the action on a half-typed date, shows the message under it and focuses it', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<Harness save={save} />)
    await user.type(screen.getByLabelText('Start date'), '01/0')
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getAllByText(DATE_FORMAT_ERROR)).toHaveLength(1)
    expect(screen.getByLabelText('Start date')).toHaveFocus()
    expect(screen.getByLabelText('Start date')).toHaveAccessibleDescription(DATE_FORMAT_ERROR)
  })

  it('flags every half-typed field and focuses the first in dateKeys order', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<Harness save={save} />)
    // Typed in the opposite order to dateKeys: end first, then start.
    await user.type(screen.getByLabelText('End date'), '3/1')
    await user.type(screen.getByLabelText('Start date'), '01/0')
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getAllByText(DATE_FORMAT_ERROR)).toHaveLength(2)
    expect(screen.getByLabelText('Start date')).toHaveFocus()
  })

  it('clears a field\'s error when it holds a valid date again, and then runs the action once', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<Harness save={save} />)
    const start = screen.getByLabelText('Start date')
    await user.type(start, '01/0')
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(screen.getByText(DATE_FORMAT_ERROR)).toBeInTheDocument()
    await user.clear(start)
    await user.type(start, '01/04/2026')
    expect(screen.queryByText(DATE_FORMAT_ERROR)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('clears only the field that became valid, the other stays flagged and still blocks', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<Harness save={save} />)
    await user.type(screen.getByLabelText('Start date'), '01/0')
    await user.type(screen.getByLabelText('End date'), '3/1')
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(screen.getAllByText(DATE_FORMAT_ERROR)).toHaveLength(2)
    const start = screen.getByLabelText('Start date')
    await user.clear(start)
    await user.type(start, '01/04/2026')
    expect(screen.getAllByText(DATE_FORMAT_ERROR)).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByLabelText('End date')).toHaveFocus()
  })

  it('reads a record made under another layout as empty (WR-01): the action runs after a layout change', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    const { rerender } = render(<Harness save={save} layout={false} />)
    await user.type(screen.getByLabelText('Start date'), '12/0')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(screen.getByText(DATE_FORMAT_ERROR)).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()

    // The layout changes: the date fields remount empty, the old record and error no longer count.
    rerender(<Harness save={save} layout={true} />)
    expect(screen.queryByText(DATE_FORMAT_ERROR)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('accepts a string layout and treats a change of it the same way', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    const { rerender } = render(<Harness save={save} layout="wide" />)
    await user.type(screen.getByLabelText('End date'), '3/1')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).not.toHaveBeenCalled()
    rerender(<Harness save={save} layout="narrow" />)
    await user.click(screen.getByRole('button', { name: 'Go' }))
    expect(save).toHaveBeenCalledTimes(1)
  })
})
