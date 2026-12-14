import { describe, it, expect } from 'vitest'
import { stageStatusFor, STAGE_ORDER, STAGE_STRIP_LABEL, STAGE_TITLE, STAGE_WORD, type StageFacts } from './stage-status'
import { LOADING, FAILED, ready } from './loadable'

type Gate = 'pending' | 'approved' | 'blocked'
const facts = (over: Partial<StageFacts> & { gate?: Gate; sb?: string | null; leo?: string; egm?: string; closed?: string; status?: string } = {}): StageFacts => ({
  shipment: {
    gateStatus: over.gate ?? 'pending', shippingBillNo: over.sb ?? undefined, status: (over.status ?? 'pending') as never,
    leoDate: over.leo, egmDate: over.egm, edpmsClosedOn: over.closed,
  },
  invoices: over.invoices ?? ready([]),
  brc: over.brc ?? ready([]),
})

describe('stageStatusFor', () => {
  it('UI-SPEC example: invoice issued, gate pending, before Customs', () => {
    const r = stageStatusFor(facts({ invoices: ready([{ status: 'issued' }]) }))
    expect(r.stages.order).toBe('done')
    expect(r.stages.checks).toBe('in_progress')
    expect(r.stages.docs).toBe('done')
    expect(r.stages.customs).toBe('not_started')
    expect(r.current).toBe('checks')
  })
  it('gate approved: checks done; blocked: checks blocked and current', () => {
    expect(stageStatusFor(facts({ gate: 'approved' })).stages.checks).toBe('done')
    const b = stageStatusFor(facts({ gate: 'blocked' }))
    expect(b.stages.checks).toBe('blocked')
    expect(b.current).toBe('checks')
  })
  it('past Customs, gate not passed: checks not_started, never current (Q11)', () => {
    const r = stageStatusFor(facts({ sb: 'SB123' }))
    expect(r.stages.checks).toBe('not_started')
    expect(r.checksSkippedAtCustoms).toBe(true)
    expect(r.current).not.toBe('checks')
    expect(r.stages.customs).toBe('in_progress')
  })
  it('past Customs and blocked: checks blocked but never current', () => {
    const r = stageStatusFor(facts({ sb: 'SB123', gate: 'blocked' }))
    expect(r.stages.checks).toBe('blocked')
    expect(r.current).not.toBe('checks')
  })
  it('docs: draft or issued done, cancelled or none not done (Q10)', () => {
    expect(stageStatusFor(facts({ invoices: ready([{ status: 'draft' }]) })).stages.docs).toBe('done')
    expect(stageStatusFor(facts({ invoices: ready([{ status: 'cancelled' }]) })).stages.docs).not.toBe('done')
    expect(stageStatusFor(facts()).stages.docs).not.toBe('done')
  })
  it('loading source: loading true, never done', () => {
    const r = stageStatusFor(facts({ invoices: LOADING }))
    expect(r.loading).toBe(true)
    expect(r.stages.docs).not.toBe('done')
  })
  it('failed invoices: docs unknown, incomplete, never current', () => {
    const r = stageStatusFor(facts({ invoices: FAILED }))
    expect(r.stages.docs).toBe('unknown')
    expect(r.incomplete).toBe(true)
    expect(r.current).not.toBe('docs')
  })
  it('customs is done only on a LEO date; a shipping bill alone is in progress (D-01)', () => {
    expect(stageStatusFor(facts({ sb: '  ' })).stages.customs).toBe('not_started')
    expect(stageStatusFor(facts({ sb: null })).stages.customs).toBe('not_started')
    const billed = stageStatusFor(facts({ sb: '7654321' }))
    expect(billed.stages.customs).toBe('in_progress')
    expect(billed.current).toBe('docs')
    expect(stageStatusFor(facts({ sb: '7654321', leo: '2026-02-24' })).stages.customs).toBe('done')
  })
  it('shipped is done only on an EGM date (D-03); closure is not started without a closure', () => {
    expect(stageStatusFor(facts({ sb: 'X' })).stages.shipped).toBe('not_started')
    const r = stageStatusFor(facts({ sb: 'X', egm: '2026-03-01', brc: ready([{ status: 'realized' }]) }))
    expect(r.stages.shipped).toBe('done')
    expect(r.stages.closure).not.toBe('done')
  })
  it('closure is done on a recorded EDPMS closure, not_started otherwise', () => {
    expect(stageStatusFor(facts({ sb: 'X' })).stages.closure).toBe('not_started')
    expect(stageStatusFor(facts({ sb: 'X', closed: '2026-05-01' })).stages.closure).toBe('done')
  })
  it('realisation: realized done; partial/pending not; failed unknown+incomplete', () => {
    expect(stageStatusFor(facts({ brc: ready([{ status: 'realized' }]) })).stages.realisation).toBe('done')
    expect(stageStatusFor(facts({ brc: ready([{ status: 'partial' }, { status: 'pending' }]) })).stages.realisation).not.toBe('done')
    const r = stageStatusFor(facts({ brc: FAILED }))
    expect(r.stages.realisation).toBe('unknown')
    expect(r.incomplete).toBe(true)
  })
  it('exactly one in_progress or blocked whenever current is not null (all combinations)', () => {
    const gates: Gate[] = ['pending', 'approved', 'blocked']
    const sbs = [null, 'SB1']
    const invs = [LOADING, FAILED, ready([]), ready([{ status: 'draft' as const }]), ready([{ status: 'cancelled' as const }])]
    const brcs = [LOADING, FAILED, ready([]), ready([{ status: 'pending' as const }]), ready([{ status: 'overdue' as const }]), ready([{ status: 'realized' as const }])]
    for (const gate of gates) for (const sb of sbs) for (const invoices of invs) for (const brc of brcs) {
      const r = stageStatusFor(facts({ gate, sb, invoices, brc }))
      // Customs also reads In progress while a shipping bill waits for its LEO date (D-01).
      const active = STAGE_ORDER.filter((k) => !(k === 'customs' && sb && r.current !== k) && (r.stages[k] === 'in_progress' || r.stages[k] === 'blocked' && r.current === k))
      if (r.current !== null) {
        expect(active).toEqual([r.current])
        expect(['in_progress', 'blocked']).toContain(r.stages[r.current])
      }
    }
  })
  it('labels', () => {
    expect(STAGE_ORDER.map((k) => STAGE_STRIP_LABEL[k])).toEqual(['Order', 'Checks', 'Docs', 'Customs', 'Shipped', 'Realisation', 'Closure'])
    expect(STAGE_TITLE.docs).toBe('Documents')
    expect(Object.values(STAGE_WORD)).toEqual(['Done', 'In progress', 'Blocked', 'Not started', 'No data yet'])
  })
})
