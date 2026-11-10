import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ErrorBoundary } from './ErrorBoundary'

// A crash inside a screen that renders the ds PageHeader must still leave exactly one h1
// on the page (review IN-07). The fallback renders the title as the h1 only when it is
// given one; on every other screen the top bar owns the h1 and the fallback adds none.

const state = { crash: true }

function Thrower() {
  if (state.crash) throw new Error('boom: could not read the row')
  return <p>Screen content</p>
}

function renderBoundary(props: { title?: string }) {
  return render(
    <ErrorBoundary label="igst-tracker" title={props.title}>
      <Thrower />
    </ErrorBoundary>,
  )
}

afterEach(() => {
  state.crash = true
  vi.restoreAllMocks()
})

describe('ErrorBoundary with a title', () => {
  it('renders exactly one h1 with the title, the crash text and the error message', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderBoundary({ title: 'IGST Refunds' })

    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('IGST Refunds')
    expect(screen.getByText('Something went wrong in igst-tracker')).toBeInTheDocument()
    expect(screen.getByText('boom: could not read the row')).toBeInTheDocument()
    expect(spy.mock.calls.some(call => call[0] === '[ErrorBoundary:igst-tracker]')).toBe(true)
  })
})

describe('ErrorBoundary without a title', () => {
  it('renders the same fallback with no heading at all', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    renderBoundary({})

    expect(screen.queryAllByRole('heading')).toHaveLength(0)
    expect(screen.getByText('Something went wrong in igst-tracker')).toBeInTheDocument()
    expect(screen.getByText('boom: could not read the row')).toBeInTheDocument()
    expect(spy.mock.calls.some(call => call[0] === '[ErrorBoundary:igst-tracker]')).toBe(true)
  })

  it('says "this view" when there is no label', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Thrower />
      </ErrorBoundary>,
    )
    expect(screen.getByText('Something went wrong in this view')).toBeInTheDocument()
  })
})

describe('ErrorBoundary Try again', () => {
  it.each([{ title: 'IGST Refunds' }, {}])('clears the error and renders the children again (%o)', (props) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderBoundary(props)
    expect(screen.queryByText('Screen content')).toBeNull()

    state.crash = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(screen.getByText('Screen content')).toBeInTheDocument()
    expect(screen.queryByText(/Something went wrong/)).toBeNull()
    expect(screen.queryAllByRole('heading')).toHaveLength(0)
  })
})
