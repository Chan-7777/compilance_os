import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { LockedScreen } from './LockedScreen'
import { FEATURE_ACCESS } from '@/lib/feature-access'
import { PAGE_TITLES } from '@/components/page-titles'

describe('LockedScreen', () => {
  it.each(['igst-tracker', 'brc-firc', 'license-tracker'] as const)('D-18: %s shows its title, what it does, the unlock line and Buy credits', (view) => {
    const onUpgrade = vi.fn()
    render(<LockedScreen view={view} onUpgrade={onUpgrade} />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(PAGE_TITLES[view])
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Opens after your first purchase')
    expect(screen.getByText(FEATURE_ACCESS[view].description)).toBeInTheDocument()
    expect(screen.getByText('Opens for good after your first credit purchase')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Buy credits' }))
    expect(onUpgrade).toHaveBeenCalledTimes(1)
  })
})
