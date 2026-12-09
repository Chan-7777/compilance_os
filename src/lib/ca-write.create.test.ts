import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { createClientShipment } from './ca-write'

const fields = { name: 'n', product: 'steel', country: 'EU', date: '2026-01-01', shipmentValue: 10 }
const call = () => createClientShipment('c1', fields, 'req-1')

describe('createClientShipment', () => {
  beforeEach(() => { rpc.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })

  it('sends the request id and the INR value, and returns the new id', async () => {
    rpc.mockResolvedValue({ data: 's1', error: null })
    expect(await call()).toEqual({ id: 's1' })
    expect(rpc).toHaveBeenCalledWith('ca_create_client_shipment', {
      p_client: 'c1', p_request_id: 'req-1',
      p_fields: { name: 'n', product: 'steel', country: 'EU', date: '2026-01-01', shipment_value: 10, value_currency: 'INR' },
    })
  })
  it.each(['PT409', '23505'])('counts a repeat (%s) as saved', async code => {
    rpc.mockResolvedValue({ data: null, error: { code } })
    expect(await call()).toEqual({ id: null })
  })
  it('offers Buy credits on 402 and not on 403', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PT402' } })
    expect(await call()).toMatchObject({ failure: { buyCredits: true } })
    rpc.mockResolvedValue({ data: null, error: { code: 'PT403' } })
    expect(await call()).toMatchObject({ failure: { buyCredits: false } })
  })
})
