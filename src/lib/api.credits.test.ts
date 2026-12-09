// Plain refusals and one request key per paid action (07-10).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('./supabase', () => {
  const chain: Record<string, unknown> = {}
  chain.select = () => chain
  chain.eq = () => chain
  chain.maybeSingle = async () => ({ data: null })
  return { supabase: { functions: { invoke }, from: () => chain } }
})

import {
  creditFunctionError, fetchChecklist, generateAIChecklist, importRefusalReason, processInvoiceOCR,
  reviewDocuments, reviewExportContract, checkHSMismatch, analyzeLabelVision,
} from './api'
import {
  creditRefusal, functionRefusal, isAlreadySaved, newRequestKey, onCreditRefusal, type CreditRefusal,
} from './credits'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const refused = (status: number, body: unknown) => ({
  data: null,
  error: { message: 'non-2xx', context: new Response(JSON.stringify(body), { status }) },
})

beforeEach(() => { invoke.mockReset() })

describe('the refusal map', () => {
  it.each([
    [{ hint: 'VIEW_ONLY' }, 'View only - ask the owner', false],
    [{ code: 'PT403' }, 'View only - ask the owner', false],
    [{ hint: 'IEC_OR_GSTIN_NEEDED' }, 'Add a valid IEC or GSTIN in Settings to use your free credits. One free grant per PAN.', false],
    [{ hint: 'FREE_IMPORT_LOCKED' }, 'This shipping bill was imported free, so its number and date cannot be changed. Contact support if they are wrong.', false],
    [{ hint: 'SB_NUMBER_LOCKED' }, 'The shipping bill number of a paid shipment cannot be changed. Contact support if it is wrong.', false],
    [{ hint: 'SIGNED_IN_ONLY' }, 'Sign in to save shipments.', false],
    [{ hint: 'RECOVERY_LOCKED' }, 'Recovery tools unlock', true],
    [{ hint: 'TEAM_NEEDS_PURCHASE' }, 'Adding team members unlocks', true],
    [{ code: 'PT402', hint: 'NOT_ENOUGH_CREDITS', message: 'The free credits for this PAN were already used' }, 'The free credits for this PAN were already used', true],
  ])('words %j', (error, text, buy) => {
    const r = creditRefusal(error)
    expect(r?.text).toContain(text)
    expect(r?.buyCredits).toBe(buy)
  })

  it('sends the missing IEC or GSTIN to Settings, not to Buy credits', () => {
    expect(creditRefusal({ hint: 'IEC_OR_GSTIN_NEEDED' })).toMatchObject({ settings: true, buyCredits: false })
  })

  it('counts a duplicate request and a client_request_id unique violation as saved', () => {
    expect(creditRefusal({ code: 'PT409', hint: 'DUPLICATE_REQUEST' })).toMatchObject({ alreadySaved: true, text: '' })
    expect(isAlreadySaved({ code: '23505', message: 'duplicate key value violates unique constraint "shipments_client_request_id_key"' })).toBe(true)
    expect(isAlreadySaved({ code: '23505', message: 'duplicate key value violates unique constraint "x_pkey"' })).toBe(false)
  })

  it('never shows a server message string, and leaves unknown errors alone', () => {
    expect(creditRefusal({ code: 'PT402', hint: 'NOT_ENOUGH_CREDITS', message: 'secret server detail' })?.text).not.toContain('secret')
    expect(creditRefusal({ code: '23514', message: 'check violation' })).toBeNull()
    expect(creditRefusal(null)).toBeNull()
  })

  it('words a refused AI check with its cost from the price file', () => {
    expect(functionRefusal(402, 'NOT_ENOUGH_CREDITS')?.text).toBe('Not enough credits. This check costs 1 credit.')
    expect(functionRefusal(402, 'NOT_ENOUGH_CREDITS', 'contract_review')?.text).toBe('Not enough credits. This check costs 3 credits.')
    expect(functionRefusal(403, 'VIEW_ONLY')?.text).toContain('View only')
    expect(functionRefusal(429, undefined)?.text).toContain("today's limit")
    expect(functionRefusal(500, 'CREDIT_ERROR')).toBeNull()
  })

  it('makes a fresh UUID key each time', () => {
    const a = newRequestKey()
    expect(a).toMatch(UUID)
    expect(newRequestKey()).not.toBe(a)
  })
})

describe('request keys on the six metered calls', () => {
  const bodyOf = () => invoke.mock.calls.at(-1)![1].body

  it('each call sends a UUID requestKey, and a given key is reused', async () => {
    invoke.mockResolvedValue({ data: { items: [], success: true, data: {}, answers: {}, mock: false }, error: null })
    await processInvoiceOCR('b64', 'a.pdf'); expect(bodyOf().requestKey).toMatch(UUID)
    await reviewDocuments([], undefined); expect(bodyOf().requestKey).toMatch(UUID)
    await reviewExportContract({ contractType: 'other', partyPosition: 'exporter', contractText: 'x' }); expect(bodyOf().requestKey).toMatch(UUID)
    await checkHSMismatch({ hsCode: '7306', productDescription: 'pipes' }); expect(bodyOf().requestKey).toMatch(UUID)
    await analyzeLabelVision('img', [], 'DE', 'steel'); expect(bodyOf().requestKey).toMatch(UUID)
    await generateAIChecklist('999999', 'Thing', ['EU']); expect(bodyOf().requestKey).toMatch(UUID)

    const key = newRequestKey()
    await processInvoiceOCR('b64', 'a.pdf', key)
    expect(bodyOf().requestKey).toBe(key)
    await processInvoiceOCR('b64', 'a.pdf', key)
    expect(bodyOf().requestKey).toBe(key)
    await generateAIChecklist('999999', 'Thing', ['EU'], key)
    expect(bodyOf().requestKey).toBe(key)
  })

  it('a 402 from an AI function throws the plain text and announces the refusal', async () => {
    invoke.mockResolvedValue(refused(402, { code: 'NOT_ENOUGH_CREDITS', error: 'Not enough credits' }))
    const seen: CreditRefusal[] = []
    const off = onCreditRefusal(r => seen.push(r))
    await expect(processInvoiceOCR('b64', 'a.pdf')).rejects.toThrow('Not enough credits. This check costs 1 credit.')
    await expect(reviewExportContract({ contractType: 'other', partyPosition: 'exporter', contractText: 'x' }))
      .rejects.toThrow('This check costs 3 credits.')
    off()
    expect(seen).toHaveLength(2)
    expect(seen[0]).toMatchObject({ kind: 'NOT_ENOUGH_CREDITS', buyCredits: true })
  })

  it('a 403 VIEW_ONLY from an AI function shows the view-only text', async () => {
    invoke.mockResolvedValue(refused(403, { code: 'VIEW_ONLY', error: 'x' }))
    await expect(checkHSMismatch({ hsCode: '7306', productDescription: 'p' })).rejects.toThrow('View only')
  })

  it('keeps each call\'s own error for anything else', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(processInvoiceOCR('b64', 'a.pdf')).rejects.toThrow('boom')
    expect(await creditFunctionError({ message: 'x', context: new Response('{}', { status: 500 }) })).toBeNull()
  })
})

describe('checklist on request only', () => {
  it('fetchChecklist makes no function call for an HS code that is not in the local database', async () => {
    const { items } = await fetchChecklist('steel', 'EU', '999999', 'Thing', ['EU'])
    expect(invoke).not.toHaveBeenCalled()
    expect(items.length).toBeGreaterThan(0)
  })

  it('merges the items the user asked for', async () => {
    const asked = [{ id: 1, category: 'Testing', item: 'Residue report', priority: 'high', phase: 'pre-shipment' }]
    const { items } = await fetchChecklist('steel', 'EU', '999999', 'Thing', ['EU'], asked)
    expect(items.some(i => i.item === 'Residue report')).toBe(true)
  })
})

describe('CSV import refusals', () => {
  it('says what imports free and what costs 10 credits when credits run out', () => {
    const text = importRefusalReason({ code: 'PT402', hint: 'NOT_ENOUGH_CREDITS' }, 'Insert failed')
    expect(text).toBe('Not enough credits for the new shipments in this file. Shipping bills dated before you signed up import free, once each; every other new shipment costs 10 credits. Nothing from this batch was saved.')
  })

  it('lists why an update of a locked shipping bill was refused', () => {
    expect(importRefusalReason({ hint: 'FREE_IMPORT_LOCKED' }, 'Update failed')).toContain('imported free')
    expect(importRefusalReason({ hint: 'SB_NUMBER_LOCKED' }, 'Update failed')).toContain('paid shipment')
  })

  it('keeps the old wording for other errors', () => {
    expect(importRefusalReason({ code: '23514', message: 'bad row' }, 'Insert failed')).toBe('Insert failed: bad row')
  })
})
