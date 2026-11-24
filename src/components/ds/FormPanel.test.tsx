import { describe, it, expect, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setViewport, resetViewport } from '@/test/viewport'
import type { SaveState } from './Banner'
import { DateInput } from './DateInput'
import { TextField } from './Field'
import { FormPanel } from './FormPanel'

// FormPanel is the generic add/edit form vehicle (B-3, DS-07/DS-08): an inline
// bordered panel on desktop, the same fields and footer in the ds Dialog sheet
// at 640px and under, with the half-typed-date guard (T-02.1-16) and the WR-01
// fix (a viewport crossing must not leave a stale unparsed-date record).

const DATE_KEYS = ['start', 'end'] as const

interface HarnessProps {
  onSave?: () => void
  onDiscard?: () => void
  saveState?: SaveState
  saveLabel?: string
  saveDisabled?: boolean
}

function Harness({
  onSave = vi.fn(),
  onDiscard = vi.fn(),
  saveState = 'idle',
  saveLabel,
  saveDisabled,
}: HarnessProps) {
  const [dates, setDates] = useState({ start: '', end: '' })
  return (
    <FormPanel
      title="Add claim"
      dateKeys={DATE_KEYS}
      saveState={saveState}
      saveLabel={saveLabel}
      saveDisabled={saveDisabled}
      onSave={onSave}
      onDiscard={onDiscard}
    >
      {({ id, dateValidity, dateError }) => (
        <>
          <TextField id={id('ref')} label="Reference" defaultValue="" />
          <DateInput
            id={id('start')}
            label="Start date"
            value={dates.start}
            error={dateError('start')}
            onValidityChange={dateValidity('start')}
            onChange={iso => setDates(d => ({ ...d, start: iso }))}
          />
          <DateInput
            id={id('end')}
            label="End date"
            value={dates.end}
            error={dateError('end')}
            onValidityChange={dateValidity('end')}
            onChange={iso => setDates(d => ({ ...d, end: iso }))}
          />
        </>
      )}
    </FormPanel>
  )
}

// A matchMedia that also fires `change`, so a test can cross the 641px breakpoint
// while a form is open (src/test/viewport.ts only sets the width once).
function crossingViewport(width: number) {
  setViewport(width) // records the originals that resetViewport() puts back
  const listeners = new Set<(e: { matches: boolean }) => void>()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: window.innerWidth <= Number(/max-width:\s*(\d+)px/.exec(query)?.[1] ?? 0),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: (_: string, h: (e: { matches: boolean }) => void) => listeners.add(h),
      removeEventListener: (_: string, h: (e: { matches: boolean }) => void) => listeners.delete(h),
      dispatchEvent: () => false,
    }),
  })
  return (next: number) => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: next })
    act(() => {
      listeners.forEach(h => h({ matches: next <= 640 }))
    })
  }
}

const FORMAT_ERROR = 'Enter a date as dd/mm/yyyy.'

afterEach(() => {
  resetViewport()
})

describe('FormPanel on desktop', () => {
  it('renders a section named by its h2, focuses the h2, and wires Save and Discard', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onDiscard = vi.fn()
    render(<Harness onSave={onSave} onDiscard={onDiscard} />)
    const heading = screen.getByRole('heading', { level: 2, name: 'Add claim' })
    expect(heading).toHaveFocus()
    const region = screen.getByRole('region', { name: 'Add claim' })
    expect(region).toHaveClass('ds-form-panel')
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(within(region).getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    await user.click(within(region).getByRole('button', { name: 'Discard changes' }))
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })

  it('refuses Save on a half-typed date, shows the error, focuses the field, and Save works once it is a date', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    const start = screen.getByLabelText('Start date')
    await user.type(start, '12/0')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getAllByText(FORMAT_ERROR)).not.toHaveLength(0)
    expect(start).toHaveFocus()
    expect(start).toHaveAttribute('aria-invalid', 'true')

    await user.clear(start)
    await user.type(start, '12/08/2026')
    expect(screen.queryByText(FORMAT_ERROR)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('flags every half-typed date and focuses the first in dateKeys order', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    await user.type(screen.getByLabelText('End date'), '3/1')
    await user.tab()
    await user.type(screen.getByLabelText('Start date'), '12/0')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getAllByText(FORMAT_ERROR)).toHaveLength(2)
    expect(screen.getByLabelText('Start date')).toHaveFocus()
  })

  it('names the primary button from saveLabel', () => {
    setViewport(1280)
    render(<Harness saveLabel="Save claim" />)
    expect(screen.getByRole('button', { name: 'Save claim' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save record' })).toBeNull()
  })

  it('shows the failed state and its Retry runs the same guarded save', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<Harness saveState="failed" onSave={onSave} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save -")
    await user.type(screen.getByLabelText('Start date'), '12/0')
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Retry saving' }))
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Start date')).toHaveFocus()
    await user.clear(screen.getByLabelText('Start date'))
    await user.click(screen.getByRole('button', { name: 'Retry saving' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })
})

describe('FormPanel on a phone', () => {
  it('is a dialog named by the title with the same footer', async () => {
    setViewport(390)
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onDiscard = vi.fn()
    render(<Harness onSave={onSave} onDiscard={onDiscard} />)
    const dialog = screen.getByRole('dialog', { name: 'Add claim' })
    expect(screen.queryByRole('region', { name: 'Add claim' })).toBeNull()
    await user.click(within(dialog).getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }))
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })

  it('disables the fields and Discard while saving, and Escape does not close it', async () => {
    setViewport(390)
    const user = userEvent.setup()
    const onDiscard = vi.fn()
    render(<Harness saveState="saving" onDiscard={onDiscard} />)
    const dialog = screen.getByRole('dialog', { name: 'Add claim' })
    expect(within(dialog).getByLabelText('Start date')).toBeDisabled()
    expect(within(dialog).getByLabelText('Reference')).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Discard changes' })).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(onDiscard).not.toHaveBeenCalled()
  })
})

describe('FormPanel viewport crossing (WR-01)', () => {
  it('clears a stale unparsed-date record when the panel becomes a dialog, so Save works on a valid date', async () => {
    const cross = crossingViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    await user.type(screen.getByLabelText('Start date'), '12/0')
    await user.tab()
    // Flag it so the error is on screen, as it is after a refused Save.
    await user.click(screen.getByRole('button', { name: 'Save record' }))
    expect(screen.getByText(FORMAT_ERROR)).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()

    cross(390)
    const dialog = await screen.findByRole('dialog', { name: 'Add claim' })
    expect(screen.queryByText(FORMAT_ERROR)).toBeNull()

    // The remounted field holds the stored (empty) value; a valid date saves.
    await user.type(within(dialog).getByLabelText('Start date'), '12/08/2026')
    await user.click(within(dialog).getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('also saves on the way back to desktop with no date typed', async () => {
    const cross = crossingViewport(390)
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<Harness onSave={onSave} />)
    await user.type(screen.getByLabelText('End date'), '3/1')
    await user.tab()
    cross(1280)
    const region = await screen.findByRole('region', { name: 'Add claim' })
    await user.click(within(region).getByRole('button', { name: 'Save record' }))
    expect(onSave).toHaveBeenCalledTimes(1)
  })
})

describe('FormPanel saveDisabled', () => {
  it('default (omitted or false): Save is enabled and calls onSave', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    const { rerender } = render(<Harness onSave={onSave} />)
    const save = screen.getByRole('button', { name: 'Save record' })
    expect(save).toBeEnabled()
    await user.click(save)
    expect(onSave).toHaveBeenCalledTimes(1)
    rerender(<Harness onSave={onSave} saveDisabled={false} />)
    expect(screen.getByRole('button', { name: 'Save record' })).toBeEnabled()
  })

  it('true at 1280: the primary is disabled, never calls onSave, Discard still works', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onDiscard = vi.fn()
    render(<Harness onSave={onSave} onDiscard={onDiscard} saveDisabled saveLabel="Create Shipment" />)
    const save = screen.getByRole('button', { name: 'Create Shipment' })
    expect(save).toBeDisabled()
    await user.click(save)
    expect(onSave).not.toHaveBeenCalled()
    const discard = screen.getByRole('button', { name: 'Discard changes' })
    expect(discard).toBeEnabled()
    await user.click(discard)
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })

  it('true at 390 (the sheet): the same, inside the dialog', async () => {
    setViewport(390)
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onDiscard = vi.fn()
    render(<Harness onSave={onSave} onDiscard={onDiscard} saveDisabled />)
    const dialog = await screen.findByRole('dialog', { name: 'Add claim' })
    const save = within(dialog).getByRole('button', { name: 'Save record' })
    expect(save).toBeDisabled()
    await user.click(save)
    expect(onSave).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Discard changes' }))
    expect(onDiscard).toHaveBeenCalledTimes(1)
  })

  it('true while saving: still disabled and loading', () => {
    setViewport(1280)
    render(<Harness saveState="saving" saveDisabled />)
    const save = screen.getByRole('button', { name: 'Save record' })
    expect(save).toBeDisabled()
    expect(save).toHaveAttribute('data-loading', 'true')
    expect(save).toHaveAttribute('aria-busy', 'true')
  })

  it('flipping true to false enables the button and Save works', async () => {
    setViewport(1280)
    const user = userEvent.setup()
    const onSave = vi.fn()
    const { rerender } = render(<Harness onSave={onSave} saveDisabled />)
    expect(screen.getByRole('button', { name: 'Save record' })).toBeDisabled()
    rerender(<Harness onSave={onSave} saveDisabled={false} />)
    const save = screen.getByRole('button', { name: 'Save record' })
    expect(save).toBeEnabled()
    await user.click(save)
    expect(onSave).toHaveBeenCalledTimes(1)
  })
})
