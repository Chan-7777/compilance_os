import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const db = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), select: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ update: (v: unknown) => { db.update(v); return { eq: (c: string, id: string) => { db.eq(c, id); return { select: db.select } } } } }) },
}))

import { AccountRoleSetting } from './AccountRoleSetting'

const saveButton = () => screen.getByRole('button', { name: 'Save role' })
const pick = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  db.update.mockReset(); db.eq.mockReset(); db.select.mockReset()
  db.select.mockResolvedValue({ data: [{ id: 'co-1' }], error: null })
})

describe('AccountRoleSetting', () => {
  it('shows the saved role and nothing to save until it changes', () => {
    render(<AccountRoleSetting companyId="co-1" role="ca" onSaved={vi.fn()} />)
    expect(screen.getByRole('button', { name: /^CA or CHA/ })).toHaveAttribute('aria-pressed', 'true')
    expect(saveButton()).toBeDisabled()
  })

  it('changes a CA account back to exporter on the own company', async () => {
    const onSaved = vi.fn()
    render(<AccountRoleSetting companyId="co-1" role="ca" onSaved={onSaved} />)
    pick(/^Exporter/)
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('exporter'))
    expect(db.update).toHaveBeenCalledWith({ account_role: 'exporter' })
    expect(db.eq).toHaveBeenCalledWith('id', 'co-1')
  })

  it('writes a typed membership number, and leaves the saved one alone when empty', async () => {
    const { unmount } = render(<AccountRoleSetting companyId="co-1" role="exporter" onSaved={vi.fn()} />)
    pick(/^Both/)
    fireEvent.click(saveButton())
    await waitFor(() => expect(db.update).toHaveBeenCalledWith({ account_role: 'both' }))
    unmount()
    render(<AccountRoleSetting companyId="co-1" role="exporter" onSaved={vi.fn()} />)
    pick(/^CA or CHA/)
    fireEvent.change(screen.getByLabelText(/membership or CHA licence/i), { target: { value: ' 99 ' } })
    fireEvent.click(saveButton())
    await waitFor(() => expect(db.update).toHaveBeenCalledWith({ account_role: 'ca', ca_membership_no: '99' }))
  })

  it('says so when no row changed', async () => {
    db.select.mockResolvedValueOnce({ data: [], error: null })
    const onSaved = vi.fn()
    render(<AccountRoleSetting companyId="co-1" role="ca" onSaved={onSaved} />)
    pick(/^Exporter/)
    fireEvent.click(saveButton())
    expect(await screen.findByText("Couldn't change your role.")).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
  })
})
