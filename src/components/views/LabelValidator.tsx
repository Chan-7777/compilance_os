// ============================================================================
// Label Validator View - Interactive label compliance checking
// ============================================================================

import { useState, useMemo } from 'react'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { CountryChip } from '@/components/ds/Chip'
import { colors, spacing, borderRadius, transition } from '@/theme/index'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { getLabelRulesForProduct, getLabelRuleCategories } from '@/data/label-rules'
import { validateLabel, groupResultsByCategory } from '@/utils/label-validator'
import { analyzeLabelVision } from '@/lib/api'
import type { CountryCode } from '@/types'

export interface LabelValidatorProps {
    selectedProduct: string
    selectedCountries: CountryCode[]
    shipments?: { id: string; name: string; country: string }[]
}

export function LabelValidator({ selectedProduct, selectedCountries, shipments }: LabelValidatorProps) {
    const [activeCountry, setActiveCountry] = useState<CountryCode>(selectedCountries[0] || 'EU')
    const [activeProduct, setActiveProduct] = useState(selectedProduct || 'food')
    const [answers, setAnswers] = useState<Record<string, boolean>>({})
    const [expandedRules, setExpandedRules] = useState<Record<string, boolean>>({})
    const [uploadedImage, setUploadedImage] = useState<string | null>(null)
    const [isDragOver, setIsDragOver] = useState(false)
    const [isScanning, setIsScanning] = useState(false)
    const [scanUnavailable, setScanUnavailable] = useState(false)
    const [linkedShipmentId, setLinkedShipmentId] = useState<string | null>(null)
    const [savedToShipment, setSavedToShipment] = useState(false)
    // True once an uploaded image has been read by the scanner and its answers applied.
    const [imageChecked, setImageChecked] = useState(false)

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
            alert('Please upload an image file (JPG, PNG).')
            return
        }

        const reader = new FileReader()
        reader.onloadend = () => {
            setUploadedImage(reader.result as string)
        }
        reader.readAsDataURL(file)
    }

    const handleScanLabel = async () => {
        if (!uploadedImage) return

        setIsScanning(true)
        setScanUnavailable(false)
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
                setScanUnavailable(true)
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
            alert('Failed to scan label with AI. Please try answering manually.')
        } finally {
            setIsScanning(false)
        }
    }

    // Score display helpers
    const scoreColor = result.score >= 80
        ? colors.risk.low
        : result.score >= 50
            ? colors.risk.medium
            : colors.risk.high

    const statusLabel = result.overallStatus === 'compliant'
        ? 'Compliant'
        : result.overallStatus === 'partially_compliant'
            ? 'Partially Compliant'
            : 'Non-Compliant'

    const statusColor = result.overallStatus === 'compliant'
        ? colors.risk.low
        : result.overallStatus === 'partially_compliant'
            ? colors.risk.medium
            : colors.risk.high

    const countryData = REGULATORY_DB[activeCountry]

    return (
        <div style={{ padding: spacing.lg }}>
            {/* Header */}
            <div style={{ marginBottom: spacing.xl }}>
                <h2 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, color: colors.text, display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent, flexShrink: 0 }}><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></svg>
                    <span>Label Checker</span>
                </h2>
                <p style={{ color: colors.textMuted, margin: `${spacing.xs} 0 0`, fontSize: '0.875rem' }}>
                    Check if your product label meets destination country requirements
                </p>
            </div>

            {/* Selectors Row */}
            <div style={{
                display: 'flex',
                gap: spacing.md,
                marginBottom: spacing.lg,
                flexWrap: 'wrap',
            }}>
                {/* Product Selector */}
                <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                    <label style={{
                        display: 'block',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: colors.textMuted,
                        marginBottom: spacing.xs,
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                    }}>
                        Product Category
                    </label>
                    <select
                        value={activeProduct}
                        onChange={e => handleProductChange(e.target.value)}
                        style={{
                            width: '100%',
                            padding: `${spacing.sm} ${spacing.md}`,
                            borderRadius: borderRadius.md,
                            border: `1px solid ${colors.border}`,
                            backgroundColor: colors.white,
                            fontSize: '0.875rem',
                            color: colors.text,
                            cursor: 'pointer',
                        }}
                    >
                        {PRODUCT_CATEGORIES.map(p => (
                            <option key={p.id} value={p.id}>{p.label}</option>
                        ))}
                    </select>
                </div>

                {/* Country Selector */}
                <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                    <label style={{
                        display: 'block',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: colors.textMuted,
                        marginBottom: spacing.xs,
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                    }}>
                        Destination Country
                    </label>
                    <div style={{ display: 'flex', gap: spacing.xs, flexWrap: 'wrap' }}>
                        {(Object.keys(REGULATORY_DB) as CountryCode[]).map(code => (
                            <button
                                key={code}
                                className="tap-44"
                                onClick={() => handleCountryChange(code)}
                                style={{
                                    padding: `${spacing.xs} ${spacing.sm}`,
                                    borderRadius: borderRadius.md,
                                    border: `1px solid ${activeCountry === code ? colors.primary : colors.border}`,
                                    backgroundColor: activeCountry === code ? `${colors.primary}15` : colors.white,
                                    color: activeCountry === code ? colors.primary : colors.text,
                                    fontWeight: activeCountry === code ? 600 : 400,
                                    fontSize: '0.8rem',
                                    cursor: 'pointer',
                                    transition: `all ${transition.fast}`,
                                }}
                            >
                                <CountryChip code={code} name={REGULATORY_DB[code].name} />
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Upload Area */}
            <div style={{ marginBottom: spacing.xl }}>
                <div
                    style={{
                        padding: spacing.xl,
                        border: `2px dashed ${isDragOver ? colors.primary : colors.border}`,
                        borderRadius: borderRadius.lg,
                        backgroundColor: isDragOver ? `${colors.primary}08` : colors.surface,
                        textAlign: 'center',
                        transition: `all ${transition.normal}`,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: spacing.md,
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
                        <div style={{ width: '100%', maxWidth: 400, position: 'relative' }}>
                            <img
                                src={uploadedImage}
                                alt="Uploaded label"
                                style={{ width: '100%', borderRadius: borderRadius.md, boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                            />
                            <button
                                onClick={() => setUploadedImage(null)}
                                style={{
                                    position: 'absolute',
                                    top: -10,
                                    right: -10,
                                    width: 24,
                                    height: 24,
                                    borderRadius: '50%',
                                    backgroundColor: colors.white,
                                    border: `1px solid ${colors.border}`,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
                                }}
                            >
                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                            </button>
                        </div>
                    ) : (
                        <>
                            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.textMuted, marginBottom: spacing.xs }}>
                                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                                <circle cx="12" cy="13" r="4" />
                            </svg>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '1.25rem', color: colors.text }}>Upload Label Artwork</h3>
                                <p style={{ margin: `${spacing.xs} 0 0`, color: colors.textMuted, fontSize: '0.875rem' }}>
                                    Drag and drop a label image here, or upload from your computer to automatically verify compliance using AI.
                                </p>
                            </div>
                            <label style={{ cursor: 'pointer' }}>
                                <input
                                    type="file"
                                    accept="image/jpeg, image/png, image/webp"
                                    style={{ display: 'none' }}
                                    onChange={e => e.target.files && handleFileUpload(e.target.files[0])}
                                />
                                <div style={{
                                    padding: `${spacing.sm} ${spacing.xl}`,
                                    backgroundColor: colors.white,
                                    border: `1px solid ${colors.border}`,
                                    borderRadius: borderRadius.md,
                                    fontWeight: 600,
                                    color: colors.text,
                                    transition: `all ${transition.fast}`,
                                }}>
                                    Browse Files
                                </div>
                            </label>
                        </>
                    )}

                    {uploadedImage && (
                        <Button
                            variant="primary"
                            size="lg"
                            onClick={handleScanLabel}
                            disabled={isScanning}
                            style={{ marginTop: spacing.md, width: '100%', maxWidth: 400 }}
                        >
                            {isScanning ? 'Scanning with AI...' : 'Verify with AI Vision'}
                        </Button>
                    )}

                    {scanUnavailable && (
                        <div style={{
                            marginTop: spacing.md,
                            maxWidth: 520,
                            padding: spacing.sm,
                            backgroundColor: colors.surfaces.warningBg,
                            color: colors.surfaces.warningText,
                            border: `1px solid ${colors.status.pending}44`,
                            borderRadius: borderRadius.md,
                            fontSize: '0.8rem',
                            lineHeight: 1.5,
                        }}>
                            <strong>Automatic label scanning is not available.</strong> The vision service
                            is not configured, so nothing was read from your artwork. We have not filled in
                            any answers, because a score built from unread data would be worse than none.
                            Work through the checklist below manually.
                        </div>
                    )}
                </div>
            </div>

            {/* Score Card: neutral prompt until a rule is answered or an image is checked */}
            {isNeutral ? (
                <div style={{
                    padding: spacing.lg,
                    marginBottom: spacing.lg,
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    border: `1px solid ${colors.border}`,
                    textAlign: 'center',
                    color: colors.textMuted,
                    fontSize: '0.9rem',
                    lineHeight: 1.5,
                    overflowWrap: 'anywhere',
                }}>
                    Upload a label image or answer the rules below to see a score.
                </div>
            ) : (
            <div style={{
                display: 'flex',
                gap: spacing.lg,
                marginBottom: spacing.lg,
                flexWrap: 'wrap',
            }}>
                {/* Main Score */}
                <div style={{
                    flex: '1 1 280px',
                    padding: spacing.lg,
                    backgroundColor: colors.surface,
                    borderRadius: borderRadius.lg,
                    border: `1px solid ${colors.border}`,
                    textAlign: 'center',
                }}>
                    <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: colors.textMuted, marginBottom: spacing.sm, letterSpacing: '0.05em', fontWeight: 600 }}>
                        Label Compliance Score
                    </div>
                    <div style={{
                        fontSize: '3.5rem',
                        fontWeight: 800,
                        color: scoreColor,
                        lineHeight: 1,
                        marginBottom: spacing.sm,
                    }}>
                        {result.score}%
                    </div>
                    <div style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: `${spacing.xs} ${spacing.md}`,
                        borderRadius: borderRadius.full,
                        backgroundColor: `${statusColor}18`,
                        color: statusColor,
                        fontWeight: 600,
                        fontSize: '0.85rem',
                    }}>
                        {result.overallStatus === 'compliant' ? (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><polyline points="20 6 9 17 4 12" /></svg>
                        ) : result.overallStatus === 'partially_compliant' ? (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
                        ) : (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                        )}
                        <span>{statusLabel}</span>
                    </div>
                    <div style={{ marginTop: spacing.md, fontSize: '0.8rem', color: colors.textMuted }}>
                        <CountryChip code={activeCountry} name={countryData?.name} /> {countryData?.name} — {PRODUCT_CATEGORIES.find(p => p.id === activeProduct)?.label}
                    </div>
                </div>

                {/* Stats */}
                <div style={{
                    flex: '1 1 280px',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: spacing.sm,
                }}>
                    <div style={statCardStyle}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: colors.risk.low }}>{result.passedRules}</div>
                        <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>Passed</div>
                    </div>
                    <div style={statCardStyle}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: colors.risk.high }}>{result.failedRules}</div>
                        <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>Failed / Unanswered</div>
                    </div>
                    <div style={statCardStyle}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: colors.text }}>{result.totalRules}</div>
                        <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>Total Rules</div>
                    </div>
                    <div style={statCardStyle}>
                        <div style={{ fontSize: '1.5rem', fontWeight: 700, color: colors.textMuted }}>{result.skippedRules}</div>
                        <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>Not Applicable</div>
                    </div>
                </div>
            </div>
            )}

            {/* Link to Shipment */}
            {shipments && shipments.length > 0 && (
              <div style={{ marginBottom: spacing.lg, padding: spacing.md, backgroundColor: colors.surface, borderRadius: borderRadius.md, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: spacing.sm }}>
                  Link to Shipment
                </div>
                <div style={{ display: 'flex', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap', minWidth: 0 }}>
                  <select
                    aria-label="Shipment to link"
                    value={linkedShipmentId ?? ''}
                    onChange={e => { setLinkedShipmentId(e.target.value || null); setSavedToShipment(false) }}
                    style={{
                      flex: '1 1 200px',
                      minWidth: 0,
                      maxWidth: '100%',
                      padding: `${spacing.xs} ${spacing.sm}`,
                      borderRadius: borderRadius.md,
                      border: `1px solid ${colors.border}`,
                      backgroundColor: colors.white,
                      fontSize: '0.875rem',
                      color: colors.text,
                    }}
                  >
                    <option value="">— Select shipment —</option>
                    {shipments.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.country})</option>
                    ))}
                  </select>
                  <Button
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
                  <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: spacing.xs }}>
                    Choose a shipment first
                  </div>
                )}
                {!savedToShipment && linkedShipmentId && isNeutral && (
                  <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: spacing.xs }}>
                    Answer a rule or check an image first
                  </div>
                )}
                {savedToShipment && (
                  <div style={{ fontSize: '0.75rem', color: colors.risk.low, marginTop: spacing.xs, overflowWrap: 'anywhere' }}>
                    Score saved in this browser only. It is not stored on the shipment record.
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: spacing.sm, marginBottom: spacing.lg, flexWrap: 'wrap', minWidth: 0 }}>
                <Button variant="secondary" size="sm" className="tap-44" onClick={handleMarkAllCompliant}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px' }}><polyline points="20 6 9 17 4 12" /></svg>
                    Mark All Compliant
                </Button>
                <Button variant="ghost" size="sm" className="tap-44" onClick={handleResetAll}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px' }}><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                    Reset All
                </Button>
            </div>

            {/* Progress Bar (hidden while neutral) */}
            {isNeutral ? (
                <div style={{ marginBottom: spacing.xl }} />
            ) : (
                <div style={{
                    height: 6,
                    backgroundColor: colors.border,
                    borderRadius: borderRadius.full,
                    overflow: 'hidden',
                    marginBottom: spacing.xl,
                }}>
                    <div style={{
                        height: '100%',
                        width: `${result.score}%`,
                        backgroundColor: scoreColor,
                        transition: 'width 0.4s ease, background-color 0.4s ease',
                        borderRadius: borderRadius.full,
                    }} />
                </div>
            )}

            {/* Rules by Category */}
            {categories.map(category => {
                const categoryResults = groupedResults[category] || []
                const catPassed = categoryResults.filter(r => r.status === 'pass').length
                const catTotal = categoryResults.filter(r => r.status !== 'skipped').length

                return (
                    <div key={category} style={{ marginBottom: spacing.lg }}>
                        <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: spacing.sm,
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                                <span style={{ fontWeight: 600, fontSize: '1rem', color: colors.text }}>
                                    {getCategoryIcon(category)} {category}
                                </span>
                                <Badge
                                    variant={catPassed === catTotal ? 'success' : catPassed > 0 ? 'warning' : 'default'}
                                    size="sm"
                                >
                                    {catPassed}/{catTotal}
                                </Badge>
                            </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs }}>
                            {categoryResults.map(({ rule }) => {
                                const isCompliant = answers[rule.id] === true
                                const isAnswered = answers[rule.id] !== undefined
                                const isExpanded = expandedRules[rule.id]

                                return (
                                    <div
                                        key={rule.id}
                                        style={{
                                            border: `1px solid ${isCompliant ? colors.risk.low : isAnswered ? colors.risk.high : colors.border}`,
                                            borderRadius: borderRadius.md,
                                            backgroundColor: isCompliant
                                                ? `${colors.risk.low}08`
                                                : isAnswered
                                                    ? `${colors.risk.high}08`
                                                    : colors.white,
                                            transition: `all ${transition.fast}`,
                                            overflow: 'hidden',
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: spacing.sm,
                                                padding: spacing.md,
                                                cursor: 'pointer',
                                            }}
                                            onClick={() => handleToggleAnswer(rule.id)}
                                        >
                                            {/* Toggle Switch */}
                                            <div style={{
                                                width: 40,
                                                height: 22,
                                                borderRadius: 11,
                                                backgroundColor: isCompliant ? colors.risk.low : colors.border,
                                                position: 'relative',
                                                cursor: 'pointer',
                                                transition: `background-color ${transition.fast}`,
                                                flexShrink: 0,
                                            }}>
                                                <div style={{
                                                    width: 18,
                                                    height: 18,
                                                    borderRadius: '50%',
                                                    backgroundColor: colors.white,
                                                    position: 'absolute',
                                                    top: 2,
                                                    left: isCompliant ? 20 : 2,
                                                    transition: `left ${transition.fast}`,
                                                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                                                }} />
                                            </div>

                                            {/* Rule Text */}
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{
                                                    fontSize: '0.875rem',
                                                    color: colors.text,
                                                    fontWeight: 500,
                                                    overflowWrap: 'anywhere',
                                                }}>
                                                    {rule.rule}
                                                </div>
                                            </div>

                                            {/* Severity Badge */}
                                            <Badge
                                                variant={rule.severity === 'mandatory' ? 'danger' : 'default'}
                                                size="sm"
                                            >
                                                {rule.severity}
                                            </Badge>

                                            {/* Expand button */}
                                            <button
                                                className="tap-44"
                                                onClick={e => { e.stopPropagation(); handleToggleExpand(rule.id) }}
                                                style={{
                                                    background: 'none',
                                                    border: 'none',
                                                    cursor: 'pointer',
                                                    color: colors.textMuted,
                                                    padding: spacing.xs,
                                                    borderRadius: borderRadius.sm,
                                                    transition: `background-color ${transition.fast}`,
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                }}
                                                title="Show details"
                                            >
                                                {isExpanded ? (
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
                                                ) : (
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                                                )}
                                            </button>
                                        </div>

                                        {/* Expanded details */}
                                        {isExpanded && (
                                            <div style={{
                                                padding: `0 ${spacing.md} ${spacing.md}`,
                                                paddingLeft: `calc(${spacing.md} + 52px)`,
                                                fontSize: '0.8rem',
                                                borderTop: `1px solid ${colors.border}`,
                                                paddingTop: spacing.sm,
                                                overflowWrap: 'anywhere',
                                            }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs }}>
                                                    <div>
                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600, color: colors.textMuted }}>
                                                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent }}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20M4 19.5L4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5z"/></svg>
                                                            Regulation:
                                                        </span>
                                                        {' '}<span style={{ color: colors.text }}>{rule.reference}</span>
                                                    </div>
                                                    <div>
                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600, color: colors.textMuted }}>
                                                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: colors.accent }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
                                                            Guidance:
                                                        </span>
                                                        {' '}<span style={{ color: colors.text }}>{rule.guidance}</span>
                                                    </div>
                                                    {!isCompliant && isAnswered && (
                                                        <div style={{
                                                            marginTop: spacing.xs,
                                                            padding: spacing.sm,
                                                            backgroundColor: `${colors.risk.high}10`,
                                                            borderRadius: borderRadius.sm,
                                                            border: `1px solid ${colors.risk.high}30`,
                                                            color: colors.risk.high,
                                                            fontWeight: 500,
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '6px',
                                                        }}>
                                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                                                            <span>Action Required: This is a {rule.severity} requirement. Please review and address before shipping.</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )
            })}

            {/* Summary Footer */}
            {result.failedRules > 0 && Object.keys(answers).length > 0 && (
                <div style={{
                    marginTop: spacing.xl,
                    padding: spacing.lg,
                    backgroundColor: `${colors.risk.high}08`,
                    border: `1px solid ${colors.risk.high}30`,
                    borderRadius: borderRadius.lg,
                }}>
                    <h3 style={{ margin: 0, marginBottom: spacing.sm, color: colors.risk.high, fontSize: '1rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                        <span>{result.failedRules} Issue{result.failedRules > 1 ? 's' : ''} Found</span>
                    </h3>
                    <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.85rem', color: colors.text }}>
                        {result.results
                            .filter(r => r.status === 'fail' && answers[r.rule.id] === false)
                            .map(r => (
                                <li key={r.rule.id} style={{ marginBottom: spacing.xs }}>
                                    <strong>{r.rule.category}:</strong> {r.rule.rule}
                                    {r.rule.severity === 'mandatory' && (
                                        <span style={{ marginLeft: spacing.xs }}>
                                            <Badge variant="danger" size="sm">mandatory</Badge>
                                        </span>
                                    )}
                                </li>
                            ))}
                    </ul>
                </div>
            )}
        </div>
    )
}

// Stat card helper style
const statCardStyle: React.CSSProperties = {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    border: `1px solid ${colors.border}`,
    textAlign: 'center',
}

function getCategoryIcon(category: string): React.ReactNode {
    const iconStyle = { flexShrink: 0, color: colors.accent }
    switch (category) {
        case 'Language':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        case 'Nutrition':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        case 'Safety':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        case 'Origin':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
        case 'Product-Specific':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M2 20V10l10-8 10 8v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/></svg>
        case 'Religious':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        case 'Environmental':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
        case 'Identification':
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
        default:
            return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={iconStyle}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
    }
}
