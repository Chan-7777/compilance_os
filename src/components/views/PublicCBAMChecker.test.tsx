import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { PublicCBAMChecker } from './PublicCBAMChecker'

vi.mock('@/lib/supabase', () => ({ supabase: null }))

describe('PublicCBAMChecker', () => {
  it('has one h1 and labelled HS code fields', () => {
    render(<PublicCBAMChecker />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByLabelText('HS Code 1')).toBeInTheDocument()
    expect(screen.getByLabelText('HS Code 3')).toBeInTheDocument()
  })

  it('does not advance with no usable code', () => {
    render(<PublicCBAMChecker />)
    fireEvent.click(screen.getByRole('button', { name: /Check CBAM Exposure/ }))
    expect(screen.queryByText('Your results are ready')).toBeNull()
  })

  it('goes input, email gate, results with a Covered or Not covered word per code', async () => {
    render(<PublicCBAMChecker />)
    fireEvent.change(screen.getByLabelText('HS Code 1'), { target: { value: '72081000' } })
    fireEvent.click(screen.getByRole('button', { name: /Check CBAM Exposure/ }))
    expect(screen.getByText('Your results are ready')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Work email *'), { target: { value: 'a@b.co' } })
    fireEvent.click(screen.getByRole('button', { name: /View my CBAM results/ }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Results' })).toBeInTheDocument())
    expect(screen.getByText(/^(Covered|Not covered)$/)).toBeInTheDocument()
    expect(screen.getByText('CBAM 2026 Timeline')).toBeInTheDocument()
  })
})
