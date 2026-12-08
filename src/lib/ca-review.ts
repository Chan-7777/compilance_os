// Review and sign-off (06-08, CA-06): the reads, the two writes (database
// functions of migration 20261207000003) and the rules that turn rows into a
// state. The database decides who may sign or comment; these only describe it.
import { supabase } from '@/lib/supabase'

export type ItemType = 'invoice' | 'igst' | 'brc' | 'rodtep' | 'checklist'

export interface ReviewItem {
  type: ItemType
  id: string
  label: string
  shipmentId: string | null
}

export interface SignOff {
  id: string
  ca_company_id: string
  ca_display_name: string | null
  item_type: ItemType
  item_id: string
  status: 'signed' | 'needs_fix'
  comment: string | null
  signed_at: string
  changed_at: string | null
  changed_by_name: string | null
}

export interface ItemComment {
  id: string
  ca_company_id: string
  item_type: ItemType
  item_id: string
  body: string
  author_company_id: string
  author_name: string | null
  created_at: string
}

export interface Review {
  signoffs: SignOff[]
  comments: ItemComment[]
}

export type ReviewState = 'to_sign_off' | 'signed' | 'changed' | 'needs_fix'

export const NO_REVIEW: Review = { signoffs: [], comments: [] }
export const REVIEW_LOAD_ERROR = "Couldn't load review."
export const SIGN_FAILED = "Couldn't save your sign-off."
export const COMMENT_FAILED = "Couldn't post your comment."
export const FIX_NEEDS_COMMENT = 'Add a comment saying what needs fixing.'

/** The sentences the functions raise for the user; anything else is not shown. */
const RAISED = new Set(['Item not found.', 'Only a firm owner or admin can sign off.', FIX_NEEDS_COMMENT])

export async function loadReview(companyId: string): Promise<Review> {
  const [signoffs, comments] = await Promise.all([
    supabase.from('ca_signoffs').select('*').eq('client_company_id', companyId).order('signed_at', { ascending: false }),
    supabase.from('ca_comments').select('*').eq('client_company_id', companyId).order('created_at'),
  ])
  if (signoffs.error || comments.error) {
    console.error('review load failed', signoffs.error ?? comments.error)
    throw new Error(REVIEW_LOAD_ERROR)
  }
  return { signoffs: (signoffs.data ?? []) as SignOff[], comments: (comments.data ?? []) as ItemComment[] }
}

async function call(name: string, args: Record<string, unknown>, fallback: string): Promise<void> {
  const { error } = await supabase.rpc(name, args)
  if (!error) return
  console.error(`${name} failed`, error)
  throw new Error(RAISED.has(error.message) ? error.message : fallback)
}

export function signOff(item: ReviewItem, status: SignOff['status'], comment: string | null = null): Promise<void> {
  return call('ca_sign_off', { p_item_type: item.type, p_item_id: item.id, p_status: status, p_comment: comment }, SIGN_FAILED)
}

/** firmId names the thread for a client's reply; a firm always writes on its own. */
export function addComment(item: ReviewItem, body: string, firmId: string | null = null): Promise<void> {
  return call('add_item_comment', { p_item_type: item.type, p_item_id: item.id, p_body: body, p_ca_company: firmId }, COMMENT_FAILED)
}

export interface ReviewSources {
  shipments?: { id: string; shippingBillNo?: string | null }[]
  invoices?: { id: string; status: string; invoiceNumber?: string | null; shipmentId?: string | null }[]
  igst?: { id: string; shipment_id: string | null; shipping_bill_no: string | null }[]
  brc?: { id: string; shipment_id: string | null; document_type: string; document_no: string | null }[]
  checklist?: { id: string; country_code: string }[]
}

const named = (word: string, no: string | null | undefined) => (no ? `${word} ${no}` : word)

/** What can be reviewed (Q2): issued invoices, claims, bank records, billed shipments, checklists. */
export function reviewItems({ shipments = [], invoices = [], igst = [], brc = [], checklist = [] }: ReviewSources): ReviewItem[] {
  return [
    ...invoices.filter(i => i.status === 'issued').map((i): ReviewItem => (
      { type: 'invoice', id: i.id, label: named('invoice', i.invoiceNumber), shipmentId: i.shipmentId ?? null })),
    ...igst.map((r): ReviewItem => (
      { type: 'igst', id: r.id, label: named('IGST claim', r.shipping_bill_no), shipmentId: r.shipment_id })),
    ...brc.map((r): ReviewItem => (
      { type: 'brc', id: r.id, label: named(r.document_type.toUpperCase(), r.document_no), shipmentId: r.shipment_id })),
    ...shipments.filter(s => s.shippingBillNo).map((s): ReviewItem => (
      { type: 'rodtep', id: s.id, label: named('RoDTEP claim', s.shippingBillNo), shipmentId: s.id })),
    ...checklist.map((c): ReviewItem => (
      { type: 'checklist', id: c.id, label: `checklist for ${c.country_code}`, shipmentId: null })),
  ]
}

/** One firm's sign-offs of one item, newest first. */
export function itemSignoffs(item: ReviewItem, signoffs: SignOff[], firmId: string): SignOff[] {
  return signoffs
    .filter(s => s.item_type === item.type && s.item_id === item.id && s.ca_company_id === firmId)
    .sort((a, b) => b.signed_at.localeCompare(a.signed_at))
}

export function reviewState(item: ReviewItem, signoffs: SignOff[], firmId: string): ReviewState {
  const latest = itemSignoffs(item, signoffs, firmId)[0]
  if (!latest) return 'to_sign_off'
  if (latest.changed_at) return 'changed'
  return latest.status === 'signed' ? 'signed' : 'needs_fix'
}

/** R9: everything without a current signature from this firm. */
export function toSignOff(items: ReviewItem[], signoffs: SignOff[], firmId: string): ReviewItem[] {
  return items.filter(i => reviewState(i, signoffs, firmId) !== 'signed')
}

/** Whether anything was ever signed or said about the item. */
export function hasReview(item: ReviewItem, review: Review): boolean {
  const same = (r: { item_type: ItemType; item_id: string }) => r.item_type === item.type && r.item_id === item.id
  return review.signoffs.some(same) || review.comments.some(same)
}

export interface ReviewData { review: Review; items: ReviewItem[] }

async function rows<T>(table: string, columns: string, companyId: string): Promise<T[]> {
  const { data, error } = await supabase.from(table).select(columns).eq('company_id', companyId)
  if (error) {
    console.error(`review: ${table} load failed`, error)
    throw new Error(REVIEW_LOAD_ERROR)
  }
  return (data ?? []) as T[]
}

type Of<K extends keyof ReviewSources> = NonNullable<ReviewSources[K]>[number]

async function loadItems(companyId: string): Promise<ReviewItem[]> {
  const [shipments, invoices, igst, brc, checklist] = await Promise.all([
    rows<{ id: string; shipping_bill_no: string | null }>('shipments', 'id, shipping_bill_no', companyId),
    rows<{ id: string; status: string; invoice_number: string | null; shipment_id: string | null }>(
      'invoices', 'id, status, invoice_number, shipment_id', companyId),
    rows<Of<'igst'>>('igst_claims', 'id, shipment_id, shipping_bill_no', companyId),
    rows<Of<'brc'>>('brc_firc_records', 'id, shipment_id, document_type, document_no', companyId),
    rows<Of<'checklist'>>('checklist_progress', 'id, country_code', companyId),
  ])
  return reviewItems({
    shipments: shipments.map(s => ({ id: s.id, shippingBillNo: s.shipping_bill_no })),
    invoices: invoices.map(i => ({ id: i.id, status: i.status, invoiceNumber: i.invoice_number, shipmentId: i.shipment_id })),
    igst, brc, checklist,
  })
}

/** The rows and the items they are about. An exporter nobody reviewed reads no items. */
export async function loadReviewData(companyId: string, side: 'ca' | 'exporter'): Promise<ReviewData> {
  const review = await loadReview(companyId)
  if (side === 'exporter' && !review.signoffs.length && !review.comments.length) return { review, items: [] }
  return { review, items: await loadItems(companyId) }
}
