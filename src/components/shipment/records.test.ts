import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

type Result = { data: unknown; error: unknown }
const { results, filters, orders, calls } = vi.hoisted(() => ({
  results: {} as Record<string, Result | (() => Promise<Result>)>,
  filters: [] as { table: string; col: string; val: unknown }[],
  orders: [] as { table: string; col: string; opts: unknown }[],
  calls: [] as string[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    calls.push(table)
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'in', 'limit', 'single', 'maybeSingle']) b[m] = () => b
    b.eq = (col: string, val: unknown) => { filters.push({ table, col, val }); return b }
    b.order = (col: string, opts: unknown) => { orders.push({ table, col, opts }); return b }
    b.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
      const r = results[table]
      const p = typeof r === 'function' ? r() : Promise.resolve(r ?? { data: [], error: null })
      return p.then(ok, fail)
    }
    return b
  }
  return { supabase: { from: (t: string) => builder(t) } }
})

const figuresMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ fetchShipmentLineFigures: figuresMock }))

import {
  loadShipmentRow, loadInvoicesFor, loadIgstClaimsFor, loadBrcRecordsFor, loadLineFiguresFor,
  isOfflineShipmentId, RECORD_LOAD_ERROR, type ShipmentRow,
} from './records'
import { useShipmentRecords } from './useShipmentRecords'

const rowOf = (id: string): ShipmentRow => ({
  id, name: 'n', date: '2026-08-01', date_source: 'entered', shipping_bill_no: null, hs_code: null,
  shipment_value: null, value_currency: null, rodtep_rate: null, rodtep_match_type: null,
  rodtep_claimed: null, rodtep_claim_status: null, gate_status: 'pending',
})

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  filters.length = 0; orders.length = 0; calls.length = 0
  figuresMock.mockReset(); figuresMock.mockResolvedValue(new Map())
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('loaders filter by shipment_id only (D-10)', () => {
  it('invoices, igst and brc use eq shipment_id and never a bill or invoice number', async () => {
    results.invoices = { data: [{ id: 'i1', kind: 'commercial', status: 'draft' }], error: null }
    results.invoice_line_items = { data: [], error: null }
    await loadInvoicesFor('s1'); await loadIgstClaimsFor('s1'); await loadBrcRecordsFor('s1')
    for (const t of ['invoices', 'igst_claims', 'brc_firc_records']) {
      expect(filters.filter((x) => x.table === t)).toEqual([{ table: t, col: 'shipment_id', val: 's1' }])
      expect(orders.some((o) => o.table === t && (o.opts as { ascending: boolean }).ascending === false)).toBe(true)
    }
    expect(filters.some((f) => ['shipping_bill_no', 'invoice_no', 'invoice_number'].includes(f.col))).toBe(false)
  })
  it('invoices come back with every kind and status, built into documents', async () => {
    results.invoices = { data: [
      { id: 'a', kind: 'proforma', status: 'cancelled' }, { id: 'b', kind: 'commercial', status: 'issued' },
    ], error: null }
    results.invoice_line_items = { data: [], error: null }
    const docs = await loadInvoicesFor('s1')
    expect(docs.map((d) => d.invoice.status)).toEqual(['cancelled', 'issued'])
  })
  it('row is selected by id', async () => {
    results.shipments = { data: rowOf('s1'), error: null }
    const r = await loadShipmentRow('s1')
    expect(r?.id).toBe('s1')
    expect(filters).toContainEqual({ table: 'shipments', col: 'id', val: 's1' })
  })
})

describe('offline ids', () => {
  it('local- and ship- ids never reach the database', async () => {
    expect(isOfflineShipmentId('local-1')).toBe(true)
    expect(isOfflineShipmentId('ship-9')).toBe(true)
    expect(isOfflineShipmentId('abc')).toBe(false)
    expect(await loadShipmentRow('local-1')).toBeNull()
    expect(await loadInvoicesFor('ship-1')).toEqual([])
    expect(await loadIgstClaimsFor('local-2')).toEqual([])
    expect(await loadBrcRecordsFor('local-2')).toEqual([])
    expect(calls).toEqual([])
  })
})

describe('failures', () => {
  it('throw the fixed sentence, never the database text, and log the real error', async () => {
    results.invoices = { data: null, error: { message: 'relation secret_table missing' } }
    results.igst_claims = { data: null, error: { message: 'secret igst' } }
    results.brc_firc_records = { data: null, error: { message: 'secret brc' } }
    results.shipments = { data: null, error: { message: 'secret row' } }
    await expect(loadInvoicesFor('s1')).rejects.toThrow(new Error(RECORD_LOAD_ERROR.invoices))
    await expect(loadIgstClaimsFor('s1')).rejects.toThrow(new Error(RECORD_LOAD_ERROR.igst))
    await expect(loadBrcRecordsFor('s1')).rejects.toThrow(new Error(RECORD_LOAD_ERROR.brc))
    await expect(loadShipmentRow('s1')).rejects.toThrow(new Error(RECORD_LOAD_ERROR.row))
    expect(RECORD_LOAD_ERROR.invoices).toBe("Couldn't load invoices.")
    expect(RECORD_LOAD_ERROR.igst).toBe("Couldn't load IGST claims.")
    expect(RECORD_LOAD_ERROR.brc).toBe("Couldn't load BRC records.")
    expect(RECORD_LOAD_ERROR.row).toBe("Couldn't load this shipment.")
    expect(console.error).toHaveBeenCalled()
  })
  it('line figures pick this shipment from the map', async () => {
    figuresMock.mockResolvedValue(new Map([['s1', { lines: [] }]]))
    expect(await loadLineFiguresFor(rowOf('s1'))).toEqual({ lines: [] })
    expect(figuresMock).toHaveBeenCalledWith([{ id: 's1', date: '2026-08-01' }])
    expect(await loadLineFiguresFor(rowOf('s2'))).toBeNull()
  })
})

describe('useShipmentRecords', () => {
  it('starts loading, then ready; figures load after the row', async () => {
    results.shipments = { data: rowOf('s1'), error: null }
    const { result } = renderHook(() => useShipmentRecords('s1'))
    expect(result.current.invoices.state).toBe('loading')
    await waitFor(() => expect(result.current.brc.state).toBe('ready'))
    await waitFor(() => expect(result.current.figures.state).toBe('ready'))
    expect(figuresMock).toHaveBeenCalled()
  })
  it('a failed kind is failed while others are ready; retryFailed reloads only it', async () => {
    results.shipments = { data: rowOf('s1'), error: null }
    results.invoices = { data: null, error: { message: 'x' } }
    const { result } = renderHook(() => useShipmentRecords('s1'))
    await waitFor(() => expect(result.current.invoices.state).toBe('failed'))
    await waitFor(() => expect(result.current.brc.state).toBe('ready'))
    const brcCalls = calls.filter((c) => c === 'brc_firc_records').length
    results.invoices = { data: [], error: null }
    results.invoice_line_items = { data: [], error: null }
    act(() => result.current.retryFailed())
    await waitFor(() => expect(result.current.invoices.state).toBe('ready'))
    expect(calls.filter((c) => c === 'brc_firc_records').length).toBe(brcCalls)
  })
  it('ignores a late answer for the previous shipment id', async () => {
    let release: (r: Result) => void = () => {}
    results.igst_claims = () => new Promise<Result>((r) => { release = r })
    const { result, rerender } = renderHook(({ id }) => useShipmentRecords(id), { initialProps: { id: 's1' } })
    await waitFor(() => expect(calls).toContain('igst_claims'))
    results.igst_claims = { data: [{ id: 'for-s2' }], error: null }
    rerender({ id: 's2' })
    await waitFor(() => expect(result.current.igst.state).toBe('ready'))
    act(() => release({ data: [{ id: 'late-for-s1' }], error: null }))
    await new Promise((r) => setTimeout(r, 20))
    const igst = result.current.igst
    expect(igst.state === 'ready' && (igst.data as { id: string }[])[0].id).toBe('for-s2')
  })
})
