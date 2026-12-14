// Closure stage body (Phase 9, STAGE-03): whether the EDPMS entry is marked off.
// Recorded only after realisation (D-05) and with a shipping bill (D-08), reopened
// after a confirmation (D-07). Printing a declaration writes nothing. Zero-token.

import { useState, type FormEvent } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DateInput } from '@/components/ds/DateInput'
import { ConfirmDialog } from '@/components/ds/Dialog'
import { TextField } from '@/components/ds/Field'
import { Num } from '@/components/ds/Num'
import { useDateGuard } from '@/components/ds/useDateGuard'
import { useRun } from '@/hooks/useRun'
import { formatDate, localToday } from '@/lib/date'
import { closureBlock, declarationEligibility, isRealised, sbRupeeValue, type DeclarationEligibility } from '@/lib/edpms-closure'
import { openDeclaration } from '@/lib/edpms-declaration'
import { PENDING } from '@/lib/glyphs'
import { validateStageDate, type StageFields } from '@/lib/stage-write'
import { RECORD_LOAD_ERROR, type RecordKind } from './records'
import { EntryScope, Muted, type StageEntry } from './stage-fields'
import type { ShipmentRecords } from './useShipmentRecords'
import type { CompanyProfile, Shipment } from '@/types'

type How = NonNullable<Shipment['edpmsClosedHow']>

const HOW_LABEL: Record<How, string> = { bank_marked_off: 'Marked off by bank', exporter_declaration: 'Closed on my declaration' }

const BLOCK_TEXT = {
  no_shipping_bill: 'Add the shipping bill first.',
  not_realised: 'Mark the buyer payment realised on its BRC record first.',
}

const DECLARATION_TEXT: Partial<Record<DeclarationEligibility, string>> = {
  over_limit: 'Over Rs 10 lakh: your bank marks it off after realisation.',
  no_rupee_value: 'Type the rupee value on the shipping bill in Customs first.',
}

const COLUMN = { display: 'flex', flexDirection: 'column', gap: ds.spacing.sm } as const
const caption = { fontSize: ds.fontSize.caption, color: ds.colors.textMuted }

function ClosureForm({ canDeclare, declareReason, busy, onSave }: {
  canDeclare: boolean
  declareReason?: string
  busy: boolean
  onSave: (date: string, how: How, reference: string) => void
}) {
  const [date, setDate] = useState('')
  const [how, setHow] = useState<How>('bank_marked_off')
  const [reference, setReference] = useState('')
  const [invalid, setInvalid] = useState<string | null>(null)
  const { dateValidity, dateError, guard } = useDateGuard({ dateKeys: ['date'], idOf: () => 'closure-date' })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    guard(() => {
      const error = validateStageDate(date, localToday(), 'closure')
      setInvalid(error)
      if (!error) onSave(date, how, reference.trim())
    })
  }

  return (
    <form onSubmit={submit} noValidate style={{ ...COLUMN, alignItems: 'flex-start' }}>
      <DateInput
        id="closure-date"
        label="Closure date"
        value={date}
        error={dateError('date') ?? invalid ?? undefined}
        onValidityChange={dateValidity('date')}
        onChange={(iso) => { setDate(iso); setInvalid(null) }}
      />
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <legend style={{ marginBottom: ds.spacing.xs }}>How it was closed</legend>
        {(Object.keys(HOW_LABEL) as How[]).map((key) => (
          <Button
            key={key}
            variant={how === key ? 'primary' : 'secondary'}
            aria-pressed={how === key}
            disabled={key === 'exporter_declaration' && !canDeclare}
            onClick={() => setHow(key)}
          >
            {HOW_LABEL[key]}
          </Button>
        ))}
      </fieldset>
      {declareReason && <span style={caption}>{declareReason}</span>}
      <TextField id="closure-ref" label="Bank reference or note (optional)" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} />
      <span style={caption}>Mark it closed only after your bank has closed the entry in EDPMS.</span>
      <Button type="submit" variant="secondary" write loading={busy}>Save closure</Button>
    </form>
  )
}

export interface ClosureStageProps extends StageEntry {
  shipment: Shipment
  companyProfile: CompanyProfile
  records: Pick<ShipmentRecords, 'row' | 'brc'>
  onRetry: (kind: RecordKind) => void
}

export function ClosureStage({ shipment, companyProfile, records, onRetry, writer, onSaved, unlock }: ClosureStageProps) {
  const [entering, setEntering] = useState(false)
  const [asking, setAsking] = useState(false)
  const { busy, message, run } = useRun('EDPMS closure')
  const { brc, row } = records
  const realised = brc.state === 'ready' && isRealised(brc.data)
  const block = closureBlock(shipment, realised)
  const eligibility = declarationEligibility(shipment, realised)
  // With no shipping bill the realisation records do not matter yet.
  const waiting = brc.state !== 'ready' && block !== 'no_shipping_bill'

  const save = (fields: StageFields, done: string) => run(async () => {
    await writer!.save([shipment.id], fields)
    setEntering(false)
    onSaved?.()
  }, done)

  const print = () => openDeclaration([{
    number: shipment.shippingBillNo!.trim(),
    // The shipment date is the SB date only when it came from the shipping bill.
    sbDate: row.state === 'ready' && row.data?.date_source === 'shipping_bill' ? shipment.date : undefined,
    valueInr: sbRupeeValue(shipment)!,
  }], companyProfile)

  const how = shipment.edpmsClosedHow === 'exporter_declaration' ? 'on my declaration' : 'marked off by bank'

  return (
    <div style={COLUMN}>
      {shipment.edpmsClosedOn ? (
        <p style={{ margin: 0, color: ds.colors.text }}>
          {`Closed on ${formatDate(shipment.edpmsClosedOn)}, ${how}`}
          {shipment.edpmsClosureRef && <>{'. Reference: '}<Num>{shipment.edpmsClosureRef}</Num></>}
        </p>
      ) : (
        <p style={{ margin: 0, color: ds.colors.text }}>Not closed in EDPMS yet.</p>
      )}

      {!shipment.edpmsClosedOn && waiting && (brc.state === 'loading' ? <Muted>{PENDING}</Muted> : (
        <div>
          <Muted>{RECORD_LOAD_ERROR.brc}</Muted>{' '}
          <Button variant="ghost" size="sm" onClick={() => onRetry('brc')}>Retry loading</Button>
        </div>
      ))}
      {!waiting && (block === 'no_shipping_bill' || block === 'not_realised') && <Muted>{BLOCK_TEXT[block]}</Muted>}

      {eligibility === 'eligible' && (
        <div><Button variant="secondary" onClick={print}>Print declaration</Button></div>
      )}

      {writer && (
        <EntryScope unlock={unlock}>
          {shipment.edpmsClosedOn ? (
            <div><Button variant="ghost" write disabled={busy} onClick={() => setAsking(true)}>Reopen entry</Button></div>
          ) : entering && !block ? (
            <ClosureForm
              canDeclare={eligibility === 'eligible'}
              declareReason={DECLARATION_TEXT[eligibility]}
              busy={busy}
              onSave={(date, chosen, reference) => void save(
                { edpms_closed_on: date, edpms_closed_how: chosen, edpms_closure_ref: reference || null },
                'Closure saved.',
              )}
            />
          ) : (
            <div><Button variant="secondary" write disabled={waiting || !!block} onClick={() => setEntering(true)}>Record closure</Button></div>
          )}
          <ConfirmDialog
            open={asking}
            title="Reopen this entry?"
            body="The closure date, how it was closed and the reference are cleared."
            confirmLabel="Reopen entry"
            keepLabel="Keep closed"
            onKeep={() => setAsking(false)}
            onConfirm={() => {
              setAsking(false)
              void save({ edpms_closed_on: null, edpms_closed_how: null, edpms_closure_ref: null }, 'Entry reopened.')
            }}
          />
        </EntryScope>
      )}
      {message && <Banner kind={message.kind} text={message.text} />}
    </div>
  )
}
