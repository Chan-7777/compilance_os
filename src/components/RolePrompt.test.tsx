import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const db = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn(), select: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ update: (v: unknown) => { db.update(v); return { eq: (c: string, id: string) => { db.eq(c, id); return { select: db.select } } } } }) },
}))

import { RolePrompt } from './RolePrompt'

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))

beforeEach(() => {
  db.update.mockReset(); db.eq.mockReset(); db.select.mockReset()
  db.select.mockResolvedValue({ data: [{ id: 'co-1' }], error: null })
})

describe('RolePrompt (D-14)', () => {
  it('needs an answer: Save is disabled and Escape keeps it open', () => {
    render(<RolePrompt companyId="co-1" holdsCaLinks={false} onSaved={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('preselects CA or CHA for a link holder and saves role and number to the own company', async () => {
    const onSaved = vi.fn()
    render(<RolePrompt companyId="co-1" holdsCaLinks onSaved={onSaved} />)
    expect(screen.getByRole('button', { name: /^CA or CHA/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText(/membership or CHA licence/i), { target: { value: ' 99 ' } })
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('ca'))
    expect(db.update).toHaveBeenCalledWith({ account_role: 'ca', ca_membership_no: '99' })
    expect(db.eq).toHaveBeenCalledWith('id', 'co-1')
  })

  it('an exporter answer writes no number', async () => {
    const onSaved = vi.fn()
    render(<RolePrompt companyId="co-1" holdsCaLinks={false} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: /^Exporter/ }))
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('exporter'))
    expect(db.update).toHaveBeenCalledWith({ account_role: 'exporter' })
  })

  it.each([
    ['an error', () => db.select.mockResolvedValueOnce({ data: null, error: { message: 'x' } })],
    ['no row changed', () => db.select.mockResolvedValueOnce({ data: [], error: null })],
    ['a rejected request', () => db.select.mockRejectedValueOnce(new Error('network'))],
  ])('%s shows the failure with Try again and stays', async (_name, arrange) => {
    arrange()
    const onSaved = vi.fn()
    render(<RolePrompt companyId="co-1" holdsCaLinks={false} onSaved={onSaved} />)
    fireEvent.click(screen.getByRole('button', { name: /^Both/ }))
    save()
    expect(await screen.findByText("Couldn't save your answer.")).toBeInTheDocument()
    expect(onSaved).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('both'))
  })
})
