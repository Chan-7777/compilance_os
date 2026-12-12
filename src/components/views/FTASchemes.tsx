import { useState, useEffect } from 'react'
import { ShipmentToolShell } from '@/components/tools/ShipmentToolShell'
import { ToolPage } from '@/components/tools/ToolPage'
import { PRODUCT_CATEGORIES } from '@/data/products'
import { Banner } from '@/components/ds/Banner'
import { EmptyState } from '@/components/ds/EmptyState'
import { StateLoading } from '@/components/ds/Skeleton'
import { PageShell } from '@/components/ds/PageShell'
import { PageHeader } from '@/components/ds/PageHeader'
import { PAGE_TITLES } from '@/components/page-titles'
import { getFTAMeta, ftaAgeDays, FTA_STALE_AFTER_DAYS, type FTASourceMeta } from '@/data/fta'
import { fetchFTAAgreements, fetchExportSchemes, fetchBatchFTASavings, fetchCountries, fetchIndiaMFNRate, fetchRodtepRateDetailed } from '@/lib/api'
import { localToday, formatDate } from '@/lib/date'
import { plural } from '@/lib/plural'
import type { CountryCode, ProductCode } from '@/types'
import {
  RODTEP_PICK_PRODUCT,
  rodtepLineFor,
  type FTAAgreement,
  type ExportScheme,
  type CountryInfo,
  type RodtepLine,
  type SavingsResult,
} from './FTASchemes.helpers'
import { FTAAgreementsTable, ExportSchemesTable } from './FTAScheduleTables'
import { FTASavingsPanel } from './FTASavingsPanel'

export const FTA_SUBTITLE = 'Trade agreements and Indian government export benefits'

/** The invoice the savings are computed on: its amount in its own currency, and where it came from. */
export interface FTAInvoiceAmount {
  amount: number
  currency: string
  /** "From invoice INV-12" */
  source: string
}

export interface FTASchemesProps {
  /** Null when the shipment has no issued invoice: nothing is computed and the screen says so. */
  invoiceAmount: FTAInvoiceAmount | null
  selectedCountries: CountryCode[]
  selectedProduct?: ProductCode
  selectedHsCode?: string | null
  selectedHsProductName?: string | null
  /** Where agreement data came from, and when it was last confirmed. */
  ftaMeta?: FTASourceMeta
}

export function FTASchemes({ invoiceAmount, selectedCountries, selectedProduct, selectedHsCode, selectedHsProductName, ftaMeta }: FTASchemesProps) {
  const savingsInput = invoiceAmount?.amount ?? null

  // API-fetched data
  const [agreements, setAgreements] = useState<FTAAgreement[]>([])
  const [schemes, setSchemes] = useState<ExportScheme[]>([])
  const [countries, setCountries] = useState<Record<string, CountryInfo>>({})
  const [savingsResults, setSavingsResults] = useState<SavingsResult[]>([])

  // Lookups are keyed by the HS code they answered, so a code change reads as loading, never as the last code's figure.
  const [indiaLookup, setIndiaLookup] = useState<{ hs: string; rate: number | null } | null>(null)
  const [rodtepLookup, setRodtepLookup] = useState<{ hs: string; line: RodtepLine } | null>(null)
  const indiaRate = selectedHsCode && indiaLookup?.hs === selectedHsCode ? indiaLookup.rate : null

  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [savingsLoading, setSavingsLoading] = useState(false)
  const [savingsFailed, setSavingsFailed] = useState(false)
  const [savingsReloadKey, setSavingsReloadKey] = useState(0)

  const retryLoad = () => {
    setLoadFailed(false)
    setLoading(true)
    setReloadKey(k => k + 1)
  }
  const retrySavings = () => {
    setSavingsFailed(false)
    setSavingsReloadKey(k => k + 1)
  }

  // Fetch FTA agreements, export schemes, and countries on mount (and on Retry)
  useEffect(() => {
    let cancelled = false

    Promise.all([fetchFTAAgreements(), fetchExportSchemes(), fetchCountries()])
      .then(([ftaData, schemeData, countryData]) => {
        if (cancelled) return
        setAgreements(ftaData.agreements)
        setSchemes(schemeData.schemes)
        const countryMap: Record<string, CountryInfo> = {}
        for (const c of countryData.countries) {
          countryMap[c.code] = c
        }
        setCountries(countryMap)
      })
      .catch(err => {
        console.error('Failed to load FTA data:', err)
        if (!cancelled) { setLoadFailed(true); setLoading(false) }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [reloadKey])

  // Fetch savings when countries, product, or the invoice amount changes
  useEffect(() => {
    if (selectedCountries.length === 0 || savingsInput === null) {
      setSavingsResults([])
      return
    }

    let cancelled = false
    setSavingsLoading(true)

    fetchBatchFTASavings(selectedCountries, savingsInput, selectedProduct, selectedHsCode ?? undefined)
      .then(data => {
        if (!cancelled) { setSavingsResults(data.results || []); setSavingsFailed(false) }
      })
      .catch(err => {
        console.error('Savings calc failed:', err)
        if (!cancelled) { setSavingsResults([]); setSavingsFailed(true); setSavingsLoading(false) }
      })
      .finally(() => {
        if (!cancelled) setSavingsLoading(false)
      })

    return () => { cancelled = true }
  }, [selectedCountries, selectedProduct, selectedHsCode, savingsInput, savingsReloadKey])

  // Fetch India's own import duty and RoDTEP rate for this HS code
  useEffect(() => {
    if (!selectedHsCode) return
    let cancelled = false
    const today = localToday()
    fetchIndiaMFNRate(selectedHsCode).then(
      rate => { if (!cancelled) setIndiaLookup({ hs: selectedHsCode, rate }) },
      () => { if (!cancelled) setIndiaLookup({ hs: selectedHsCode, rate: null }) },
    )
    fetchRodtepRateDetailed(selectedHsCode).then(
      r => { if (!cancelled) setRodtepLookup({ hs: selectedHsCode, line: rodtepLineFor(r, selectedHsCode, today) }) },
      err => {
        console.error('RoDTEP rate lookup failed:', err)
        if (!cancelled) setRodtepLookup({ hs: selectedHsCode, line: { kind: 'none', text: `No RoDTEP rate on file for HS ${selectedHsCode} (the rate lookup failed)` } })
      },
    )
    return () => { cancelled = true }
  }, [selectedHsCode])

  const header = <PageHeader title={PAGE_TITLES.fta} subtitle={FTA_SUBTITLE} />

  // No market chosen: say so at once, before any loading state.
  if (selectedCountries.length === 0) {
    return (
      <PageShell>
        {header}
        <EmptyState
          title="No markets selected"
          description="Select destination markets to see applicable trade agreements."
        />
      </PageShell>
    )
  }

  // Build agreement map by country code for quick lookup
  const agreementMap: Record<string, FTAAgreement> = {}
  for (const a of agreements) {
    agreementMap[a.country_code] = a
  }

  // A saving counts only where the cited status says an FTA with preferential tariffs is in force,
  // and only for rows with a loaded preferential rate (same rule as the Gate).
  const savingFor = (d: SavingsResult): number | null => {
    const a = agreementMap[d.country]
    return a?.status === 'Active' && a.preferential_tariff ? d.savings : null
  }
  const totalSavings = savingsResults.reduce((s, d) => s + (savingFor(d) ?? 0), 0)
  const rodtepLine: RodtepLine | 'loading' = !selectedHsCode
    ? { kind: 'none', text: RODTEP_PICK_PRODUCT }
    : rodtepLookup?.hs === selectedHsCode ? rodtepLookup.line : 'loading'

  const showBody = !loading && !loadFailed
  const meta = ftaMeta ?? getFTAMeta()
  const age = ftaAgeDays(meta)
  const stale = age !== null && age > FTA_STALE_AFTER_DAYS
  const when = meta.updatedAt ? formatDate(meta.updatedAt) : null
  const sourceText =
    (meta.source === 'database'
      ? `Agreement status from your records${when ? `, as of ${when}` : ''}`
      : 'Agreement status from the built-in table - not loaded from your records') +
    (stale && age !== null ? ` - not confirmed in ${plural(age, 'day')}` : '')

  return (
    <PageShell>
      {header}

      {loading && <StateLoading />}

      {loadFailed && (
        <Banner kind="error" text="Couldn't load trade agreements and export schemes." onRetry={retryLoad} retryLabel="Retry loading" />
      )}

      {showBody && <Banner kind={stale ? 'warn' : 'info'} text={sourceText} />}

      {showBody && savingsFailed && !savingsLoading && savingsResults.length === 0 && (
        <Banner kind="error" text="Couldn't calculate your savings." onRetry={retrySavings} retryLabel="Retry loading" />
      )}

      {showBody && invoiceAmount === null && <Banner kind="info" text="No invoice yet" />}

      {showBody && invoiceAmount !== null && (savingsResults.length > 0 || savingsLoading) && (
        <FTASavingsPanel
          savingsResults={savingsResults}
          savingsLoading={savingsLoading}
          savingsInput={invoiceAmount.amount}
          currency={invoiceAmount.currency}
          amountSource={invoiceAmount.source}
          selectedHsCode={selectedHsCode}
          selectedHsProductName={selectedHsProductName}
          indiaRate={indiaRate}
          rodtepLine={rodtepLine}
          schemes={schemes}
          agreementMap={agreementMap}
          countries={countries}
          savingFor={savingFor}
          totalSavings={totalSavings}
        />
      )}


      {showBody && (
        <>
          <FTAAgreementsTable selectedCountries={selectedCountries} agreements={agreements} countries={countries} />
          <ExportSchemesTable schemes={schemes} />
        </>
      )}
    </PageShell>
  )
}

export interface FTADealsForShipmentProps {
  companyId: string | null
  /** Embedded on a shipment page: open on this shipment, no picker. */
  fixedShipmentId?: string
  onGoShipments?: () => void
  ftaMeta?: FTASourceMeta
}

/**
 * Trade Deals started from a shipment: its destination, product and HS code, and the amount of its
 * issued invoice in that invoice's own currency. Several invoices or HS lines make the person choose.
 */
export function FTADealsForShipment({ companyId, fixedShipmentId, onGoShipments, ftaMeta }: FTADealsForShipmentProps) {
  return (
    <ToolPage title={PAGE_TITLES.fta} subtitle={FTA_SUBTITLE}>
    <ShipmentToolShell companyId={companyId} needs={['amount', 'hs']} fixedShipmentId={fixedShipmentId} onGoShipments={onGoShipments}>
      {(input) => {
        const amount = input.amount?.state === 'ready' ? input.amount.value : null
        const hs = input.hs?.state === 'ready' ? input.hs.value : null
        const productLabel = PRODUCT_CATEGORIES.find((p) => p.id === input.product)?.label ?? input.product
        return (
          <FTASchemes
            ftaMeta={ftaMeta}
            invoiceAmount={amount && {
              amount: amount.amount,
              currency: amount.currency,
              source: amount.invoiceNumber ? `From invoice ${amount.invoiceNumber}` : 'From an issued invoice',
            }}
            selectedCountries={input.destination ? [input.destination as CountryCode] : []}
            selectedProduct={input.product as ProductCode}
            selectedHsCode={hs}
            selectedHsProductName={productLabel}
          />
        )
      }}
    </ShipmentToolShell>
    </ToolPage>
  )
}
