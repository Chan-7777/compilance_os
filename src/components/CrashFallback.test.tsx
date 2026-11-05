import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CrashFallback } from './CrashFallback'

// Plan 02.1-14: the crash fallback has a line icon and a teal button, no emoji
// (D-01, D-17). Its sentence is unchanged.

const EMOJI = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

describe('CrashFallback', () => {
  it('renders no emoji character', () => {
    const { container } = render(<CrashFallback onReload={() => {}} />)
    expect(EMOJI.test(container.textContent ?? '')).toBe(false)
    expect(EMOJI.test(container.innerHTML)).toBe(false)
  })

  it('shows the TriangleAlert line icon', () => {
    const { container } = render(<CrashFallback onReload={() => {}} />)
    expect(container.querySelector('svg.lucide-triangle-alert')).not.toBeNull()
  })

  it('keeps the heading and the unchanged sentence', () => {
    render(<CrashFallback onReload={() => {}} />)
    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(
      screen.getByText('Our team has been notified. Please refresh to continue.'),
    ).toBeInTheDocument()
  })

  it('has one teal "Refresh page" button that calls onReload', async () => {
    const onReload = vi.fn()
    render(<CrashFallback onReload={onReload} />)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    const btn = screen.getByRole('button', { name: 'Refresh page' })
    expect(btn).toHaveStyle({ backgroundColor: '#0F766E' })
    await userEvent.click(btn)
    expect(onReload).toHaveBeenCalledTimes(1)
  })
})
