import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NotFound } from './NotFound'
import { NOT_FOUND_TITLE } from './page-titles'

describe('NotFound', () => {
  it('has one h1, one h2 and one way home', () => {
    const onHome = vi.fn()
    render(<NotFound onHome={onHome} />)
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent(NOT_FOUND_TITLE)
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Go to Dashboard' }))
    expect(onHome).toHaveBeenCalledTimes(1)
  })

  it('has no emoji', () => {
    const { container } = render(<NotFound onHome={() => {}} />)
    expect(container.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u)
  })
})
