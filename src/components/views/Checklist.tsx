// ============================================================================
// Checklist View - Compliance checklist with progress tracking
// ============================================================================

import { useState, useRef, useEffect } from 'react'
import { Badge } from '@/components/ds/Badge'
import { Button } from '@/components/ds/Button'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { ProgressBar } from '@/components/ds/ProgressBar'
import { PAGE_TITLES } from '@/components/page-titles'
import { ds } from '@theme/ds'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { EmptyState } from '@/components/ds/EmptyState'
import { CountryChip } from '@/components/ds/Chip'
import { Toast } from '@/components/Toast'
import { useToast } from '@/hooks/useToast'
import { useComplianceAI } from '@/hooks/useComplianceAI'
import { getHSProduct, searchHSProducts } from '@/data/hs-product-db'
import { Banner } from '@/components/ds/Banner'
import { CREDIT_PRICING } from '../../../supabase/functions/_shared/plans'
import { CreditRefusalError, newRequestKey } from '@/lib/credits'
import { fetchHSLookup, generateChecklistPDF } from '@/lib/api'
import type { HSLookupResult } from '@/lib/api'
import type { ChecklistItem, ChecklistPhase, CountryCode } from '@/types'
import { useWriteLock } from '@/components/ds/read-only-context'

// Phases in the order a shipment meets them (ChecklistPhase order). Items whose
// phase is not one of these still show, in a trailing "Other" group.
const PHASE_ORDER: Array<{ phase: ChecklistPhase; label: string }> = [
  { phase: 'immediate', label: 'Immediate' },
  { phase: 'one-time', label: 'One-time' },
  { phase: 'pre-production', label: 'Pre-production' },
  { phase: 'pre-shipment', label: 'Pre-shipment' },
  { phase: 'per-shipment', label: 'Per-shipment' },
  { phase: 'annual', label: 'Annual' },
  { phase: 'quarterly', label: 'Quarterly' },
]
const OTHER_PHASE_LABEL = 'Other'

export interface ChecklistProps {
  selectedProduct: string
  selectedCountries: CountryCode[]
  selectedHsCode?: string | null
  checklist: ChecklistItem[]
  checkedItems: Record<string, boolean>
  onToggleItem: (id: string | number) => void
  onUpdateHsProduct?: (hsCode: string | undefined, hsName: string | undefined) => void
  /** Opens Settings. When omitted the empty state shows no action. */
  onOpenSettings?: () => void
  /**
   * Asks the AI for items for an HS code that is not in the local database. Costs
   * credits, so it runs only from the Generate checklist button (D-19). It throws
   * an Error whose message is shown to the user.
   */
  onGenerateAi?: (requestKey: string) => Promise<void>
  /** True once items were generated for this HS code and market. */
  aiGenerated?: boolean
}

export function Checklist({
  selectedProduct,
  selectedCountries,
  selectedHsCode,
  checklist,
  checkedItems,
  onToggleItem,
  onUpdateHsProduct,
  onOpenSettings,
  onGenerateAi,
  aiGenerated = false,
}: ChecklistProps) {
  const writeLocked = useWriteLock()
  const [activeTab, setActiveTab] = useState(0)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  // One key per generate action: a retry after a dropped connection reuses it, so
  // it is never charged twice. A refusal made no charge, so the next press is new.
  const generateKeyRef = useRef<string | null>(null)
  const generateFor = useRef<string | null>(null)
  const [view, setView] = useState<'open' | 'all'>('open')
  const [pdfLoading, setPdfLoading] = useState(false)
  const { toasts, removeToast, success } = useToast()
  const { states: aiStates, explainItem } = useComplianceAI()

  // Inline product switcher
  const [searchOpen, setSearchOpen] = useState(false)
  const [hsQuery, setHsQuery] = useState('')
  const [hsResults, setHsResults] = useState<HSLookupResult[]>([])
  const [hsLoading, setHsLoading] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (searchOpen) setTimeout(() => inputRef.current?.focus(), 50)
  }, [searchOpen])

  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current) }, [])

  const handleHsQuery = (q: string) => {
    setHsQuery(q)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (q.trim().length < 2) { setHsResults([]); setHsLoading(false); return }

    const local = searchHSProducts(q).map(p => ({
      hsCode: p.hsCode, name: p.name, confidence: 'high' as const, reason: '', source: 'local' as const,
    }))
    setHsResults(local)
    setHsLoading(true)
    debounceRef.current = setTimeout(async () => {
      const api = await fetchHSLookup(q)
      const existing = new Set(local.map(r => r.hsCode))
      setHsResults([...api, ...local.filter(r => !existing.has(r.hsCode))].slice(0, 8))
      setHsLoading(false)
    }, 600)
  }

  const handlePickProduct = (r: HSLookupResult) => {
    onUpdateHsProduct?.(r.hsCode, r.name)
    setSearchOpen(false)
    setHsQuery('')
    setHsResults([])
    success(`Checklist updated for ${r.name}`)
  }

  const handleToggle = (itemId: string | number) => {
    const isCurrentlyChecked = checkedItems[String(itemId)]
    onToggleItem(itemId)

    if (!isCurrentlyChecked) {
      const item = checklist.find(i => i.id === itemId)
      success(`${item?.item || 'Item'} completed!`)
    }
  }

  // Group items by category
  const categories = [...new Set(checklist.map(item => item.category))]

  // Calculate progress
  const completedCount = checklist.filter(item => checkedItems[String(item.id)]).length
  const progress = checklist.length > 0 ? Math.round((completedCount / checklist.length) * 100) : 0

  // Open view: unticked items only. All view: every item.
  const openCount = checklist.length - completedCount
  const displayedChecklist = view === 'all' ? checklist : checklist.filter(item => !checkedItems[String(item.id)])

  // One group per phase, in PHASE_ORDER; items keep the generator's order.
  const phaseGroups = (() => {
    const known = new Set<string>(PHASE_ORDER.map(p => p.phase))
    const groups: Array<{ key: string; label: string; items: ChecklistItem[] }> = PHASE_ORDER.map(({ phase, label }) => ({
      key: phase,
      label,
      items: displayedChecklist.filter(item => item.phase?.toLowerCase() === phase),
    }))
    groups.push({
      key: 'other',
      label: OTHER_PHASE_LABEL,
      items: displayedChecklist.filter(item => !known.has(item.phase?.toLowerCase())),
    })
    return groups.filter(g => g.items.length > 0)
  })()

  const pillStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: ds.spacing.xs,
    minHeight: ds.layout.control.sm,
    padding: `0 ${ds.spacing.sm}`,
    backgroundColor: ds.colors.surface,
    border: `1px solid ${ds.colors.inputBorder}`,
    borderRadius: ds.radius.base,
    fontFamily: 'inherit',
    fontSize: ds.fontSize.body,
    color: ds.colors.text,
  }

  const phaseTitleStyle: React.CSSProperties = {
    fontSize: ds.fontSize.heading,
    fontWeight: ds.fontWeight.strong,
    margin: `0 0 ${ds.spacing.md}`,
    color: ds.colors.text,
    paddingBottom: ds.spacing.xs,
    borderBottom: `1px solid ${ds.colors.divider}`,
  }

  const categoryTitleStyle: React.CSSProperties = {
    fontSize: ds.fontSize.body,
    fontWeight: ds.fontWeight.strong,
    color: ds.colors.text,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ds.spacing.sm,
    marginBottom: ds.spacing.sm,
  }

  const itemStyle = (checked: boolean, priority: ChecklistItem['priority']): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: ds.spacing.sm,
    minHeight: ds.layout.rowMin,
    padding: ds.spacing.sm,
    backgroundColor: checked ? ds.colors.status.done.banner : ds.colors.surface,
    border: `1px solid ${checked ? ds.colors.status.done.border : ds.colors.divider}`,
    borderRadius: ds.radius.base,
    cursor: 'pointer',
    ...(priority === 'critical' && !checked && { borderLeft: `3px solid ${ds.colors.status.breach.mark}` }),
    ...(priority === 'high' && !checked && { borderLeft: `3px solid ${ds.colors.status.needs.mark}` }),
  })

  const getPriorityVariant = (priority: ChecklistItem['priority']) => {
    switch (priority) {
      case 'critical':
        return 'danger' as const
      case 'high':
        return 'warning' as const
      default:
        return 'neutral' as const
    }
  }

  const aiCost = CREDIT_PRICING.cost.ai_check
  const needsAi = Boolean(selectedHsCode) && !getHSProduct(selectedHsCode as string) && Boolean(onGenerateAi) && !aiGenerated
  const handleGenerate = async () => {
    if (!onGenerateAi || generating) return
    const scope = `${selectedHsCode}|${selectedCountries.join(',')}`
    if (generateFor.current !== scope || !generateKeyRef.current) {
      generateFor.current = scope
      generateKeyRef.current = newRequestKey()
    }
    setGenerating(true)
    setGenerateError(null)
    try {
      await onGenerateAi(generateKeyRef.current)
      generateKeyRef.current = null
    } catch (e) {
      if (e instanceof CreditRefusalError) generateKeyRef.current = null
      setGenerateError(e instanceof Error && e.message ? e.message : 'Could not generate the checklist. Try again.')
    } finally {
      setGenerating(false)
    }
  }
  const generatePanel = needsAi ? (
    <div style={{ marginBottom: ds.spacing.md }}>
      {generateError && <Banner kind="error" text={generateError} />}
      <p style={{ margin: `0 0 ${ds.spacing.sm}`, color: ds.colors.textMuted, fontSize: ds.fontSize.body }}>
        This HS code is not in our database. Generate extra checklist items for it with AI.
      </p>
      <Button write variant="secondary" size="sm" onClick={() => { void handleGenerate() }} disabled={generating}>
        {generating ? 'Generating...' : `Generate checklist (${aiCost} credit${aiCost === 1 ? '' : 's'})`}
      </Button>
    </div>
  ) : null

  if (checklist.length === 0) {
    return (
      <PageShell>
        <PageHeader title={PAGE_TITLES.checklist} />
        {generatePanel}
        <EmptyState
          title="No checklist items yet"
          description="Your compliance checklist will appear here based on your selected markets and products. Start by configuring your target markets in Settings."
          actionLabel={onOpenSettings ? 'Go to Settings' : undefined}
          onAction={onOpenSettings}
        />
      </PageShell>
    )
  }

  const handleMarkCategory = (category: string, checked: boolean, groupItems: ChecklistItem[]) => {
    const categoryItems = groupItems.filter(item => item.category === category)
    categoryItems.forEach(item => {
      const isCurrentlyChecked = !!checkedItems[String(item.id)]
      if (isCurrentlyChecked !== checked) {
        onToggleItem(item.id)
      }
    })
    success(checked ? `Marked all ${category} items complete` : `Reset all ${category} items`)
  }

  const handleGenerateDocPack = async () => {
    setPdfLoading(true)
    try {
      await generateChecklistPDF(selectedProduct, selectedCountries, checklist, checkedItems)
    } finally {
      setPdfLoading(false)
    }
  }

  const handleExportChecklist = () => {
    const lines = categories.map(category => {
      const categoryItems = checklist.filter(item => item.category === category)
      const itemLines = categoryItems.map(item => {
        const checked = checkedItems[String(item.id)] ? '[x]' : '[ ]'
        return `  ${checked} [${item.priority}] ${item.item} (${item.phase})`
      })
      return `${category}:\n${itemLines.join('\n')}`
    })
    const text = `Compliance Checklist - ${selectedProduct}\nProgress: ${completedCount}/${checklist.length} (${progress}%)\n\n${lines.join('\n\n')}`
    navigator.clipboard.writeText(text).then(() => {
      success('Checklist copied to clipboard!')
    })
  }

  const renderChecklist = () => {
    const toggleButton = (target: 'open' | 'all', label: string) => (
      <Button variant={view === target ? 'primary' : 'secondary'} size="sm" aria-pressed={view === target} onClick={() => setView(target)}>
        {label}
      </Button>
    )
    const allDone = openCount === 0 && checklist.length > 0
    return (
      <>
        {/* View switch: open (unticked) items or all items */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: ds.spacing.sm,
          flexWrap: 'wrap',
          padding: `${ds.spacing.sm} ${ds.spacing.md}`,
          backgroundColor: ds.colors.surfaceMuted,
          borderRadius: ds.radius.base,
          border: `1px solid ${ds.colors.divider}`,
          marginBottom: ds.spacing.md,
          fontSize: ds.fontSize.body,
        }}>
          <span style={{ color: ds.colors.text }}>
            {view === 'open'
              ? (allDone
                ? `All ${checklist.length} items are done.`
                : `${openCount} open of ${checklist.length}`)
              : `Showing all ${checklist.length} items.`}
          </span>
          <span style={{ display: 'inline-flex', gap: ds.spacing.xs }}>
            {toggleButton('open', 'Open items')}
            {toggleButton('all', 'All items')}
          </span>
        </div>

        {phaseGroups.map(group => {
          const displayCategories = [...new Set(group.items.map(item => item.category))]
          return (
            <section key={group.key} data-testid="phase-group" style={{ marginBottom: ds.spacing.xl }}>
              <h3 style={phaseTitleStyle}>{group.label}</h3>
              {displayCategories.map(category => {
                const categoryItems = group.items.filter(item => item.category === category)
                const categoryComplete = categoryItems.filter(item => checkedItems[String(item.id)]).length
                const allComplete = categoryComplete === categoryItems.length

                return (
                  <div key={category} style={{ marginBottom: ds.spacing.lg }}>
                    <div style={categoryTitleStyle}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm }}>
                        <span>{category}</span>
                        <Badge variant={allComplete ? 'success' : 'neutral'}>
                          {categoryComplete}/{categoryItems.length}
                        </Badge>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        write
                        onClick={() => handleMarkCategory(category, !allComplete, group.items)}
                      >
                        {allComplete ? 'Reset All' : 'Mark All'}
                      </Button>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: ds.spacing.xs }}>
                      {categoryItems.map(item => {
                        const isChecked = !!checkedItems[String(item.id)]
                        const aiState = aiStates[String(item.id)]
                        return (
                          <div key={item.id}>
                            <label style={itemStyle(isChecked, item.priority)} onClick={e => e.stopPropagation()}>
                              <input disabled={writeLocked}
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggle(item.id)}
                                style={{ width: 18, height: 18, accentColor: ds.colors.accent, cursor: 'pointer' }}
                                aria-label={item.item}
                              />
                              <span style={{
                                flex: 1,
                                minWidth: 0,
                                textDecoration: isChecked ? 'line-through' : 'none',
                                color: isChecked ? ds.colors.textMuted : ds.colors.text,
                              }}>{item.item}</span>
                              <Badge variant={getPriorityVariant(item.priority)}>{item.priority}</Badge>
                              <Badge variant="neutral">{item.phase}</Badge>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Explain this requirement"
                                title="Explain this requirement"
                                onClick={e => {
                                  e.preventDefault()
                                  explainItem(item.id, item.item, {
                                    hsCode: selectedHsCode,
                                    product: selectedProduct,
                                    countries: selectedCountries,
                                  })
                                }}
                              >
                                ?
                              </Button>
                            </label>
                            {aiState && (
                              <div style={{
                                padding: `${ds.spacing.sm} ${ds.spacing.md}`,
                                backgroundColor: ds.colors.surfaceMuted,
                                border: `1px solid ${ds.colors.divider}`,
                                borderTop: 'none',
                                borderRadius: `0 0 ${ds.radius.base} ${ds.radius.base}`,
                                fontSize: ds.fontSize.body,
                                color: ds.colors.text,
                                lineHeight: ds.lineHeight.body,
                              }}>
                                {aiState.loading ? (
                                  <span style={{ color: ds.colors.textMuted }}>Asking Claude…</span>
                                ) : aiState.error ? (
                                  <span style={{ color: ds.colors.status.breach.text }}>{aiState.error}</span>
                                ) : (
                                  <span style={{ whiteSpace: 'pre-wrap' as const }}>{aiState.answer}</span>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </section>
          )
        })}
      </>
    )
  }

  return (
    <PageShell>
      <PageHeader
        title={PAGE_TITLES.checklist}
        action={
          <Button variant="primary" size="md" loading={pdfLoading} onClick={handleGenerateDocPack} disabled={pdfLoading || checklist.length === 0}>
            {pdfLoading ? 'Generating…' : 'Generate Doc Pack'}
          </Button>
        }
      />

      {/* Product and market context */}
      <div style={{ display: 'flex', alignItems: 'center', gap: ds.spacing.sm, flexWrap: 'wrap', marginBottom: ds.spacing.md }}>
        <button disabled={writeLocked}
          type="button"
          onClick={() => setSearchOpen(o => !o)}
          aria-expanded={searchOpen}
          style={pillStyle}
        >
          <span>{selectedProduct}</span>
          <span aria-hidden="true">{searchOpen ? '▴' : '▾'}</span>
        </button>
        {selectedCountries.map(c => (
          <span key={c} style={{ ...pillStyle, minHeight: 'auto', padding: `2px ${ds.spacing.sm}`, color: ds.colors.textMuted, borderColor: ds.colors.divider }}>
            <CountryChip code={c} /> {c}
          </span>
        ))}
        <Button variant="secondary" size="sm" onClick={handleExportChecklist}>
          Copy to Clipboard
        </Button>
      </div>

      {generatePanel}

      {/* Inline product search dropdown */}
      {searchOpen && onUpdateHsProduct && (
        <div style={{ marginBottom: ds.spacing.md, position: 'relative', maxWidth: 420 }}>
          <input disabled={writeLocked}
            ref={inputRef}
            type="text"
            value={hsQuery}
            onChange={e => handleHsQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') { setSearchOpen(false); setHsQuery(''); setHsResults([]) } }}
            onBlur={() => setTimeout(() => setSearchOpen(false), 300)}
            placeholder="Search product or HS code…"
            aria-label="Search product or HS code"
            style={{
              width: '100%', minHeight: ds.layout.control.md, padding: `0 ${ds.spacing.sm}`,
              border: `1px solid ${ds.colors.inputBorder}`, borderRadius: ds.radius.base,
              fontSize: ds.fontSize.body, fontFamily: 'inherit', boxSizing: 'border-box' as const,
              color: ds.colors.text, backgroundColor: ds.colors.surface,
            }}
          />
          {(hsResults.length > 0 || hsLoading || (hsQuery.trim().length >= 2 && !hsLoading)) && (
            <div style={{
              position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
              border: `1px solid ${ds.colors.divider}`, borderRadius: ds.radius.base,
              backgroundColor: ds.colors.surface, boxShadow: ds.shadow.overlay,
              maxHeight: 220, overflowY: 'auto' as const,
            }}>
              {hsLoading && (
                <div style={{ padding: `${ds.spacing.xs} ${ds.spacing.md}`, fontSize: ds.fontSize.caption, color: ds.colors.textMuted, backgroundColor: ds.colors.surfaceMuted }}>
                  Searching…
                </div>
              )}
              {!hsLoading && hsResults.length === 0 && (
                <div style={{ padding: `${ds.spacing.sm} ${ds.spacing.md}`, fontSize: ds.fontSize.body, color: ds.colors.textMuted }}>
                  No results — try a different name or HS code
                </div>
              )}
              {hsResults.map(r => (
                <button disabled={writeLocked}
                  key={r.hsCode}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handlePickProduct(r)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: ds.spacing.sm, width: '100%',
                    minHeight: ds.layout.rowMin,
                    padding: `${ds.spacing.sm} ${ds.spacing.md}`, border: 'none',
                    borderBottom: `1px solid ${ds.colors.divider}`, background: 'none',
                    cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' as const,
                  }}
                >
                  <span style={{ fontFamily: ds.fontFamily.code, fontSize: ds.fontSize.caption, color: ds.colors.text, backgroundColor: ds.colors.surfaceMuted, padding: '2px 6px', borderRadius: ds.radius.base, whiteSpace: 'nowrap' as const }}>
                    {r.hsCode}
                  </span>
                  <span style={{ fontSize: ds.fontSize.body, color: ds.colors.text, flex: 1 }}>{r.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Progress */}
      <div style={{ marginBottom: ds.spacing.lg }}>
        <ProgressBar label={`${completedCount} of ${checklist.length} items completed`} percent={progress} />
        {progress === 100 && (
          <div style={{ marginTop: ds.spacing.xs }}><Badge variant="success">Complete</Badge></div>
        )}
      </div>

      {/* Country Tabs (if multiple countries) */}
      {selectedCountries.length > 1 ? (
        <Tabs index={activeTab} onChange={setActiveTab}>
          <TabList>
            {selectedCountries.map(country => (
              <Tab key={country}>
                <CountryChip code={country} /> {country}
              </Tab>
            ))}
          </TabList>
          <TabPanels>
            {selectedCountries.map(country => (
              <TabPanel key={country}>{renderChecklist()}</TabPanel>
            ))}
          </TabPanels>
        </Tabs>
      ) : (
        renderChecklist()
      )}

      {/* Toast Notifications */}
      {toasts.map(toast => (
        <Toast
          key={toast.id}
          message={toast.message}
          type={toast.type}
          onClose={() => removeToast(toast.id)}
        />
      ))}
    </PageShell>
  )
}
