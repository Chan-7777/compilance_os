import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { CompanyProfile, CountryCode } from '@/types'

// The API keys section read api_keys.key_prefix, a column the table does not
// have, so production listed nothing (400) and could not create a key.
// Nothing consumes API keys, so the section is removed.
const tables: string[] = []
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'then') return (resolve: any) => resolve({ data: null, error: null })
      return () => chain
    },
  })
  return {
    supabase: {
      from: (table: string) => { tables.push(table); return chain },
      auth: { getUser: async () => ({ data: { user: null } }) },
      functions: { invoke: async () => ({ data: null, error: null }) },
    },
  }
})

import { Settings } from './Settings'
import * as api from '@/lib/api'

const props = {
  companyProfile: { name: 'Test Company', size: 'small' } as CompanyProfile,
  selectedProduct: 'steel',
  selectedCountries: ['EU'] as CountryCode[],
  onUpdateProfile: vi.fn(),
  onSelectProduct: vi.fn(),
  onToggleCountry: vi.fn(),
}

describe('Settings without the API keys section', () => {
  beforeEach(() => { tables.length = 0 })

  it('never queries api_keys', () => {
    render(<Settings {...props} />)
    expect(tables).not.toContain('api_keys')
  })

  it('has no Developer tab and no API Keys heading', () => {
    render(<Settings {...props} />)
    expect(screen.queryByRole('tab', { name: /developer/i })).toBeNull()
    expect(screen.queryByText(/api keys/i)).toBeNull()
  })

  it('the Notifications tab shows the WhatsApp settings', () => {
    render(<Settings {...props} />)
    fireEvent.click(screen.getByRole('tab', { name: /notifications/i }))
    expect(screen.getByText('WhatsApp Alerts')).toBeVisible()
  })

  it('api.ts no longer exports the API key functions', () => {
    const mod = api as Record<string, unknown>
    expect(mod.fetchAPIKeys).toBeUndefined()
    expect(mod.createAPIKey).toBeUndefined()
    expect(mod.revokeAPIKey).toBeUndefined()
  })
})
