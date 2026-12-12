import './ds.css'
import { useId, useState } from 'react'
import { ds, dsCssVars } from '@theme/ds'
import { MERIDIAN } from './demo-data'
import { PreviewHead } from './Preview'
import { BRCFIRCView, type BRCFIRCViewProps } from './BRCFIRCView'
import type { BRCRecord, BRCRecordInput, BRCShipment } from './brc-view-model'

// ?demo=brc (Release B-1, D-14): the BRC / FIRC pilot screen alone, from
// Meridian dummy data, with no database access. Anyone can open this URL, so it
// holds fictional rows only and imports no database client or API module (D-13).
// Saves and deletes are simulated: they wait 600ms, change local state only, and
// resolve true, or false when the matching switch is on.

const INITIAL = MERIDIAN.brc.records as unknown as BRCRecord[]
const SHIPMENTS = MERIDIAN.brc.shipments as unknown as BRCShipment[]
const DELAY_MS = 600

type Mode =
  | 'ready'
  | 'loading'
  | 'empty'
  | 'load-failed'
  | 'no-company'
  | 'shipments-loading'
  | 'saves-fail'
  | 'deletes-fail'

const MODES: { value: Mode; label: string }[] = [
  { value: 'ready', label: 'Ready' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Empty' },
  { value: 'load-failed', label: 'Load failed' },
  { value: 'no-company', label: 'No company' },
  { value: 'shipments-loading', label: 'Shipments loading' },
  { value: 'saves-fail', label: 'Saves fail' },
  { value: 'deletes-fail', label: 'Deletes fail' },
]

const wait = () => new Promise<void>(resolve => setTimeout(resolve, DELAY_MS))

// The form no longer carries an invoice no; an older record keeps the one it had.
function toRecord(input: BRCRecordInput, id: string, previous?: BRCRecord): BRCRecord {
  return { ...input, id, invoice_no: previous?.invoice_no ?? null, notes: input.notes, created_at: '2026-10-30T09:00:00Z' }
}

export function BRCDemoPage() {
  const groupId = useId()
  const [mode, setMode] = useState<Mode>('ready')
  const [records, setRecords] = useState<BRCRecord[]>(INITIAL)
  const [nextId, setNextId] = useState(1)

  const choose = (next: Mode) => {
    // Empty clears the list; leaving Empty brings the Meridian rows back.
    if (next === 'empty') setRecords([])
    else if (mode === 'empty') setRecords(INITIAL)
    setMode(next)
  }

  const onSave: BRCFIRCViewProps['onSave'] = async (input, editId) => {
    await wait()
    if (mode === 'saves-fail') return false
    if (editId) {
      setRecords(list => list.map(r => (r.id === editId ? toRecord(input, editId, r) : r)))
    } else {
      setRecords(list => [toRecord(input, `demo-new-${nextId}`), ...list])
      setNextId(n => n + 1)
    }
    return true
  }

  const onDelete: BRCFIRCViewProps['onDelete'] = async id => {
    await wait()
    if (mode === 'deletes-fail') return false
    setRecords(list => list.filter(r => r.id !== id))
    return true
  }

  const status: BRCFIRCViewProps['status'] =
    mode === 'loading' ? 'loading' : mode === 'load-failed' ? 'error' : mode === 'no-company' ? 'no-company' : 'ready'

  return (
    <>
      <PreviewHead />
      <div className="ds-root" style={{ ...dsCssVars, background: ds.colors.page, minHeight: '100vh' }}>
        {/* Preview chrome, outside the view: caption-size text, no heading element. */}
        <div className="ds-page" style={{ paddingBottom: 0 }}>
          <fieldset
            role="radiogroup"
            style={{
              margin: 0,
              padding: ds.spacing.md,
              border: `1px solid ${ds.colors.divider}`,
              borderRadius: ds.radius.base,
              background: ds.colors.surface,
              display: 'flex',
              flexWrap: 'wrap',
              gap: ds.spacing.md,
              fontSize: ds.fontSize.caption,
              color: ds.colors.textMuted,
            }}
          >
            <legend style={{ padding: `0 ${ds.spacing.xs}`, fontWeight: ds.fontWeight.strong }}>Preview state</legend>
            {MODES.map(m => (
              <label
                key={m.value}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: ds.spacing.xs,
                  minHeight: '44px',
                  fontSize: ds.fontSize.body,
                }}
              >
                <input
                  type="radio"
                  style={{ width: '16px', height: '16px', margin: 0 }}
                  name={groupId}
                  value={m.value}
                  checked={mode === m.value}
                  onChange={() => choose(m.value)}
                />
                {m.label}
              </label>
            ))}
          </fieldset>
        </div>
        <BRCFIRCView
          status={status}
          records={records}
          shipments={SHIPMENTS}
          shipmentsStatus={mode === 'shipments-loading' ? 'loading' : 'ready'}
          asOf={MERIDIAN.brc.asOf}
          onRetryLoad={() => setMode('ready')}
          onSave={onSave}
          onDelete={onDelete}
        />
      </div>
    </>
  )
}
