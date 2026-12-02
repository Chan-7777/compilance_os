import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'

type Result = { data: unknown; error: unknown }
const { results, filters, orders, calls, updates } = vi.hoisted(() => ({
  results: {} as Record<string, Result | (() => Promise<Result>)>,
  updates: [] as { table: string; payload: unknown }[],
  filters: [] as { table: string; col: string; val: unknown }[],
  orders: [] as { table: string; col: string; opts: unknown }[],
  calls: [] as string[],
}))

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    calls.push(table)
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'in', 'limit', 'single', 'maybeSingle']) b[m] = () => b
    b.update = (payload: unknown) => { updates.push({ table, payload }); return b }
    b.is = (col: string, val: unknown) => { filters.push({ table, col: `is:${col}`, val }); return b }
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
  linkRecord, listLinkCandidates, LINK_ERROR,
} from './records'
import { useShipmentRecords } from './useShipmentRecords'

const rowOf = (id: string): ShipmentRow => ({
  id, name: 'n', date: '2026-08-01', date_source: 'entered', shipping_bill_no: null, hs_code: null,
  shipment_value: null, value_currency: null, rodtep_rate: null, rodtep_match_type: null,
  rodtep_claimed: null, rodtep_claim_status: null, gate_status: 'pending',
})

beforeEach(() => {
  for (const k of Object.keys(results)) delete results[k]
  filters.length = 0; orders.length = 0; calls.length = 0; updates.length = 0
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

describe('linkRecord (D-10): one row proved, unlinked rows only', () => {
  const TABLE = { invoices: 'invoices', igst: 'igst_claims', brc: 'brc_firc_records' } as const

  it.each(['invoices', 'igst', 'brc'] as const)('%s: payload is only shipment_id, filtered by id and shipment_id is null', async (kind) => {
    results[TABLE[kind]] = { data: [{ id: 'r1' }], error: null }
    await expect(linkRecord(kind, 'r1', 's1')).resolves.toBeUndefined()
    expect(updates).toEqual([{ table: TABLE[kind], payload: { shipment_id: 's1' } }])
    expect(filters).toEqual([
      { table: TABLE[kind], col: 'id', val: 'r1' },
      { table: TABLE[kind], col: 'is:shipment_id', val: null },
    ])
  })

  it('a zero-row update (RLS no-op or already linked) throws the fixed sentence and logs', async () => {
    results.invoices = { data: [], error: null }
    await expect(linkRecord('invoices', 'r1', 's1')).rejects.toThrow(LINK_ERROR.invoices)
    expect(console.error).toHaveBeenCalled()
  })

  it('a database error throws the fixed sentence and never the database text', async () => {
    results.igst_claims = { data: null, error: { message: 'permission denied for table igst_claims' } }
    const err = await linkRecord('igst', 'r1', 's1').catch((e: Error) => e)
    expect((err as Error).message).toBe(LINK_ERROR.igst)
    expect((err as Error).message).not.toContain('permission')
  })

  it('an offline or demo shipment id throws without calling the database', async () => {
    await expect(linkRecord('brc', 'r1', 'local-1')).rejects.toThrow(LINK_ERROR.brc)
    await expect(linkRecord('brc', 'r1', 'ship-9')).rejects.toThrow(LINK_ERROR.brc)
    expect(calls).toEqual([])
  })

  it('the three sentences are the agreed texts', () => {
    expect(LINK_ERROR).toEqual({
      invoices: "Couldn't link the invoice. Nothing was changed. Try again.",
      igst: "Couldn't link the IGST claim. Nothing was changed. Try again.",
      brc: "Couldn't link the BRC record. Nothing was changed. Try again.",
    })
  })
})

describe('listLinkCandidates: unlinked records of the company, no guessing', () => {
  it('filters by company_id and shipment_id is null only, newest first', async () => {
    results.invoices = { data: [{ id: 'i1', invoice_number: 'INV-1', invoice_date: '2026-08-01', currency: 'USD', created_at: 'c' }], error: null }
    results.igst_claims = { data: [{ id: 'g1', shipping_bill_no: '123', arn_no: null, igst_paid: 500, invoice_value: 1, shipping_bill_date: '2026-08-02', created_at: 'c' }], error: null }
    results.brc_firc_records = { data: [{ id: 'b1', invoice_no: 'INV-9', document_no: null, invoice_amount: 900, invoice_currency: 'EUR', invoice_date: '2026-08-03', created_at: 'c' }], error: null }
    const inv = await listLinkCandidates('invoices', 'co1')
    const igst = await listLinkCandidates('igst', 'co1')
    const brc = await listLinkCandidates('brc', 'co1')
    expect(inv[0]).toMatchObject({ id: 'i1', identifier: 'INV-1', currency: 'USD', date: '2026-08-01', amount: null })
    expect(igst[0]).toMatchObject({ id: 'g1', identifier: '123', amount: 500, currency: 'INR', date: '2026-08-02' })
    expect(brc[0]).toMatchObject({ id: 'b1', identifier: 'INV-9', amount: 900, currency: 'EUR', date: '2026-08-03' })
    for (const t of ['invoices', 'igst_claims', 'brc_firc_records']) {
      expect(filters.filter((f) => f.table === t)).toEqual([
        { table: t, col: 'company_id', val: 'co1' },
        { table: t, col: 'is:shipment_id', val: null },
      ])
      expect(orders.some((o) => o.table === t && (o.opts as { ascending: boolean }).ascending === false)).toBe(true)
    }
  })

  it('a failed read throws the load sentence of the kind', async () => {
    results.invoices = { data: null, error: { message: 'boom' } }
    await expect(listLinkCandidates('invoices', 'co1')).rejects.toThrow(RECORD_LOAD_ERROR.invoices)
  })
})
