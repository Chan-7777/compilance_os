import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageShell } from './PageShell'
import { PageHeader } from './PageHeader'

describe('PageShell', () => {
  it('renders a ds-page container with its children and no inline width or padding', () => {
    const { container } = render(
      <PageShell>
        <p>inside</p>
      </PageShell>,
    )
    const shell = container.firstElementChild as HTMLElement
    expect(shell.tagName).toBe('DIV')
    expect(shell).toHaveClass('ds-page')
    expect(shell).toContainElement(screen.getByText('inside'))
    expect(shell.style.maxWidth).toBe('')
    expect(shell.style.padding).toBe('')
    expect(shell.getAttribute('style')).toBeNull()
  })
})

describe('PageHeader', () => {
  it('renders exactly one h1 with the title at 24px / 600', () => {
    render(<PageHeader title="BRC / FIRC" />)
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent('BRC / FIRC')
    expect(headings[0].style.fontSize).toBe('24px')
    expect(headings[0].style.fontWeight).toBe('600')
    expect(headings[0].style.lineHeight).toBe('1.2')
  })

  it('renders the subtitle as a muted paragraph after the title block, and none when absent', () => {
    const { rerender, container } = render(
      <PageHeader title="BRC / FIRC" subtitle="Receipts to match against shipments." />,
    )
    const p = screen.getByText('Receipts to match against shipments.')
    expect(p.tagName).toBe('P')
    expect(p).toHaveStyle({ color: '#475569' })
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    rerender(<PageHeader title="BRC / FIRC" />)
    expect(container.querySelector('p')).toBeNull()
  })

  it('puts the action in ds-page-header__action and the badge right after the h1', () => {
    render(
      <PageHeader
        title="BRC / FIRC"
        badge={<span data-testid="badge">Pending</span>}
        action={<button type="button">Add record</button>}
      />,
    )
    const action = screen.getByRole('button', { name: 'Add record' }).parentElement as HTMLElement
    expect(action).toHaveClass('ds-page-header__action')
    expect(action.style.flexShrink).toBe('0')

    const h1 = screen.getByRole('heading', { level: 1 })
    const badge = screen.getByTestId('badge')
    expect(h1.nextElementSibling).toBe(badge)
    expect(h1.parentElement).toBe(badge.parentElement)
  })

  it('renders a 120 character title in full with no truncation styles', () => {
    const title = 'Long exporter title '.repeat(6).slice(0, 120)
    expect(title).toHaveLength(120)
    render(<PageHeader title={title} />)
    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1.textContent).toBe(title)
    expect(h1.style.whiteSpace).not.toBe('nowrap')
    expect(h1.style.textOverflow).toBe('')
    expect(h1.style.overflow).not.toBe('hidden')
    expect(h1.style.overflowWrap).toBe('anywhere')
  })

  it('ends with a 1px solid #E2E8F0 divider and a 24px gap, in a ds-page-header header', () => {
    const { container } = render(<PageHeader title="Anything" />)
    const header = container.querySelector('header') as HTMLElement
    expect(header).toHaveClass('ds-page-header')
    expect(header).toHaveStyle({ borderBottom: '1px solid #E2E8F0' })
    expect(header.style.marginBottom).toBe('24px')
    expect(header.style.paddingBottom).toBe('24px')
    expect(header.style.flexWrap).toBe('wrap')
  })
})
