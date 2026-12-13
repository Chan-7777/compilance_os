// The one-click offer for a typed buyer (COLL-04, D-13, D-14): use the master the name
// already matches, or add it with a country. Nothing is written until the user clicks.

import { useId, useState } from 'react'
import { ds } from '@theme/ds'
import { Banner } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { SelectField } from '@/components/ds/Field'
import { REGULATORY_DB } from '@/data/regulatory-db'
import { findMasterBuyer } from '@/lib/buyer-match'
import { COUNTRY_NAMES } from '@/lib/dgft-annexure-data'
import { addBuyer, buyerToRow, type Buyer } from '@/lib/masters'

export interface BuyerOfferProps {
  companyId: string
  name: string
  masters: readonly Buyer[]
  /** An invoice's buyer country. A market code such as EU is never taken. */
  initialCountry?: string
  /** The master to use: the matched one, or the one just added. */
  onPicked: (buyer: Buyer) => void
}

function startCountry(value: string | undefined): string {
  const text = (value ?? '').trim()
  if (!text || Object.hasOwn(REGULATORY_DB, text.toUpperCase())) return ''
  return COUNTRY_NAMES.find(c => c.toLowerCase() === text.toLowerCase()) ?? text
}

const rowStyle = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: ds.spacing.sm, fontSize: ds.fontSize.body } as const

export function BuyerOffer(props: BuyerOfferProps) {
  // A new name is a new offer: the country and any error start over.
  return <Offer key={props.name.trim()} {...props} />
}

function Offer({ companyId, name, masters, initialCountry, onPicked }: BuyerOfferProps) {
  const id = useId()
  const [adding, setAdding] = useState(false)
  const [country, setCountry] = useState(() => startCountry(initialCountry))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const typed = name.trim()
  if (!typed) return null

  const match = findMasterBuyer(masters, typed)
  if (match) {
    return (
      <div style={rowStyle}>
        <span>{`${match.name} is already in Masters. Use it?`}</span>
        <Button variant="secondary" size="sm" write onClick={() => onPicked(match)}>Use it</Button>
      </div>
    )
  }

  const save = async () => {
    const { row, errors } = buyerToRow({
      name: typed, country, address: '', taxId: '', paymentTerms: '', currency: '', incoterm: '',
    })
    if (errors.length) { setError(errors[0]); return }
    setBusy(true)
    setError(null)
    try {
      onPicked(await addBuyer(companyId, row))
    } catch (e) {
      console.error('Buyer add failed', e)
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'grid', gap: ds.spacing.sm }}>
      <div style={rowStyle}>
        <span>{`Add ${typed} to Masters?`}</span>
        {!adding && <Button variant="secondary" size="sm" write onClick={() => setAdding(true)}>Add to Masters</Button>}
      </div>
      {adding && (
        <div style={{ ...rowStyle, alignItems: 'flex-end' }}>
          <SelectField id={id} label="Buyer country (Masters)" value={country} onChange={e => setCountry(e.target.value)}>
            <option value="">Choose a country</option>
            {country && !COUNTRY_NAMES.includes(country) && <option value={country}>{country}</option>}
            {COUNTRY_NAMES.map(c => <option key={c} value={c}>{c}</option>)}
          </SelectField>
          <Button variant="secondary" size="sm" write loading={busy} disabled={busy || !country} onClick={() => { void save() }}>
            Save buyer
          </Button>
        </div>
      )}
      {error && <Banner kind="error" text={error} />}
    </div>
  )
}
