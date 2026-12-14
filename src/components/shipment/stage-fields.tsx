// The row, and the in-page editors, of the Customs and Shipped stages (Phase 9).
// Zero-token: ds tokens and ds controls only.

import { useState, type FormEvent, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DateInput } from '@/components/ds/DateInput'
import { ConfirmDialog } from '@/components/ds/Dialog'
import { TextField } from '@/components/ds/Field'
import { ReadOnlyScope } from '@/components/ds/plan'
import { useDateGuard } from '@/components/ds/useDateGuard'
import { useRun } from '@/hooks/useRun'
import { localToday } from '@/lib/date'
import { validateStageDate, type StageWriter } from '@/lib/stage-write'

/** What a stage needs to let its facts be typed. Absent writer: rows only. */
export interface StageEntry {
  writer?: StageWriter
  onSaved?: () => void
  /** The accountant's view is read-only, but the client's data-entry grant covers these fields. */
  unlock?: boolean
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: ds.spacing.md,
        minHeight: ds.layout.tap, padding: `${ds.spacing.sm} 0`, borderTop: `1px solid ${ds.colors.divider}`,
      }}
    >
      <span style={{ flex: '0 0 120px', color: ds.colors.textMuted }}>{label}</span>
      <div style={{ flex: '1 1 240px', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>
        {children}
      </div>
    </div>
  )
}

export function Muted({ children }: { children: ReactNode }) {
  return <span style={{ color: ds.colors.textMuted }}>{children}</span>
}

export function Caption({ children }: { children: ReactNode }) {
  return <span style={{ flexBasis: '100%', fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{children}</span>
}

export function EntryScope({ unlock, children }: { unlock?: boolean; children: ReactNode }) {
  return unlock ? <ReadOnlyScope>{children}</ReadOnlyScope> : <>{children}</>
}

const FORM = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: ds.spacing.sm } as const

/** One stage date (and, for EGM, its optional number): save, or clear after a confirmation. */
export function StageDateForm({ what, stored, storedNumber, withNumber, onSave, onClear }: {
  what: 'LEO' | 'EGM'
  stored?: string
  storedNumber?: string
  withNumber?: boolean
  onSave: (date: string, number: string | null) => Promise<void>
  onClear: () => Promise<void>
}) {
  const key = what.toLowerCase()
  const [date, setDate] = useState(stored ?? '')
  const [number, setNumber] = useState(storedNumber ?? '')
  const [invalid, setInvalid] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const { busy, message, run } = useRun(`${what} date`)
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: ['date'], idOf: () => `${key}-date` })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    guard(() => {
      const error = validateStageDate(date, localToday(), what)
      setInvalid(error)
      if (!error) void run(() => onSave(date, number.trim() || null), `${what} saved.`)
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      <form onSubmit={submit} noValidate style={FORM}>
        <DateInput
          id={`${key}-date`}
          label={`${what} date`}
          value={date}
          error={dateError('date') ?? invalid ?? undefined}
          onValidityChange={dateValidity('date')}
          onChange={(iso) => { setDate(iso); setInvalid(null) }}
        />
        {withNumber && (
          <TextField id={`${key}-no`} label={`${what} number (optional)`} maxLength={40} value={number} onChange={(e) => setNumber(e.target.value)} />
        )}
        <Button type="submit" variant="secondary" write loading={busy}>{`Save ${what}`}</Button>
        {stored && (
          <Button variant="ghost" write disabled={busy} onClick={() => setAsking(true)}>{`Clear ${what} date`}</Button>
        )}
      </form>
      {message && <Banner kind={message.kind} text={message.text} />}
      <ConfirmDialog
        open={asking}
        title={`Clear the ${what} date?`}
        body="The stage goes back to not done."
        confirmLabel={`Clear ${what} date`}
        keepLabel="Keep date"
        onKeep={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false)
          void run(async () => { await onClear(); setDate(''); setNumber('') }, `${what} date cleared.`)
        }}
      />
    </div>
  )
}

/** A shipment with no shipping bill gets one typed, once. The number is locked afterwards. */
export function AddShippingBill({ onSave }: { onSave: (number: string, date: string) => Promise<void> }) {
  const [number, setNumber] = useState('')
  const [date, setDate] = useState('')
  const [invalid, setInvalid] = useState<{ number?: string; date?: string }>({})
  const [asking, setAsking] = useState(false)
  const { busy, message, run } = useRun('Add shipping bill')
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: ['date'], idOf: () => 'sb-date' })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    guard(() => {
      const errors = {
        number: number.trim() ? undefined : 'Enter the shipping bill number.',
        date: validateStageDate(date, localToday(), 'SB') ?? undefined,
      }
      setInvalid(errors)
      if (!errors.number && !errors.date) setAsking(true)
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      <form onSubmit={submit} noValidate style={FORM}>
        <TextField id="sb-number" label="Shipping bill number" error={invalid.number} value={number} onChange={(e) => setNumber(e.target.value)} />
        <DateInput
          id="sb-date"
          label="SB date"
          value={date}
          error={dateError('date') ?? invalid.date}
          onValidityChange={dateValidity('date')}
          onChange={setDate}
        />
        <Button type="submit" variant="secondary" write loading={busy}>Add shipping bill</Button>
      </form>
      {message && <Banner kind={message.kind} text={message.text} />}
      <ConfirmDialog
        open={asking}
        title="Save this shipping bill?"
        body={`${number.trim()} cannot be changed afterwards. IGST and BRC rows will be created from it.`}
        confirmLabel="Save shipping bill"
        keepLabel="Go back"
        confirmVariant="primary"
        onKeep={() => setAsking(false)}
        onConfirm={() => { setAsking(false); void run(() => onSave(number, date)) }}
      />
    </div>
  )
}

/** The rupee value printed on the shipping bill, for a foreign-currency shipment (D-09). */
export function SbValueForm({ stored, onSave }: { stored?: number; onSave: (value: number) => Promise<void> }) {
  const [text, setText] = useState(stored ? String(stored) : '')
  const [invalid, setInvalid] = useState<string | undefined>()
  const { busy, message, run } = useRun('Value on shipping bill')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const clean = text.replace(/,/g, '').trim()
    const value = /^\d{1,12}(\.\d{1,2})?$/.test(clean) ? Number(clean) : 0
    setInvalid(value > 0 ? undefined : 'Enter the rupee value, more than 0.')
    if (value > 0) void run(() => onSave(value), 'Value saved.')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      <form onSubmit={submit} noValidate style={FORM}>
        <TextField id="sb-value-inr" label="Value on shipping bill (Rs)" inputMode="decimal" error={invalid} value={text} onChange={(e) => { setText(e.target.value); setInvalid(undefined) }} />
        <Button type="submit" variant="secondary" write loading={busy}>Save value</Button>
      </form>
      {message && <Banner kind={message.kind} text={message.text} />}
    </div>
  )
}
