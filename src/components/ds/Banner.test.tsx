import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Banner, type BannerKind } from './Banner'
import { SaveStatus } from './SaveStatus'

// Plan 02-03 task 3: the shared Error / notice / Saved / Failed pieces (DS-07).

const KINDS: Record<BannerKind, { role: string; icon: string; bg: string; text: string; border: string }> = {
  error: { role: 'alert', icon: 'lucide-circle-alert', bg: '#FEF2F2', text: '#991B1B', border: '#FECACA' },
  ok: { role: 'status', icon: 'lucide-circle-check', bg: '#F0FDF4', text: '#166534', border: '#BBF7D0' },
  warn: { role: 'status', icon: 'lucide-triangle-alert', bg: '#FFFBEB', text: '#92400E', border: '#FDE68A' },
  info: { role: 'status', icon: 'lucide-info', bg: '#F1F5F9', text: '#334155', border: '#E2E8F0' },
}

describe('ds Banner', () => {
  for (const kind of Object.keys(KINDS) as BannerKind[]) {
    const spec = KINDS[kind]
    it(`kind ${kind}: role ${spec.role}, its icon, text and colours, and no teal`, () => {
      render(<Banner kind={kind} text="Something to read" />)
      const el = screen.getByRole(spec.role)
      expect(el).toHaveTextContent('Something to read')
      const svg = el.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg?.getAttribute('class')).toContain(spec.icon)
      expect(svg?.getAttribute('aria-hidden')).toBe('true')
      expect(svg?.getAttribute('width')).toBe('16')
      expect(el).toHaveStyle({ backgroundColor: spec.bg, color: spec.text })
      expect(el.style.border).toContain('1px solid')
      expect(el).toHaveStyle({ borderColor: spec.border })
      expect(el.outerHTML.toLowerCase()).not.toContain('0f766e')
      expect(el.outerHTML.toLowerCase()).not.toContain('rgb(15, 118, 110)')
    })
  }

  it('keeps a line break in the text', () => {
    render(<Banner kind="info" text={'line one\nline two'} />)
    const text = screen.getByText(/line one/)
    expect(text).toHaveStyle({ whiteSpace: 'pre-line' })
  })

  it('shows no button without onRetry', () => {
    render(<Banner kind="error" text="Failed" />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('with onRetry shows one secondary button named exactly Retry with a RotateCw icon, one click calls once', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<Banner kind="error" text="Failed" onRetry={onRetry} />)
    const btn = screen.getByRole('button', { name: 'Retry' })
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(btn.getAttribute('data-variant')).toBe('secondary')
    expect(btn.querySelector('svg')?.getAttribute('class')).toContain('lucide-rotate-cw')
    await user.click(btn)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('names the button from retryLabel', () => {
    render(<Banner kind="error" text="Failed" onRetry={() => {}} retryLabel="Retry loading" />)
    expect(screen.getByRole('button', { name: 'Retry loading' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('prints only the text it is given', () => {
    render(<Banner kind="error" text="We could not load this." />)
    expect(screen.getByRole('alert').textContent).toBe('We could not load this.')
  })
})

describe('SaveStatus', () => {
  it('idle renders nothing', () => {
    const { container } = render(<SaveStatus state="idle" />)
    expect(container.firstChild).toBeNull()
  })

  it('saving shows a spinner and "Saving…" in a status region', () => {
    const { container } = render(<SaveStatus state="saving" />)
    const el = screen.getByRole('status')
    expect(el).toHaveTextContent('Saving…')
    expect(container.querySelector('.ds-spin')).not.toBeNull()
  })

  it('saved shows "Saved" in dark green in a status region with a check icon', () => {
    render(<SaveStatus state="saved" />)
    const el = screen.getByRole('status')
    expect(el).toHaveTextContent('Saved')
    expect(el).toHaveStyle({ color: '#166534' })
    expect(el.querySelector('svg')?.getAttribute('class')).toContain('lucide-circle-check')
  })

  it('failed with onRetry says what happened and gives the next step', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<SaveStatus state="failed" onRetry={onRetry} />)
    const el = screen.getByRole('alert')
    expect(el).toHaveTextContent("Couldn't save -")
    expect(el.querySelector('svg')?.getAttribute('class')).toContain('lucide-circle-alert')
    const btn = screen.getByRole('button', { name: 'Retry saving' })
    await user.click(btn)
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('failed without onRetry says "Couldn\'t save." and has no button', () => {
    render(<SaveStatus state="failed" />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save.")
    expect(screen.queryByRole('button')).toBeNull()
  })
})
