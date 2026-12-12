// ============================================================================
// Document Review — AI-powered pre-shipment document compliance check
// ============================================================================

import { useEffect, useId, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { EmptyState } from '@/components/ds/EmptyState'
import { SelectField, TextField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { ScreenHeading } from '@/components/ds/embedded'
import { StateLoading } from '@/components/ds/Skeleton'
import { reviewSeverityTone } from '@/components/ds/status-tone'
import { PAGE_TITLES } from '@/components/page-titles'
import { ShipmentToolShell } from '@/components/tools/ShipmentToolShell'
import { ToolPage } from '@/components/tools/ToolPage'
import { reviewDocuments } from '@/lib/api'
import type { DocumentReviewResult, DocumentReviewIssue } from '@/lib/api'
import { plural } from '@/lib/plural'
import type { CompanyProfile } from '@/types'
import {
  DOC_TYPE_ICONS,
  DOC_TYPE_LABELS,
  DOCUMENT_VERDICT,
  detectDocType,
  documentCounts,
  formatBytes,
  type DocType,
} from './DocumentReview.helpers'
import { ReviewVerdict } from './ReviewVerdict'
import { useWriteLock } from '@/components/ds/read-only-context'

interface UploadedDoc {
  id: string
  name: string
  base64: string
  type: DocType
  size: number
}

export interface DocumentReviewProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: readonly string[]
}

export const DOC_REVIEW_SUBTITLE =
  'Upload your commercial invoice, packing list, and shipping bill draft — Claude reviews all three for mismatches and missing fields before customs.'
const REVIEW_FAILED = 'Review failed - please try again'
const FILE_FAILED = 'Could not read that file. Try another one.'
const MAX_FILES = 5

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

const listStyle: React.CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  border: `1px solid ${ds.colors.divider}`,
  borderRadius: ds.radius.base,
  background: ds.colors.surface,
}

export function DocumentReview({ selectedProduct, selectedCountries }: DocumentReviewProps) {
  const writeLocked = useWriteLock()
  const ids = useId()
  const [docs, setDocs] = useState<UploadedDoc[]>([])
  const [hsCode, setHsCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<DocumentReviewResult | null>(null)
  const [message, setMessage] = useState<BannerMessage | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dropRef = useRef<HTMLButtonElement>(null)
  const refocusDrop = useRef(false)

  useEffect(() => {
    if (refocusDrop.current) {
      refocusDrop.current = false
      dropRef.current?.focus()
    }
  }, [docs])

  const handleFileAdd = async (files: FileList | null) => {
    if (!files) return
    setMessage(null)
    try {
      const newDocs: UploadedDoc[] = []
      for (const file of Array.from(files)) {
        if (docs.length + newDocs.length >= MAX_FILES) break
        const base64 = await fileToBase64(file)
        newDocs.push({ id: crypto.randomUUID(), name: file.name, base64, type: detectDocType(file.name), size: file.size })
      }
      setDocs(prev => [...prev, ...newDocs])
      setResult(null)
    } catch (e: unknown) {
      console.error('Document file read failed', e)
      setMessage({ kind: 'error', text: FILE_FAILED })
    }
  }

  const handleTypeChange = (id: string, type: DocType) => {
    setDocs(prev => prev.map(d => (d.id === id ? { ...d, type } : d)))
  }

  const handleRemove = (id: string) => {
    refocusDrop.current = true
    setDocs(prev => prev.filter(d => d.id !== id))
    setResult(null)
    setMessage(null)
  }

  const handleReview = async () => {
    if (docs.length === 0) return
    setLoading(true)
    setMessage(null)
    setResult(null)
    try {
      const res = await reviewDocuments(
        docs.map(d => ({ name: d.name, base64: d.base64, type: d.type })),
        {
          hsCode: hsCode || undefined,
          destinationCountry: selectedCountries[0] || undefined,
          product: selectedProduct || undefined,
        }
      )
      setResult(res)
    } catch (e: unknown) {
      console.error('Document review failed', e)
      setMessage({ kind: 'error', text: REVIEW_FAILED })
    } finally {
      setLoading(false)
    }
  }

  const verdict = result ? DOCUMENT_VERDICT[result.verdict] : null

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES['doc-review']} subtitle={DOC_REVIEW_SUBTITLE} />

      {message && <Banner kind={message.kind} text={message.text} />}

      <section
        aria-labelledby={`${ids}-upload`}
        style={{
          marginBottom: ds.spacing.lg,
          padding: ds.spacing.lg,
          border: `1px solid ${ds.colors.divider}`,
          borderRadius: ds.radius.base,
          background: ds.colors.surface,
        }}
      >
        <ScreenHeading level={2} id={`${ids}-upload`} style={sectionTitle}>Upload documents</ScreenHeading>

        <input disabled={writeLocked}
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf"
          aria-label="Upload documents"
          style={{ display: 'none' }}
          onChange={e => handleFileAdd(e.target.files)}
        />
        <button disabled={writeLocked}
          ref={dropRef}
          type="button"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setIsDragOver(true) }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={e => { e.preventDefault(); setIsDragOver(false); handleFileAdd(e.dataTransfer.files) }}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'center',
            gap: ds.spacing.xs,
            width: '100%',
            minHeight: 96,
            padding: ds.spacing.lg,
            textAlign: 'left',
            border: `1px dashed ${isDragOver ? ds.colors.accent : ds.colors.dividerStrong}`,
            borderRadius: ds.radius.base,
            background: ds.colors.surfaceMuted,
            color: ds.colors.text,
            fontSize: ds.fontSize.body,
            cursor: 'pointer',
            marginBottom: ds.spacing.md,
          }}
        >
          <span style={{ fontWeight: ds.fontWeight.strong }}>Drop documents here or click to upload</span>
          <span style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
            Invoice, Packing List, Shipping Bill - PNG, JPG, PDF - Max 5 files
          </span>
        </button>

        {docs.length > 0 && (
          <ul style={{ ...listStyle, marginBottom: ds.spacing.md }}>
            {docs.map((doc, idx) => (
              <li
                key={doc.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'flex-end',
                  gap: ds.spacing.sm,
                  padding: ds.spacing.md,
                  minWidth: 0,
                  borderTop: idx === 0 ? 'none' : `1px solid ${ds.colors.divider}`,
                }}
              >
                <span data-testid="doc-type-icon" style={{ display: 'inline-flex', flexShrink: 0, color: ds.colors.textMuted, paddingBottom: 10 }}>
                  <DsIcon icon={DOC_TYPE_ICONS[doc.type]} size={16} />
                </span>
                <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                  <div style={{ fontSize: ds.fontSize.body, color: ds.colors.text, overflowWrap: 'anywhere' }}>{doc.name}</div>
                  <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>{formatBytes(doc.size)}</div>
                </div>
                <div style={{ flex: '0 1 220px', minWidth: 0 }}>
                  <SelectField
                    id={`${ids}-type-${doc.id}`}
                    label="Document type"
                    value={doc.type}
                    onChange={e => handleTypeChange(doc.id, e.target.value as DocType)}
                  >
                    {(Object.keys(DOC_TYPE_LABELS) as DocType[]).map(t => (
                      <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>
                    ))}
                  </SelectField>
                </div>
                <Button write
                  variant="ghost"
                  size="sm"
                  aria-label="Remove document"
                  leftIcon={<DsIcon icon={X} size={16} />}
                  onClick={() => handleRemove(doc.id)}
                >
                  {null}
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: ds.spacing.md }}>
          <div style={{ flex: '1 1 200px', maxWidth: 240, minWidth: 0 }}>
            <TextField
              id={`${ids}-hs`}
              label="HS code (optional)"
              placeholder="e.g. 7208.51"
              value={hsCode}
              onChange={e => setHsCode(e.target.value)}
            />
          </div>
          <Button write variant="primary" size="md" onClick={handleReview} loading={loading} disabled={docs.length === 0 || loading}>
            {loading ? 'Reviewing…' : docs.length > 0 ? `Review ${plural(docs.length, 'document')}` : 'Review documents'}
          </Button>
        </div>
      </section>

      {loading && <StateLoading rows={3} />}

      {result && verdict && (
        <>
          <ReviewVerdict
            verdictLabel={verdict.label}
            verdictTone={verdict.tone}
            counts={documentCounts(result)}
            score={result.score}
            summary={result.summary}
          />
          {result.issues.length > 0 && (
            <section style={{ marginBottom: ds.spacing.lg }}>
              <ScreenHeading level={2} style={sectionTitle}>Issues</ScreenHeading>
              <ul style={listStyle}>
                {result.issues.map((issue: DocumentReviewIssue, idx: number) => (
                  <li
                    key={idx}
                    style={{
                      padding: ds.spacing.md,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                      borderTop: idx === 0 ? 'none' : `1px solid ${ds.colors.divider}`,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, marginBottom: ds.spacing.xs }}>
                      <Badge variant={reviewSeverityTone(issue.severity)}>
                        {issue.severity.charAt(0).toUpperCase() + issue.severity.slice(1)}
                      </Badge>
                      <span style={{ fontSize: ds.fontSize.body, fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>{issue.field}</span>
                    </div>
                    <div style={{ fontSize: ds.fontSize.body, color: ds.colors.text, marginBottom: ds.spacing.xs }}>{issue.finding}</div>
                    <div style={{ display: 'flex', gap: ds.spacing.xs, alignItems: 'flex-start', fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
                      <span style={{ flexShrink: 0, fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong }}>Fix:</span>
                      <span style={{ minWidth: 0 }}>{issue.fix}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {docs.length === 0 && !result && !loading && (
        <EmptyState
          title="One rejected shipment costs ₹2–15 lakh"
          description="Upload your documents above. Claude checks for the exact mismatches that cause customs queries — HS code vs product description, missing declarations, cross-document inconsistencies."
        />
      )}
    </PageShell>
  )
}

export interface DocumentReviewForShipmentProps {
  companyId: string | null
  companyProfile: CompanyProfile
  onGoShipments?: () => void
}

/** Document review from the sidebar: the request carries the picked shipment's product and destination. */
export function DocumentReviewForShipment({ companyId, companyProfile, onGoShipments }: DocumentReviewForShipmentProps) {
  return (
    <ToolPage title={PAGE_TITLES['doc-review']} subtitle={DOC_REVIEW_SUBTITLE}>
      <ShipmentToolShell companyId={companyId} needs={[]} needsFacts onGoShipments={onGoShipments}>
        {(input, ctx) => (
          <DocumentReview
            key={ctx.shipment.id}
            companyProfile={companyProfile}
            selectedProduct={input.product}
            selectedCountries={[input.destination]}
          />
        )}
      </ShipmentToolShell>
    </ToolPage>
  )
}
