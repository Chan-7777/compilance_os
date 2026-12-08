import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }))

import { ReadOnlyScope } from '@/components/ds/plan'
import { formatDate } from '@/lib/date'
import type { Review, ReviewItem, SignOff } from '@/lib/ca-review'
import { ReviewStrip } from './ReviewStrip'

const ITEM: ReviewItem = { type: 'invoice', id: 'i1', label: 'invoice INV-0012', shipmentId: 'sh1' }
const NONE: Review = { signoffs: [], comments: [] }
const sign = (over: Partial<SignOff> = {}): SignOff => ({
  id: 's1', ca_company_id: 'f1', ca_display_name: 'Rao & Co', item_type: 'invoice', item_id: 'i1',
  status: 'signed', comment: null, signed_at: '2026-12-01T10:00:00Z', changed_at: null, changed_by_name: null,
  ...over,
})
const onChanged = vi.fn()

function ca(over: Partial<React.ComponentProps<typeof ReviewStrip>> = {}) {
  // The client view's own read-only scope sits around the strip.
  return render(
    <ReadOnlyScope readOnly reason="Read only.">
      <ReviewStrip side="ca" items={[ITEM]} review={NONE} role="owner" firmId="f1" scope={2}
        clientLabel="Acme" onChanged={onChanged} {...over} />
    </ReadOnlyScope>,
  )
}
const exporter = (review: Review, role = 'owner') =>
  render(<ReviewStrip side="exporter" items={[ITEM]} review={review} role={role} onChanged={onChanged} />)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const type = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } })

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ error: null })
  onChanged.mockReset()
})

describe('CA side', () => {
  it('signs off the item and reloads', async () => {
    ca()
    expect(screen.getByText('Review: invoice INV-0012 waits for your sign-off.')).toBeInTheDocument()
    click('Sign off')
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(rpc).toHaveBeenCalledWith('ca_sign_off', { p_item_type: 'invoice', p_item_id: 'i1', p_status: 'signed', p_comment: null })
  })

  it('refuses needs fix without a comment, then sends it', async () => {
    ca()
    click('Needs fix')
    type('   ')
    click('Send needs fix')
    expect(screen.getByText('Add a comment saying what needs fixing.')).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalled()
    type('Wrong HS code')
    click('Send needs fix')
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('ca_sign_off',
      { p_item_type: 'invoice', p_item_id: 'i1', p_status: 'needs_fix', p_comment: 'Wrong HS code' }))
  })

  it('posts a comment on its own thread', async () => {
    ca()
    click('Comment')
    type('Checked')
    click('Post comment')
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_item_comment',
      { p_item_type: 'invoice', p_item_id: 'i1', p_body: 'Checked', p_ca_company: null }))
  })

  it('greys sign-off for a firm viewer, who can still comment', () => {
    ca({ role: 'viewer' })
    expect(screen.getByText("Only the firm's owner or admin can sign off.")).toBeInTheDocument()
    click('Sign off')
    expect(rpc).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Comment' })).not.toHaveAttribute('aria-disabled', 'true')
  })

  it('offers nothing under the old scope', () => {
    ca({ scope: 1 })
    expect(screen.getByText('Review starts when Acme approves wider access.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows the raised sentence, else a fixed one, and keeps the text', async () => {
    rpc.mockResolvedValueOnce({ error: { message: 'Item not found.' } })
      .mockResolvedValueOnce({ error: { message: 'duplicate key xyz' } })
    ca()
    click('Needs fix')
    type('Fix it')
    click('Send needs fix')
    expect(await screen.findByText('Item not found.')).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('Fix it')
    click('Send needs fix')
    expect(await screen.findByText("Couldn't save your sign-off.")).toBeInTheDocument()
    expect(screen.queryByText(/duplicate key/)).toBeNull()
  })
})

describe('exporter side', () => {
  it('shows each firm apart, with a reply to a needs fix', async () => {
    exporter({
      signoffs: [
        sign(),
        sign({ id: 's2', ca_company_id: 'f2', ca_display_name: 'Old Firm', status: 'needs_fix', comment: '<b>bad</b>' }),
      ],
      comments: [],
    })
    expect(screen.getByText(`Signed off by Rao & Co, ${formatDate('2026-12-01')}`)).toBeInTheDocument()
    expect(screen.getByText('Old Firm. Needs fix: <b>bad</b>')).toBeInTheDocument()
    click('Reply to Old Firm')
    type('Fixed now')
    click('Post comment')
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_item_comment',
      { p_item_type: 'invoice', p_item_id: 'i1', p_body: 'Fixed now', p_ca_company: 'f2' }))
  })

  it('says who changed a signed item and keeps the earlier sign-offs', () => {
    exporter({
      signoffs: [
        sign({ changed_at: '2026-12-02T09:00:00Z', changed_by_name: 'Acme Exports' }),
        sign({ id: 's0', status: 'needs_fix', comment: 'first pass', signed_at: '2026-11-01T00:00:00Z' }),
      ],
      comments: [],
    })
    expect(screen.getByText(`Changed since sign-off by Acme Exports, ${formatDate('2026-12-02')}`)).toBeInTheDocument()
    expect(screen.getByText(`Needs fix, ${formatDate('2026-11-01')}: first pass`)).toBeInTheDocument()
  })

  it('gives a viewer no reply, and shows nothing without review data', () => {
    exporter({ signoffs: [sign()], comments: [] }, 'viewer')
    expect(screen.queryByRole('button')).toBeNull()
    const { container } = exporter(NONE)
    expect(container).toBeEmptyDOMElement()
  })
})
