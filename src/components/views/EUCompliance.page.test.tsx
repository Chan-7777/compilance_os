import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EUCompliance } from './EUCompliance'
import type { CompanyProfile, CountryCode } from '@/types'

vi.mock('@/lib/eu-documents', () => ({
  generateEUDRDueDiligenceStatement: vi.fn(),
  generateGSPStatement: vi.fn(),
  generateREXDeclaration: vi.fn(),
}))

const profile = { name: 'Meridian Tubes & Alloys Pvt Ltd', size: 'small', iec: '0913045672' } as CompanyProfile
const renderPage = (countries: CountryCode[]) =>
  render(<EUCompliance companyProfile={profile} selectedProduct="Steel pipes" selectedCountries={countries} shipments={[]} />)

describe('EU Compliance page structure', () => {
  it('EU branch: one h1, the subtitle, an EU chip and two tabs', () => {
    renderPage(['EU'])
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s.map(h => h.textContent)).toEqual(['EU Compliance'])
    expect(screen.queryByRole('heading', { level: 2, name: 'EU Compliance' })).toBeNull()
    expect(screen.getByText('EU supply chain compliance tools and commercial document drafting for Indian exporters')).toBeTruthy()
    expect(screen.getByLabelText('European Union') ?? screen.getByTitle('European Union')).toBeTruthy()
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map(t => t.textContent)).toEqual(['Document drafting', 'Supply chain due diligence'])
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
  })

  it('non-EU branch: one h1, an empty state, no tabs, no button, no form', () => {
    renderPage(['UAE'])
    expect(screen.getAllByRole('heading', { level: 1 }).map(h => h.textContent)).toEqual(['EU Compliance'])
    expect(screen.getByRole('heading', { name: 'EU is not one of your markets' })).toBeTruthy()
    expect(screen.getByText('Add the European Union as a target market in Settings to unlock EU-specific compliance tools and document drafting.')).toBeTruthy()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })
})
