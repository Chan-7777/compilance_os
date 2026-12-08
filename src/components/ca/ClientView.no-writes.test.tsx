// R7 / R8 guard: opening any client screen writes nothing.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, act } from '@testing-library/react'
import { CLIENT, h, reset, seed, shipmentRow } from './test-supabase'

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('./test-supabase')).supabase }))

import { ClientView } from './ClientView'

const PATHS = [
  '', '/shipments', `/shipments/${shipmentRow.id}`, '/invoices', '/checklist', '/risk', '/rodtep', '/eu-compliance',
  '/label-validator', '/igst-tracker', '/brc-firc', '/license-tracker',
]

beforeEach(() => { reset(); seed(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { cleanup() })

describe('client view writes nothing on open', () => {
  it.each(PATHS)('/ca-dashboard/<id>%s', async (sub) => {
    const local = vi.spyOn(Storage.prototype, 'setItem')
    render(<ClientView path={`/ca-dashboard/${CLIENT}${sub}`} onNavigatePath={() => {}} />)
    await screen.findByRole('navigation', { name: 'Client screens' })
    await act(async () => { await new Promise((r) => setTimeout(r, 600)) })
    window.dispatchEvent(new Event('pagehide'))
    expect(h.writes).toEqual([])
    expect(h.rpcs.filter((n) => n !== 'list_ca_links' && n !== 'ca_client_context')).toEqual([])
    expect(local).not.toHaveBeenCalled()
    local.mockRestore()
    for (const f of h.filters) if (f.col === 'company_id') expect(f.val).toBe(CLIENT)
  })
})
