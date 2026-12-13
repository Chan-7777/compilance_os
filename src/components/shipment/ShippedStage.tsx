// Shipped stage body (Phase 9, STAGE-02): the EGM date, which ticks the stage,
// and its optional number. Zero-token.

import { ds } from '@theme/ds'
import { DateText, Num } from '@/components/ds/Num'
import { Caption, EntryScope, Muted, Row, StageDateForm, type StageEntry } from './stage-fields'
import type { Shipment } from '@/types'

export function ShippedStage({ shipment, writer, onSaved, unlock }: StageEntry & { shipment: Shipment }) {
  const save = async (egm_date: string | null, egm_no: string | null) => {
    await writer!.save([shipment.id], { egm_date, egm_no })
    onSaved?.()
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <div style={{ borderBottom: `1px solid ${ds.colors.divider}` }}>
        <Row label="EGM date">
          {shipment.egmDate ? <DateText value={shipment.egmDate} /> : <Muted>Not recorded</Muted>}
          {/* Customs Act s.41: the carrier's filing, never the exporter's, and not proof of arrival. */}
          <Caption>Export general manifest, filed by the carrier before departure (Customs Act, s.41)</Caption>
        </Row>
        <Row label="EGM number">
          {shipment.egmNo ? <Num>{shipment.egmNo}</Num> : <Muted>Not recorded</Muted>}
        </Row>
      </div>
      {writer && (
        <EntryScope unlock={unlock}>
          <StageDateForm
            what="EGM" withNumber stored={shipment.egmDate} storedNumber={shipment.egmNo}
            onSave={save} onClear={() => save(null, null)}
          />
        </EntryScope>
      )}
    </div>
  )
}
