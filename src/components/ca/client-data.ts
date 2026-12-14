// Reads for the accountant's client view (06-06). Selects and two read functions only.
// The row mappers are App's own, so the two cannot drift.
import { supabase } from '@/lib/supabase'
import { fetchShipmentLineFigures, type ShipmentLineFigures } from '@/lib/api'
import type { CompanyProfile, CountryCode, Shipment } from '@/types'

// A raw database row, as App has always read it.
type DbRow = any // eslint-disable-line @typescript-eslint/no-explicit-any

export function toShipment(s: DbRow): Shipment {
  return {
    id: s.id,
    name: s.name,
    product: s.product,
    country: s.country,
    date: s.date,
    status: s.status,
    riskScore: s.risk_score,
    hsCode: s.hs_code,
    shipmentValue: s.shipment_value ? parseFloat(s.shipment_value) : undefined,
    valueCurrency: s.value_currency ?? undefined,
    gateStatus: s.gate_status,
    shippingBillNo: s.shipping_bill_no ?? undefined,
    leoDate: s.leo_date ?? undefined,
    egmDate: s.egm_date ?? undefined,
    egmNo: s.egm_no ?? undefined,
    dateSource: s.date_source ?? undefined,
    edpmsClosedOn: s.edpms_closed_on ?? undefined,
    edpmsClosedHow: s.edpms_closed_how ?? undefined,
    edpmsClosureRef: s.edpms_closure_ref ?? undefined,
    sbValueInr: s.sb_value_inr ? parseFloat(s.sb_value_inr) : undefined,
    buyerName: s.buyer_name,
    buyerId: s.buyer_id ?? undefined,
    sanctionsRisk: s.sanctions_risk ?? undefined,
  }
}

/** HS of the highest-value invoice line, and every distinct line HS. */
export function withLineHs(shipments: Shipment[], figures: Map<string, ShipmentLineFigures>): Shipment[] {
  return shipments.map(s => {
    const f = figures.get(s.id)
    return f ? { ...s, hsCode: f.primaryHs ?? s.hsCode, lineHsCodes: f.hsCodes } : s
  })
}

export function toCompanyProfile(c: DbRow): CompanyProfile {
  return {
    name: c.name,
    size: c.size as CompanyProfile['size'],
    tradeRole: c.trade_role ?? undefined,
    iec: c.iec ?? undefined,
    gstin: c.gstin ?? undefined,
    address: c.address ?? undefined,
    city: c.city ?? undefined,
    state: c.state ?? undefined,
    pin: c.pin ?? undefined,
    stateCode: c.state_code ?? undefined,
    portOfLoading: c.port_of_loading ?? undefined,
    // Onboarding saves these; without them the dashboard cannot size a
    // RoDTEP estimate and Settings shows blanks after a reload.
    designation: c.designation ?? undefined,
    whatsapp: c.whatsapp ?? undefined,
    turnoverRange: c.turnover_range ?? undefined,
    yearsExporting: c.years_exporting ?? undefined,
    knownRegulations: c.known_regulations ?? undefined,
    complianceConfidence: c.compliance_confidence ?? undefined,
    pastComplianceIssues: c.past_compliance_issues ?? undefined,
    painPoints: c.pain_points ?? undefined,
  }
}

export interface ClientLink {
  id: string
  client_label: string
  status: string
  client_company_id: string | null
  scope_version: number | null
  can_write: boolean
}

function failed(what: string, error: unknown): never {
  console.error(`client view: ${what} load failed`, error)
  throw new Error(`Couldn't load this client's ${what}.`)
}

/** The accepted link to this client, or null when there is none. */
export async function loadClientLink(clientId: string): Promise<ClientLink | null> {
  const { data, error } = await supabase.rpc('list_ca_links')
  if (error || !data) failed('access', error)
  return (data as ClientLink[]).find(l => l.status === 'accepted' && l.client_company_id === clientId) ?? null
}

export async function loadClientShipments(clientId: string): Promise<Shipment[]> {
  const { data, error } = await supabase
    .from('shipments').select('*').eq('company_id', clientId).order('created_at', { ascending: false })
  if (error || !data) failed('shipments', error)
  const rows = data as DbRow[]
  const figures = await fetchShipmentLineFigures(rows.map(s => ({ id: s.id, date: s.date, leo_date: s.leo_date })))
    .catch(() => new Map<string, ShipmentLineFigures>())
  return withLineHs(rows.map(toShipment), figures)
}

export async function loadClientProfile(clientId: string): Promise<CompanyProfile> {
  const { data, error } = await supabase.from('companies').select('*').eq('id', clientId).single()
  if (error || !data) failed('profile', error)
  return toCompanyProfile(data)
}

/** Markets (R6). Under scope 1 they are not shared and nothing is asked. */
export async function loadClientContext(clientId: string): Promise<{ countries: CountryCode[] }> {
  const { data, error } = await supabase.rpc('ca_client_context', { p_client: clientId })
  if (error) failed('markets', error)
  const row = (data as { selected_countries: string[] | null }[] | null)?.[0]
  return { countries: (row?.selected_countries ?? []) as CountryCode[] }
}
