import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { LockedScreen } from './LockedScreen'
import { FEATURE_ACCESS } from '@/lib/feature-access'
import { PAGE_TITLES } from '@/components/page-titles'

describe('LockedScreen', () => {
  it.each(['invoices', 'ca-dashboard'] as const)('D-09: %s shows its title, the locked card and Upgrade plan', (view) => {
    const onUpgrade = vi.fn()
    render(<LockedScreen view={view} onUpgrade={onUpgrade} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES[view])
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Not in your plan')
    expect(screen.getByText(FEATURE_ACCESS[view].description)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade plan' }))
    expect(onUpgrade).toHaveBeenCalledTimes(1)
  })
})
