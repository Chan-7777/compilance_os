import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { Settings } from './Settings'

const props: ComponentProps<typeof Settings> = {
  companyProfile: { name: 'Co' } as ComponentProps<typeof Settings>['companyProfile'],
  selectedProduct: '',
  selectedCountries: [],
  onUpdateProfile: vi.fn(),
  onSelectProduct: vi.fn(),
  onToggleCountry: vi.fn(),
}

describe('Settings: your role', () => {
  it('offers the role choice when given one', () => {
    render(<Settings {...props} accountRole={{ companyId: 'co-1', role: 'ca', onSaved: vi.fn() }} />)
    expect(screen.getByRole('heading', { name: 'What best describes you?' })).toBeInTheDocument()
  })

  it('hides it otherwise', () => {
    render(<Settings {...props} />)
    expect(screen.queryByRole('heading', { name: 'What best describes you?' })).not.toBeInTheDocument()
  })
})
