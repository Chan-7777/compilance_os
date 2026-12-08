// ============================================================================
// Documents stage body (Phase 4, plan 04-08, SHIP-02, D-05)
//
// What this shipment's documents are and the tools that make them: the linked
// invoice(s) with Print packing list for each one that is not cancelled, the
// destination's packaging line, the Certificate of origin tool (the requirement
// from the compliance gate and the CoO application worksheet) and the Deal pack
// tool. The handlers live in Shipments.tsx and reach this file through
// ShipmentTools; nothing here computes or changes a figure.
// Zero-token: ds tokens, DsIcon, Badge, Num and Money only.
// ============================================================================

import type { ReactNode } from 'react'
import { Download, FileText, Link2, Printer } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { DsIcon } from '@/components/ds/icons'
import { Num } from '@/components/ds/Num'
import { invoiceStatusTone } from '@/components/ds/status-tone'
import { EmbeddedScope } from '@/components/ds/embedded'
import { DocumentReview } from '@/components/views/DocumentReview'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PENDING } from '@/lib/glyphs'
import { invoiceTotals, printPackingList } from '@/lib/invoice-documents'
import { Figure } from './Figure'
import { ready } from './loadable'
import { RECORD_LOAD_ERROR, type RecordKind } from './records'
import { ToolPanel } from './ToolPanel'
import type { ShipmentTools } from './tools'
import type { ShipmentRecords } from './useShipmentRecords'
import type { CompanyProfile, CountryCode, GateCheckResult, Shipment } from '@/types'

export interface DocumentsStageProps {
  shipment: Shipment
  companyProfile: CompanyProfile
  records: Pick<ShipmentRecords, 'invoices'>
  /** Absent where the page is shown without its tools: then only the invoices and the packaging line show. */
  tools?: ShipmentTools
  toolOpen: (id: string) => boolean
  onToggleTool: (id: string, open: boolean) => void
  onRetry: (kind: RecordKind) => void
  /** Scrolls to the Invoice row of Records for this shipment, where the Link action lives. */
  onJumpToRecord: (kind: 'invoices') => void
}

const COO_NOT_RUN = 'Run the compliance check to see whether a certificate of origin is needed.'

function Sub({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, overflowWrap: 'anywhere' }}>{children}</div>
}

function Line({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>{children}</div>
}

/** The requirement line from the gate's result, or what to do to get one. */
function cooLine(coo: GateCheckResult['coo_requirement'] | undefined): string {
  if (!coo) return COO_NOT_RUN
  return coo.required ? `Required — ${coo.issuing_authority} (${coo.document_type})` : 'Not required'
}

function Invoices({ records, onRetry, onJumpToRecord }: Pick<DocumentsStageProps, 'records' | 'onRetry' | 'onJumpToRecord'>) {
  const { invoices } = records
  if (invoices.state === 'loading') return <Num>{PENDING}</Num>
  if (invoices.state === 'failed') {
    return (
      <Line>
        <span style={{ color: ds.colors.text }}>{RECORD_LOAD_ERROR.invoices}</span>
        <Button variant="ghost" size="sm" onClick={() => onRetry('invoices')}>Retry loading</Button>
      </Line>
    )
  }
  if (invoices.data.length === 0) {
    return (
      <Line>
        <span style={{ color: ds.colors.text }}>No invoice linked.</span>
        <Button
          variant="ghost" size="sm" write leftIcon={<DsIcon icon={Link2} size={16} />}
          onClick={() => onJumpToRecord('invoices')}
        >
          Link invoice
        </Button>
      </Line>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
      {invoices.data.map((doc) => {
        const inv = doc.invoice
        // An invoice with no lines has no total to show: no data, never a zero.
        const total = doc.lines.length > 0 ? invoiceTotals(doc).amount : null
        return (
          <div key={inv.id} data-invoice={inv.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm }}>
            <strong style={{ fontWeight: ds.fontWeight.strong, overflowWrap: 'anywhere' }}>{inv.invoiceNumber ?? 'Draft invoice'}</strong>
            <span style={{ color: ds.colors.textMuted }}>{inv.kind === 'proforma' ? 'Proforma' : 'Commercial'}</span>
            <Badge variant={invoiceStatusTone(inv.status)}>
              {inv.status === 'draft' ? 'Draft' : inv.status === 'issued' ? 'Issued' : 'Cancelled'}
            </Badge>
            <Figure value={ready(total)} currency={inv.currency} />
            {inv.status !== 'cancelled' && (
              <Button
                variant="secondary" size="sm" leftIcon={<DsIcon icon={Printer} />}
                onClick={() => printPackingList(doc)}
              >
                Print packing list
              </Button>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function DocumentsStage({ shipment, companyProfile, records, tools, toolOpen, onToggleTool, onRetry, onJumpToRecord }: DocumentsStageProps) {
  const country = REGULATORY_DB[shipment.country as CountryCode]
  const coo = tools?.gate.result?.coo_requirement
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.md }}>
      <Invoices records={records} onRetry={onRetry} onJumpToRecord={onJumpToRecord} />
      {country?.packaging && country.packaging.length > 0 && (
        <Sub>
          <strong style={{ fontWeight: ds.fontWeight.strong }}>Packaging:</strong> {country.packaging.join(' · ')}
        </Sub>
      )}
      {tools && (
        <>
          {/* 04-10: the document review screen opens here, filled from the shipment, with no page frame of its own. */}
          <ToolPanel
            id="document-review"
            feature="doc-review"
            name="document review"
            title="Document review"
            result="Not reviewed yet"
            open={toolOpen('document-review')}
            onToggle={() => onToggleTool('document-review', !toolOpen('document-review'))}
          >
            <EmbeddedScope>
              <DocumentReview
                companyProfile={companyProfile}
                selectedProduct={shipment.product}
                selectedCountries={[shipment.country]}
              />
            </EmbeddedScope>
          </ToolPanel>
          <ToolPanel
            id="coo"
            name="certificate of origin"
            title="Certificate of origin"
            result={cooLine(coo)}
            open={toolOpen('coo')}
            onToggle={() => onToggleTool('coo', !toolOpen('coo'))}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
              <span style={{ color: ds.colors.text }}>{cooLine(coo)}</span>
              {coo?.required && (
                <div>
                  <Button variant="secondary" leftIcon={<DsIcon icon={Download} />} onClick={tools.coo.download}>
                    CoO application worksheet
                  </Button>
                </div>
              )}
            </div>
          </ToolPanel>
          <ToolPanel
            id="deal-pack"
            name="deal pack"
            title="Deal pack"
            result="Bank-ready PDF for lenders"
            open={toolOpen('deal-pack')}
            onToggle={() => onToggleTool('deal-pack', !toolOpen('deal-pack'))}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.sm }}>
              <span style={{ color: ds.colors.textMuted }}>
                One-click PDF with the compliance score, checklist, FTA eligibility and CBAM status for lenders.
              </span>
              <div>
                <Button variant="secondary" leftIcon={<DsIcon icon={FileText} />} onClick={tools.dealPack.generate}>
                  Download deal pack
                </Button>
              </div>
            </div>
          </ToolPanel>
        </>
      )}
    </div>
  )
}
