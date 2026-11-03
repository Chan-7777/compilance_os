import './ds.css'
import { ds, dsCssVars } from '@theme/ds'
import { MERIDIAN } from './demo-data'
import { PreviewHead } from './Preview'
import { BRCFIRCView } from './BRCFIRCView'
import type { BRCRecord, BRCShipment } from './brc-view-model'

// ?demo=brc (Release B-1, D-14): the BRC / FIRC pilot screen alone, from
// Meridian dummy data, with no database access. Anyone can open this URL, so it
// holds fictional rows only and imports no database client or API module (D-13).

const RECORDS = MERIDIAN.brc.records as unknown as BRCRecord[]
const SHIPMENTS = MERIDIAN.brc.shipments as unknown as BRCShipment[]

export function BRCDemoPage() {
  return (
    <>
      <PreviewHead />
      <div className="ds-root" style={{ ...dsCssVars, background: ds.colors.page, minHeight: '100vh' }}>
        <BRCFIRCView
          status="ready"
          records={RECORDS}
          shipments={SHIPMENTS}
          shipmentsStatus="ready"
          asOf={MERIDIAN.brc.asOf}
          onRetryLoad={() => {}}
          onSave={async () => true}
          onDelete={async () => true}
        />
      </div>
    </>
  )
}
