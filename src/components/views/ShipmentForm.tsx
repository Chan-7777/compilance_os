// ============================================================================
// Add shipment form (Release B-3.3, plan 02.4-05, D-24)
//
// The fields, the saved-draft row, the OCR drop zone and the HS code suggestions of the
// Add shipment form, inside the generic ds FormPanel (inline panel above the list, the
// phone sheet at 640px and under). The caller owns the values, the draft, the OCR and
// classifier calls and what Save does; this file only lays them out. ds tokens only.
// ============================================================================

import type { DragEvent } from 'react'
import { CircleCheck, Search } from 'lucide-react'
import { ds } from '@theme/ds'
import { plural } from '@/lib/plural'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { REGULATORY_DB } from '@/data/regulatory-db'
import type { CountryCode } from '@/types'
import { Badge } from '@/components/ds/Badge'
import { Banner } from '@/components/ds/Banner'
import type { BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { DateInput } from '@/components/ds/DateInput'
import { SelectField, TextField } from '@/components/ds/Field'
import { FormPanel } from '@/components/ds/FormPanel'
import { DsIcon } from '@/components/ds/icons'
import { useWriteLock } from '@/components/ds/read-only-context'
import { BuyerOffer } from './BuyerOffer'
import type { Buyer } from '@/lib/masters'

export interface ShipmentFormValues {
  name: string
  product: string
  description: string
  country: string
  date: string
  hsCode: string
  shipmentValue: string
  buyerName: string
  /** Set when the buyer is a Masters record; typing over the name clears it. */
  buyerId?: string
}

export interface HsSuggestion {
  hsCode: string
  name: string
  confidence: string
  reason: string
}

export interface ShipmentFormProps {
  values: ShipmentFormValues
  /** Writes the draft as well (the caller's updateFormData). */
  onChange: (update: (d: ShipmentFormValues) => ShipmentFormValues) => void
  selectedCountries: CountryCode[]
  companyId?: string | null
  buyers?: readonly Buyer[]
  onBuyerAdded?: (buyer: Buyer) => void
  valid: boolean
  hasDraft: boolean
  onDiscardDraft: () => void
  isProcessingOCR: boolean
  /** Absent: no drop zone. */
  onDropOCR?: (e: DragEvent<HTMLDivElement>) => void
  isClassifying: boolean
  /** Absent: no description field and no suggestions. */
  onSuggestHSCode?: () => void
  suggestions: HsSuggestion[]
  onPickSuggestion: (s: HsSuggestion) => void
  /** The page message, shown as the first row while the form is the phone sheet. */
  sheetMessage: BannerMessage | null
  sheetMessageRetry: (() => void) | null
  onSave: () => void
  onDiscard: () => void
}

const FULL_ROW = { gridColumn: '1 / -1' } as const

export function ShipmentForm(props: ShipmentFormProps) {
  const writeLocked = useWriteLock()
  const {
    values, onChange, selectedCountries, valid, hasDraft, onDiscardDraft, isProcessingOCR, onDropOCR,
    isClassifying, onSuggestHSCode, suggestions, onPickSuggestion, sheetMessage, sheetMessageRetry, onSave, onDiscard,
    companyId, buyers = [], onBuyerAdded,
  } = props
  const linked = buyers.find(b => b.id === values.buyerId) ?? null
  const pickBuyer = (b: Buyer) => onChange(d => ({ ...d, buyerId: b.id, buyerName: b.name }))
  const set = <K extends keyof ShipmentFormValues>(key: K, value: ShipmentFormValues[K]) =>
    onChange(d => ({ ...d, [key]: value }))

  return (
    <FormPanel
      title="Add shipment"
      dateKeys={['date']}
      saveLabel="Save shipment"
      saveState="idle"
      saveDisabled={!valid}
      onSave={onSave}
      onDiscard={onDiscard}
    >
      {({ id, phone, dateValidity, dateError }) => (
        <>
          {phone && sheetMessage && (
            <div style={FULL_ROW}>
              <Banner {...sheetMessage} onRetry={sheetMessageRetry ?? undefined} />
            </div>
          )}

          {hasDraft && (
            <div style={{ ...FULL_ROW, display: 'flex', alignItems: 'center', gap: ds.spacing.sm, fontSize: ds.fontSize.body }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: ds.spacing.xs, color: ds.colors.status.done.text }}>
                <DsIcon icon={CircleCheck} size={16} />
                Draft saved
              </span>
              <Button variant="ghost" size="sm" aria-label="Discard saved draft" onClick={onDiscardDraft}>
                Discard draft
              </Button>
            </div>
          )}

          {onDropOCR && (
            <div
              style={{
                ...FULL_ROW,
                border: `1px dashed ${isProcessingOCR ? ds.colors.accent : ds.colors.dividerStrong}`,
                borderRadius: ds.radius.base,
                backgroundColor: ds.colors.surfaceMuted,
                padding: ds.spacing.lg,
                textAlign: 'left',
                fontSize: ds.fontSize.body,
              }}
              aria-busy={isProcessingOCR}
              onDrop={onDropOCR}
              onDragOver={e => { e.preventDefault(); e.stopPropagation() }}
            >
              {isProcessingOCR ? (
                <strong style={{ color: ds.colors.accent }}>Processing invoice (OCR)…</strong>
              ) : (
                <>
                  <strong>Drop a commercial invoice or bill of lading here</strong>
                  <div style={{ color: ds.colors.textMuted, marginTop: ds.spacing.xs }}>
                    Autofill shipment details with Document AI
                  </div>
                </>
              )}
            </div>
          )}

          <TextField
            id={id('name')}
            label="Shipment name"
            required
            placeholder="e.g., Steel Export Batch 1"
            value={values.name}
            onChange={e => set('name', e.target.value)}
          />
          <SelectField
            id={id('product')}
            label="Product"
            required
            value={values.product}
            onChange={e => set('product', e.target.value)}
          >
            <option value="">Select product</option>
            {PRODUCT_CATEGORIES.map(p => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </SelectField>
          <SelectField
            id={id('country')}
            label="Destination"
            required
            value={values.country}
            onChange={e => set('country', e.target.value)}
          >
            <option value="">Select destination</option>
            {selectedCountries.map(c => (
              <option key={c} value={c}>{REGULATORY_DB[c]?.name}</option>
            ))}
          </SelectField>
          <DateInput
            id={id('date')}
            label="Date"
            required
            value={values.date}
            error={dateError('date')}
            onValidityChange={dateValidity('date')}
            onChange={iso => set('date', iso)}
          />

          {onSuggestHSCode && (
            <div style={FULL_ROW}>
              <TextField
                id={id('description')}
                label="Product description (triggers AI classification)"
                placeholder={'e.g., "Men\'s 100% cotton woven long sleeve shirt"'}
                value={values.description}
                onChange={e => set('description', e.target.value)}
              />
              <div style={{ marginTop: ds.spacing.sm }}>
                <Button
                  variant="secondary"
                  leftIcon={<DsIcon icon={Search} size={16} />}
                  loading={isClassifying}
                  disabled={!values.description || !values.country}
                  onClick={onSuggestHSCode}
                >
                  {isClassifying ? 'Classifying…' : 'Suggest HS code'}
                </Button>
              </div>
            </div>
          )}

          <TextField
            id={id('hs_code')}
            label="HS code"
            className="ds-num"
            placeholder="e.g., 7208.51"
            hint={onSuggestHSCode ? 'Looked up in the HS code database, with AI help.' : undefined}
            aria-busy={isClassifying}
            value={values.hsCode}
            onChange={e => set('hsCode', e.target.value)}
          />

          {suggestions.length > 0 && (
            <div
              style={{
                ...FULL_ROW,
                border: `1px solid ${ds.colors.divider}`,
                borderRadius: ds.radius.base,
                overflow: 'hidden',
                backgroundColor: ds.colors.surface,
              }}
            >
              <div style={{ padding: `${ds.spacing.xs} ${ds.spacing.sm}`, fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong, color: ds.colors.textMuted, backgroundColor: ds.colors.surfaceMuted }}>
                {`${plural(suggestions.length, 'suggestion')} - choose one`}
              </div>
              {suggestions.map((s, i) => (
                <button disabled={writeLocked}
                  key={`${s.hsCode}-${i}`}
                  type="button"
                  aria-pressed={values.hsCode === s.hsCode}
                  onClick={() => {
                    onPickSuggestion(s)
                    // The list closes; focus goes to the HS code field the choice filled.
                    queueMicrotask(() => document.getElementById(id('hs_code'))?.focus())
                  }}
                  className="tap-44"
                  style={{
                    display: 'flex',
                    width: '100%',
                    minHeight: '40px',
                    alignItems: 'center',
                    gap: ds.spacing.sm,
                    padding: `${ds.spacing.xs} ${ds.spacing.sm}`,
                    border: 0,
                    borderTop: i > 0 ? `1px solid ${ds.colors.divider}` : 0,
                    backgroundColor: values.hsCode === s.hsCode ? ds.colors.surfaceMuted : 'transparent',
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    fontSize: ds.fontSize.body,
                    color: ds.colors.text,
                    cursor: 'pointer',
                  }}
                >
                  <span className="ds-id">{s.hsCode}</span>
                  <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{s.name}</span>
                  <Badge variant={s.confidence === 'high' ? 'success' : 'warning'}>
                    {s.confidence === 'high' ? 'High' : 'Medium'}
                  </Badge>
                </button>
              ))}
            </div>
          )}

          <TextField
            id={id('value')}
            label="Shipment value (INR)"
            type="number"
            inputMode="decimal"
            className="ds-num"
            placeholder="e.g., 500000"
            value={values.shipmentValue}
            onChange={e => set('shipmentValue', e.target.value)}
          />
          {buyers.length > 0 && (
            <SelectField
              id={id('pick-buyer')}
              label="Buyer from Masters"
              value={linked?.id ?? ''}
              onChange={e => {
                const picked = buyers.find(b => b.id === e.target.value)
                if (picked) pickBuyer(picked)
                else onChange(d => ({ ...d, buyerId: undefined }))
              }}
            >
              <option value="">Choose from Masters…</option>
              {buyers.map(b => <option key={b.id} value={b.id}>{`${b.name} · ${b.country}`}</option>)}
            </SelectField>
          )}
          <TextField
            id={id('buyer')}
            label="Buyer name"
            placeholder="e.g., Acme Imports GmbH"
            value={values.buyerName}
            onChange={e => onChange(d => ({ ...d, buyerName: e.target.value, buyerId: undefined }))}
          />
          {linked ? (
            <div style={{ ...FULL_ROW, fontSize: ds.fontSize.caption, color: ds.colors.textMuted, overflowWrap: 'anywhere' }}>
              {[linked.country, linked.address, linked.taxId && `Tax ID ${linked.taxId}`].filter(Boolean).join(' · ')}
            </div>
          ) : companyId && values.buyerName.trim() && (
            <div style={FULL_ROW}>
              <BuyerOffer
                companyId={companyId}
                name={values.buyerName}
                masters={buyers}
                onPicked={b => { onBuyerAdded?.(b); pickBuyer(b) }}
              />
            </div>
          )}

          {!valid && (
            <div style={{ ...FULL_ROW, fontSize: ds.fontSize.caption, color: ds.colors.textMuted }}>
              Shipment name, product, destination and date are needed to save.
            </div>
          )}
        </>
      )}
    </FormPanel>
  )
}
