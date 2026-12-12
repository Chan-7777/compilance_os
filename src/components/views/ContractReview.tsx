// ============================================================================
// Export Contract Review — AI-powered Indian export contract analysis
// ============================================================================

import { useEffect, useId, useRef, useState } from 'react'
import { Check, Upload, X } from 'lucide-react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField, TextAreaField, TextField } from '@/components/ds/Field'
import { ScreenHeading } from '@/components/ds/embedded'
import { DsIcon } from '@/components/ds/icons'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { StateLoading } from '@/components/ds/Skeleton'
import { PAGE_TITLES } from '@/components/page-titles'
import { ShipmentToolShell } from '@/components/tools/ShipmentToolShell'
import { ToolPage } from '@/components/tools/ToolPage'
import { reviewExportContract } from '@/lib/api'
import type { ContractReviewResult as ContractReviewData, ContractType, PartyPosition } from '@/lib/api'
import { CONTRACT_TOPICS, CONTRACT_TYPE_OPTIONS, CONTRACT_VERDICT, contractCounts } from './ContractReview.helpers'
import { ContractReviewResult } from './ContractReviewResult'
import { ReviewVerdict } from './ReviewVerdict'
import { useWriteLock } from '@/components/ds/read-only-context'

export interface ContractReviewProps {
  selectedProduct?: string
  selectedCountries?: readonly string[]
}

export const CONTRACT_REVIEW_SUBTITLE =
  'AI review tailored to Indian export law — LC terms, RBI/FEMA obligations, INCOTERMS, DGFT, and market standard benchmarks.'
const REVIEW_FAILED = 'Review failed - please try again'
const FILE_FAILED = 'Could not read that file. Try another one.'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

const sectionTitle: React.CSSProperties = {
  margin: `0 0 ${ds.spacing.md}`,
  fontSize: ds.fontSize.heading,
  fontWeight: ds.fontWeight.strong,
  lineHeight: ds.lineHeight.tight,
  color: ds.colors.text,
}

export function ContractReview({ selectedCountries }: ContractReviewProps) {
  const writeLocked = useWriteLock()
  const ids = useId()
  const phone = useMobile(ds.layout.phoneMax)
  const [mode, setMode] = useState<'text' | 'upload'>('text')
  const [contractText, setContractText] = useState('')
  const [uploadedFile, setUploadedFile] = useState<{ name: string; base64: string } | null>(null)
  const [contractType, setContractType] = useState<ContractType>('sale_contract')
  const [partyPosition, setPartyPosition] = useState<PartyPosition>('exporter')
  const [counterpartyCountry, setCounterpartyCountry] = useState(selectedCountries?.[0] ?? '')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<ContractReviewData | null>(null)
  const [message, setMessage] = useState<BannerMessage | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dropRef = useRef<HTMLButtonElement>(null)
  const refocusDrop = useRef(false)

  useEffect(() => {
    if (!uploadedFile && refocusDrop.current) {
      refocusDrop.current = false
      dropRef.current?.focus()
    }
  }, [uploadedFile])

  const handleFileAdd = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const file = files[0]
    setMessage(null)
    try {
      const base64 = await fileToBase64(file)
      setUploadedFile({ name: file.name, base64 })
      setResult(null)
    } catch (e: unknown) {
      console.error('Contract file read failed', e)
      setMessage({ kind: 'error', text: FILE_FAILED })
    }
  }

  const canSubmit = mode === 'text' ? contractText.trim().length > 50 : !!uploadedFile

  const handleReview = async () => {
    if (!canSubmit) return
    setLoading(true)
    setMessage(null)
    setResult(null)
    try {
      const res = await reviewExportContract({
        contractText: mode === 'text' ? contractText : undefined,
        base64: mode === 'upload' ? uploadedFile?.base64 : undefined,
        fileName: mode === 'upload' ? uploadedFile?.name : undefined,
        contractType,
        partyPosition,
        counterpartyCountry: counterpartyCountry || undefined,
      })
      setResult(res)
    } catch (e: unknown) {
      console.error('Contract review failed', e)
      setMessage({ kind: 'error', text: REVIEW_FAILED })
    } finally {
      setLoading(false)
    }
  }

  const switchMode = (m: 'text' | 'upload') => {
    setMode(m)
    setMessage(null)
  }

  const verdict = result ? CONTRACT_VERDICT[result.verdict] : null

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES['contract-review']} subtitle={CONTRACT_REVIEW_SUBTITLE} />

      {message && <Banner kind={message.kind} text={message.text} />}

      <section
        aria-labelledby={`${ids}-details`}
        style={{
          marginBottom: ds.spacing.lg,
          padding: phone ? ds.spacing.md : ds.spacing.lg,
          border: `1px solid ${ds.colors.divider}`,
          borderRadius: ds.radius.base,
          background: ds.colors.surface,
        }}
      >
        <ScreenHeading level={2} id={`${ids}-details`} style={sectionTitle}>Contract details</ScreenHeading>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.md, marginBottom: ds.spacing.lg }}>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <SelectField
              id={`${ids}-type`}
              label="Contract type"
              value={contractType}
              onChange={e => setContractType(e.target.value as ContractType)}
            >
              {CONTRACT_TYPE_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </SelectField>
          </div>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <SelectField
              id={`${ids}-position`}
              label="Your position"
              value={partyPosition}
              onChange={e => setPartyPosition(e.target.value as PartyPosition)}
            >
              <option value="exporter">Exporter (Seller)</option>
              <option value="buyer">Buyer (Importer)</option>
            </SelectField>
          </div>
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <TextField
              id={`${ids}-country`}
              label="Counterparty country"
              placeholder="e.g. UAE, USA, Germany"
              value={counterpartyCountry}
              onChange={e => setCounterpartyCountry(e.target.value)}
            />
          </div>
        </div>

        <fieldset style={{ margin: `0 0 ${ds.spacing.md}`, padding: 0, border: 'none', minWidth: 0 }}>
          <legend style={{ padding: 0, marginBottom: ds.spacing.xs, fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>
            Contract input
          </legend>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm }}>
            {(['text', 'upload'] as const).map(m => {
              const selected = mode === m
              return (
                <button
                  key={m}
                  type="button"
                  className="ds-tap"
                  aria-pressed={selected}
                  onClick={() => switchMode(m)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: ds.spacing.sm,
                    padding: selected ? '11px' : '12px',
                    borderRadius: ds.radius.base,
                    background: ds.colors.surface,
                    color: ds.colors.text,
                    fontSize: ds.fontSize.body,
                    cursor: 'pointer',
                    border: selected ? `2px solid ${ds.colors.selected}` : `1px solid ${ds.colors.divider}`,
                  }}
                >
                  {selected && <DsIcon icon={Check} size={16} />}
                  {m === 'text' ? 'Paste text' : 'Upload file'}
                </button>
              )
            })}
          </div>
        </fieldset>

        {mode === 'text' ? (
          <TextAreaField
            id={`${ids}-text`}
            label="Contract text"
            rows={10}
            value={contractText}
            onChange={e => { setContractText(e.target.value); setResult(null); setMessage(null) }}
            placeholder="Paste the contract text here — key clauses, payment terms, LC conditions, INCOTERMS, dispute resolution, etc."
          />
        ) : (
          <div>
            <input disabled={writeLocked}
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              aria-label="Upload contract file"
              style={{ display: 'none' }}
              onChange={e => handleFileAdd(e.target.files)}
            />
            {uploadedFile ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: ds.spacing.sm,
                  padding: ds.spacing.md,
                  background: ds.colors.surfaceMuted,
                  border: `1px solid ${ds.colors.divider}`,
                  borderRadius: ds.radius.base,
                  minWidth: 0,
                }}
              >
                <span style={{ flex: 1, minWidth: 0, fontSize: ds.fontSize.body, color: ds.colors.text, overflowWrap: 'anywhere' }}>
                  {uploadedFile.name}
                </span>
                <Button write
                  variant="ghost"
                  size="sm"
                  aria-label="Remove file"
                  leftIcon={<DsIcon icon={X} size={16} />}
                  onClick={() => { refocusDrop.current = true; setUploadedFile(null); setResult(null); setMessage(null) }}
                >
                  {null}
                </Button>
              </div>
            ) : (
              <button disabled={writeLocked}
                ref={dropRef}
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={e => { e.preventDefault(); setIsDragOver(true) }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={e => { e.preventDefault(); setIsDragOver(false); handleFileAdd(e.dataTransfer.files) }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: ds.spacing.sm,
                  width: '100%',
                  padding: ds.spacing.lg,
                  border: `1px dashed ${isDragOver ? ds.colors.accent : ds.colors.dividerStrong}`,
                  borderRadius: ds.radius.base,
                  background: ds.colors.surfaceMuted,
                  color: ds.colors.textMuted,
                  fontSize: ds.fontSize.body,
                  cursor: 'pointer',
                }}
              >
                <DsIcon icon={Upload} size={16} />
                Drop contract image or PDF here, or click to upload
              </button>
            )}
          </div>
        )}

        <div style={{ marginTop: ds.spacing.md }}>
          <Button write variant="primary" size="md" onClick={handleReview} loading={loading} disabled={!canSubmit || loading}>
            {loading ? 'Reviewing…' : 'Review contract'}
          </Button>
        </div>
      </section>

      {loading && <StateLoading rows={3} />}

      {result && verdict && (
        <>
          <ReviewVerdict
            verdictLabel={verdict.label}
            verdictTone={verdict.tone}
            counts={contractCounts(result)}
            score={result.risk_score}
            detected={result.contract_type_detected}
            summary={result.summary}
          />
          <ContractReviewResult result={result} />
        </>
      )}

      {!result && !loading && (
        <>
          <EmptyState
            title="Protect your export proceeds before you sign"
            description="Paste contract text or upload an image. Claude checks against FEMA repatriation rules, LC soft clauses, INCOTERMS misuse, and 41 Indian-export-specific risk categories."
          />
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: ds.spacing.sm }}>
            {CONTRACT_TOPICS.map(t => (
              <li
                key={t}
                style={{
                  padding: `${ds.spacing.xs} ${ds.spacing.sm}`,
                  border: `1px solid ${ds.colors.divider}`,
                  borderRadius: ds.radius.base,
                  fontSize: ds.fontSize.caption,
                  color: ds.colors.textMuted,
                }}
              >
                {t}
              </li>
            ))}
          </ul>
        </>
      )}
    </PageShell>
  )
}

export interface ContractReviewForShipmentProps {
  companyId: string | null
  onGoShipments?: () => void
}

/**
 * Contract review from the sidebar: the counterparty country comes from the chosen invoice's buyer country.
 * Several buyer countries make the person choose; with none the field is left empty to type, with no default.
 */
export function ContractReviewForShipment({ companyId, onGoShipments }: ContractReviewForShipmentProps) {
  return (
    <ToolPage title={PAGE_TITLES['contract-review']} subtitle={CONTRACT_REVIEW_SUBTITLE}>
      <ShipmentToolShell companyId={companyId} needs={['buyerCountry']} optional={['buyerCountry']} onGoShipments={onGoShipments}>
        {(input, ctx) => {
          const country = input.buyerCountry?.state === 'ready' ? input.buyerCountry.value : null
          return (
            <ContractReview
              key={`${ctx.shipment.id}:${country ?? ''}`}
              selectedProduct={input.product}
              selectedCountries={country ? [country] : []}
            />
          )
        }}
      </ShipmentToolShell>
    </ToolPage>
  )
}
