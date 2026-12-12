// ============================================================================
// Label Validator View - Interactive label compliance checking
// ============================================================================

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, RotateCcw, Upload, X } from 'lucide-react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { CountryChip } from '@/components/ds/Chip'
import { SelectField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { ScreenHeading } from '@/components/ds/embedded'
import { ProgressBar } from '@/components/ds/ProgressBar'
import { StatStrip } from '@/components/ds/StatStrip'
import { PAGE_TITLES } from '@/components/page-titles'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { getLabelRulesForProduct, getLabelRuleCategories } from '@/data/label-rules'
import { validateLabel, groupResultsByCategory } from '@/utils/label-validator'
import { analyzeLabelVision } from '@/lib/api'
import { plural } from '@/lib/plural'
import type { CountryCode } from '@/types'
import { LabelRuleRow } from './LabelRuleRow'
import { categoryIcon, categoryTone, overallStatusView } from './LabelValidator.helpers'
import { useWriteLock } from '@/components/ds/read-only-context'
import { ShipmentToolShell } from '@/components/tools/ShipmentToolShell'
import { ToolPage } from '@/components/tools/ToolPage'

export interface LabelValidatorProps {
    selectedProduct: string
    selectedCountries: CountryCode[]
    shipments?: { id: string; name: string; country: string }[]
    /** The shipment page opens the checker already linked to its shipment. Only the starting value. */
    initialLinkedShipmentId?: string | null
}

export const LABEL_SUBTITLE = 'Check if your product label meets destination country requirements'

const body: React.CSSProperties = {
    fontSize: ds.fontSize.body,
    fontWeight: ds.fontWeight.regular,
    lineHeight: ds.lineHeight.body,
    color: ds.colors.text,
}

const caption: React.CSSProperties = {
    fontSize: ds.fontSize.caption,
    fontWeight: ds.fontWeight.regular,
    color: ds.colors.textMuted,
}

const h2Style: React.CSSProperties = {
    margin: 0,
    fontSize: ds.fontSize.heading,
    fontWeight: ds.fontWeight.strong,
    lineHeight: ds.lineHeight.tight,
    color: ds.colors.text,
}

export function LabelValidator({ selectedProduct, selectedCountries, shipments, initialLinkedShipmentId = null }: LabelValidatorProps) {
  const writeLocked = useWriteLock()
    const phone = useMobile(641)
    const ids = useId()
    const [activeCountry, setActiveCountry] = useState<CountryCode>(selectedCountries[0])
    const [activeProduct, setActiveProduct] = useState(selectedProduct)
    const [answers, setAnswers] = useState<Record<string, boolean>>({})
    const [expandedRules, setExpandedRules] = useState<Record<string, boolean>>({})
    const [uploadedImage, setUploadedImage] = useState<string | null>(null)
    const [isDragOver, setIsDragOver] = useState(false)
    const [isScanning, setIsScanning] = useState(false)
    // One message for upload, scan and scanner-unavailable outcomes; shown under the header.
    const [message, setMessage] = useState<BannerMessage | null>(null)
    const [linkedShipmentId, setLinkedShipmentId] = useState<string | null>(initialLinkedShipmentId)
    const [savedToShipment, setSavedToShipment] = useState(false)
    // True once an uploaded image has been read by the scanner and its answers applied.
    const [imageChecked, setImageChecked] = useState(false)

    const fileInputRef = useRef<HTMLInputElement>(null)
    const browseRef = useRef<HTMLSpanElement>(null)
    const refocusBrowse = useRef(false)

    // After "Remove image" the focus goes to "Browse files", which only exists once the image is gone.
    useEffect(() => {
        if (uploadedImage === null && refocusBrowse.current) {
            refocusBrowse.current = false
            browseRef.current?.querySelector('button')?.focus()
        }
    }, [uploadedImage])

    // Neutral until the user has answered at least one rule or an image was checked.
    // Decided by the number of answered rule keys, never by the length of any text.
    const isNeutral = Object.keys(answers).length === 0 && !imageChecked

    // Get applicable rules
    const rules = useMemo(
        () => getLabelRulesForProduct(activeCountry, activeProduct),
        [activeCountry, activeProduct]
    )

    const categories = useMemo(
        () => getLabelRuleCategories(activeCountry, activeProduct),
        [activeCountry, activeProduct]
    )

    // Run validation
    const result = useMemo(
        () => validateLabel(activeProduct, activeCountry, answers),
        [activeProduct, activeCountry, answers]
    )

    const groupedResults = useMemo(
        () => groupResultsByCategory(result.results),
        [result.results]
    )

    const handleToggleAnswer = (ruleId: string) => {
        setAnswers(prev => ({
            ...prev,
            [ruleId]: !prev[ruleId],
        }))
    }

    const handleToggleExpand = (ruleId: string) => {
        setExpandedRules(prev => ({
            ...prev,
            [ruleId]: !prev[ruleId],
        }))
    }

    const handleResetAll = () => {
        setAnswers({})
        setImageChecked(false)
        setExpandedRules({})
    }

    const handleMarkAllCompliant = () => {
        const allAnswers: Record<string, boolean> = {}
        rules.forEach(r => { allAnswers[r.id] = true })
        setAnswers(allAnswers)
    }

    const handleCountryChange = (country: CountryCode) => {
        setActiveCountry(country)
        setAnswers({})
        setImageChecked(false)
        setExpandedRules({})
    }

    const handleProductChange = (product: string) => {
        setActiveProduct(product)
        setAnswers({})
        setImageChecked(false)
        setExpandedRules({})
    }

    // AI Vision Handlers
    const handleFileUpload = (file: File) => {
        if (!file.type.startsWith('image/')) {
            setMessage({ kind: 'error', text: 'Please upload an image file (JPG, PNG).' })
            return
        }

        setMessage(null)
        const reader = new FileReader()
        reader.onloadend = () => {
            setUploadedImage(reader.result as string)
        }
        reader.readAsDataURL(file)
    }

    const handleRemoveImage = () => {
        refocusBrowse.current = true
        setUploadedImage(null)
        setMessage(null)
    }

    const handleScanLabel = async () => {
        if (!uploadedImage) return

        setIsScanning(true)
        setMessage(null)
        try {
            // Prepare rules payload
            const simplifiedRules = rules.map(r => ({ id: r.id, rule: r.rule, guidance: r.guidance }))

            const result = await analyzeLabelVision(
                uploadedImage,
                simplifiedRules,
                activeCountry,
                activeProduct
            )

            // When no vision key is configured the function returns fabricated
            // pass/fail answers. Applying them would produce a compliance score
            // built from invented data and present it as a scan result — so
            // refuse them and say the scanner is unavailable.
            if (result.mock) {
                console.warn('label-vision returned mock data: no API key configured')
                setMessage({
                    kind: 'warn',
                    text: 'Automatic label scanning is not available. The vision service is not configured, so nothing was read from your artwork. We have not filled in any answers, because a score built from unread data would be worse than none. Work through the checklist below manually.',
                })
                return
            }

            setAnswers(result.answers)
            setImageChecked(true)

            // Auto-expand failed rules
            const newExpanded: Record<string, boolean> = { ...expandedRules }
            Object.entries(result.answers).forEach(([id, compliant]) => {
                if (!compliant) newExpanded[id] = true
            })
            setExpandedRules(newExpanded)
        } catch (error) {
            console.error('Scan failed:', error)
            setMessage({ kind: 'error', text: 'Failed to scan label with AI. Please try answering manually.' })
        } finally {
            setIsScanning(false)
        }
    }

    const status = overallStatusView(result.overallStatus)
    const countryData = REGULATORY_DB[activeCountry]
    const productLabel = PRODUCT_CATEGORIES.find(p => p.id === activeProduct)?.label

    return (
        <PageShell>
            <PageHeader title={PAGE_TITLES['label-validator']} subtitle={LABEL_SUBTITLE} />

            {message && <Banner kind={message.kind} text={message.text} />}

            {/* Selectors Row */}
            <div style={{ display: 'flex', gap: ds.spacing.md, marginBottom: ds.spacing.lg, flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                    <SelectField
                        id={`${ids}-product`}
                        label="Product category"
                        value={activeProduct}
                        onChange={e => handleProductChange(e.target.value)}
                    >
                        {PRODUCT_CATEGORIES.map(p => (
                            <option key={p.id} value={p.id}>{p.label}</option>
                        ))}
                    </SelectField>
                </div>

                <fieldset style={{ flex: '2 1 300px', minWidth: 0, margin: 0, padding: 0, border: 'none' }}>
                    <legend style={{ ...caption, fontWeight: ds.fontWeight.strong, padding: 0, marginBottom: ds.spacing.xs }}>
                        Destination country
                    </legend>
                    <div style={{ display: 'flex', gap: ds.spacing.sm, flexWrap: 'wrap' }}>
                        {(Object.keys(REGULATORY_DB) as CountryCode[]).map(code => {
                            const selected = activeCountry === code
                            return (
                                <button
                                    key={code}
                                    type="button"
                                    className="ds-tap"
                                    aria-pressed={selected}
                                    onClick={() => handleCountryChange(code)}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: ds.spacing.sm,
                                        // 11px when selected so the 2px border does not shift the layout.
                                        padding: selected ? '11px' : '12px',
                                        borderRadius: ds.radius.base,
                                        background: ds.colors.surface,
                                        color: ds.colors.text,
                                        cursor: 'pointer',
                                        border: selected ? `2px solid ${ds.colors.selected}` : `1px solid ${ds.colors.divider}`,
                                    }}
                                >
                                    <CountryChip code={code} name={REGULATORY_DB[code].name} />
                                    {selected && <DsIcon icon={Check} size={16} />}
                                </button>
                            )
                        })}
                    </div>
                </fieldset>
            </div>

            {/* Upload Area */}
            <section
                style={{
                    marginBottom: ds.spacing.xl,
                    padding: ds.spacing.lg,
                    border: `1px dashed ${isDragOver ? ds.colors.accent : ds.colors.dividerStrong}`,
                    borderRadius: ds.radius.base,
                    backgroundColor: ds.colors.surfaceMuted,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: ds.spacing.md,
                }}
                onDragOver={e => { e.preventDefault(); setIsDragOver(true) }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={e => {
                    e.preventDefault()
                    setIsDragOver(false)
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        handleFileUpload(e.dataTransfer.files[0])
                    }
                }}
            >
                {uploadedImage ? (
                    <>
                        <img
                            src={uploadedImage}
                            alt="Uploaded label"
                            style={{ width: '100%', maxWidth: 400, borderRadius: ds.radius.base, border: `1px solid ${ds.colors.divider}` }}
                        />
                        <Button write variant="ghost" size="sm" leftIcon={<DsIcon icon={X} size={16} />} onClick={handleRemoveImage}>
                            Remove image
                        </Button>
                        <Button write
                            variant="primary"
                            loading={isScanning}
                            onClick={handleScanLabel}
                            style={{ width: '100%', maxWidth: 400 }}
                        >
                            {isScanning ? 'Scanning with AI…' : 'Verify with AI Vision'}
                        </Button>
                    </>
                ) : (
                    <>
                        <div>
                            <ScreenHeading level={2} style={h2Style}>Upload label artwork</ScreenHeading>
                            <p style={{ ...body, margin: `${ds.spacing.xs} 0 0`, color: ds.colors.textMuted }}>
                                Drag and drop a label image here, or upload from your computer to automatically verify compliance using AI.
                            </p>
                        </div>
                        <input disabled={writeLocked}
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg, image/png, image/webp"
                            aria-label="Upload label artwork"
                            style={{ display: 'none' }}
                            onChange={e => e.target.files && e.target.files[0] && handleFileUpload(e.target.files[0])}
                        />
                        <span ref={browseRef} style={{ display: 'inline-flex' }}>
                            <Button write
                                variant="secondary"
                                leftIcon={<DsIcon icon={Upload} size={16} />}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                Browse files
                            </Button>
                        </span>
                    </>
                )}
            </section>

            {/* Score: neutral prompt until a rule is answered or an image is checked */}
            {isNeutral ? (
                <div
                    style={{
                        ...body,
                        padding: ds.spacing.lg,
                        marginBottom: ds.spacing.lg,
                        border: `1px solid ${ds.colors.divider}`,
                        borderRadius: ds.radius.base,
                        color: ds.colors.textMuted,
                        overflowWrap: 'anywhere',
                    }}
                >
                    Upload a label image or answer the rules below to see a score.
                </div>
            ) : (
                <div style={{ marginBottom: ds.spacing.lg }}>
                    <div
                        style={{
                            padding: ds.spacing.lg,
                            marginBottom: ds.spacing.md,
                            border: `1px solid ${ds.colors.divider}`,
                            borderRadius: ds.radius.base,
                        }}
                    >
                        <ProgressBar label="Label compliance score" percent={result.score} />
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, marginTop: ds.spacing.md }}>
                            <Badge variant={status.tone}>{status.label}</Badge>
                            <span style={{ ...body, color: ds.colors.textMuted, display: 'inline-flex', alignItems: 'center', gap: ds.spacing.sm }}>
                                <CountryChip code={activeCountry} name={countryData?.name} />
                                {countryData?.name} - {productLabel}
                            </span>
                        </div>
                    </div>
                    <StatStrip
                        label="Label compliance counts"
                        stats={[
                            { label: 'Passed', values: [String(result.passedRules)] },
                            { label: 'Failed or unanswered', values: [String(result.failedRules)] },
                            { label: 'Total rules', values: [String(result.totalRules)] },
                            { label: 'Not applicable', values: [String(result.skippedRules)] },
                        ]}
                    />
                </div>
            )}

            {/* Link to Shipment */}
            {shipments && shipments.length > 0 && (
                <section
                    aria-labelledby={`${ids}-link`}
                    style={{
                        marginBottom: ds.spacing.lg,
                        padding: phone ? ds.spacing.md : ds.spacing.lg,
                        border: `1px solid ${ds.colors.divider}`,
                        borderRadius: ds.radius.base,
                    }}
                >
                    <ScreenHeading level={2} id={`${ids}-link`} style={{ ...h2Style, marginBottom: ds.spacing.sm }}>Link to shipment</ScreenHeading>
                    <div style={{ display: 'flex', gap: ds.spacing.sm, alignItems: 'flex-end', flexWrap: 'wrap', minWidth: 0 }}>
                        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                            <SelectField
                                id={`${ids}-shipment`}
                                label="Shipment to link"
                                value={linkedShipmentId ?? ''}
                                onChange={e => { setLinkedShipmentId(e.target.value || null); setSavedToShipment(false) }}
                            >
                                <option value="">Select shipment</option>
                                {shipments.map(s => (
                                    <option key={s.id} value={s.id}>{s.name} ({s.country})</option>
                                ))}
                            </SelectField>
                        </div>
                        <Button write
                            variant="secondary"
                            size="sm"
                            className="tap-44"
                            disabled={!linkedShipmentId || isNeutral || savedToShipment}
                            onClick={() => {
                                if (!linkedShipmentId || isNeutral) return
                                // Save label score to this browser's localStorage, keyed by shipment id.
                                // Nothing is written to the shipment record in the database.
                                const key = `label_validation_${linkedShipmentId}`
                                localStorage.setItem(key, JSON.stringify({
                                    score: result.score,
                                    status: result.overallStatus,
                                    country: activeCountry,
                                    product: activeProduct,
                                    savedAt: new Date().toISOString(),
                                    failedRules: result.failedRules,
                                    totalRules: result.totalRules,
                                }))
                                setSavedToShipment(true)
                            }}
                        >
                            {savedToShipment ? 'Saved' : 'Save score in this browser'}
                        </Button>
                    </div>
                    {!savedToShipment && !linkedShipmentId && (
                        <div style={{ ...caption, marginTop: ds.spacing.xs }}>Choose a shipment first</div>
                    )}
                    {!savedToShipment && linkedShipmentId && isNeutral && (
                        <div style={{ ...caption, marginTop: ds.spacing.xs }}>Answer a rule or check an image first</div>
                    )}
                    {savedToShipment && (
                        <div style={{ marginTop: ds.spacing.sm }}>
                            <Banner kind="info" text="Score saved in this browser only. It is not stored on the shipment record." />
                        </div>
                    )}
                </section>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: ds.spacing.sm, marginBottom: ds.spacing.lg, flexWrap: 'wrap', minWidth: 0 }}>
                <Button write variant="secondary" size="sm" className="tap-44" leftIcon={<DsIcon icon={Check} size={16} />} onClick={handleMarkAllCompliant}>
                    Mark all compliant
                </Button>
                <Button write variant="ghost" size="sm" className="tap-44" leftIcon={<DsIcon icon={RotateCcw} size={16} />} onClick={handleResetAll}>
                    Reset all
                </Button>
            </div>

            {/* Rules by Category */}
            {categories.map(category => {
                const categoryResults = groupedResults[category] || []
                const catPassed = categoryResults.filter(r => r.status === 'pass').length
                const catTotal = categoryResults.filter(r => r.status !== 'skipped').length
                const Icon = categoryIcon(category)

                return (
                    <section key={category} style={{ marginBottom: ds.spacing.lg }}>
                        <ScreenHeading level={2} style={{ ...h2Style, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm, marginBottom: ds.spacing.sm }}>
                            <DsIcon icon={Icon} size={16} />
                            <span>{category}</span>
                            <Badge variant={categoryTone(catPassed, catTotal)}>{catPassed}/{catTotal}</Badge>
                        </ScreenHeading>
                        <ul style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs, margin: 0, padding: 0 }}>
                            {categoryResults.map(({ rule }) => (
                                <LabelRuleRow
                                    key={rule.id}
                                    rule={rule}
                                    isAnswered={answers[rule.id] !== undefined}
                                    isCompliant={answers[rule.id] === true}
                                    isExpanded={Boolean(expandedRules[rule.id])}
                                    onToggle={handleToggleAnswer}
                                    onExpand={handleToggleExpand}
                                />
                            ))}
                        </ul>
                    </section>
                )
            })}

            {/* Summary Footer */}
            {result.failedRules > 0 && Object.keys(answers).length > 0 && (
                <section
                    style={{
                        marginTop: ds.spacing.xl,
                        padding: ds.spacing.lg,
                        border: `1px solid ${ds.colors.divider}`,
                        borderRadius: ds.radius.base,
                    }}
                >
                    <ScreenHeading level={2} style={{ ...h2Style, marginBottom: ds.spacing.sm }}>{plural(result.failedRules, 'issue')} found</ScreenHeading>
                    <ul style={{ ...body, margin: 0, paddingLeft: ds.spacing.lg }}>
                        {result.results
                            .filter(r => r.status === 'fail' && answers[r.rule.id] === false)
                            .map(r => (
                                <li key={r.rule.id} style={{ marginBottom: ds.spacing.xs }}>
                                    <strong style={{ fontWeight: ds.fontWeight.strong }}>{r.rule.category}:</strong> {r.rule.rule}
                                    {r.rule.severity === 'mandatory' && (
                                        <span style={{ marginLeft: ds.spacing.xs }}>
                                            <Badge variant="danger">Mandatory</Badge>
                                        </span>
                                    )}
                                </li>
                            ))}
                    </ul>
                </section>
            )}
        </PageShell>
    )
}

export interface LabelValidatorForShipmentProps {
    companyId: string | null
    onGoShipments?: () => void
    /** Offer to link the score to the shipment and save it in this browser. Off for an accountant viewing a client. */
    allowSave?: boolean
}

/** The label checker from the sidebar: it starts from the picked shipment's product and destination. */
export function LabelValidatorForShipment({ companyId, onGoShipments, allowSave = true }: LabelValidatorForShipmentProps) {
    return (
        <ToolPage title={PAGE_TITLES['label-validator']} subtitle={LABEL_SUBTITLE}>
        <ShipmentToolShell companyId={companyId} needs={[]} needsFacts onGoShipments={onGoShipments}>
            {(input, ctx) => (
                <LabelValidator
                    key={ctx.shipment.id}
                    selectedProduct={input.product}
                    selectedCountries={[input.destination as CountryCode]}
                    shipments={allowSave ? [{ id: ctx.shipment.id, name: ctx.shipment.name, country: input.destination }] : undefined}
                    initialLinkedShipmentId={allowSave ? ctx.shipment.id : null}
                />
            )}
        </ShipmentToolShell>
        </ToolPage>
    )
}
