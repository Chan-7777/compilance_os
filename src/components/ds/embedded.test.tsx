import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageShell } from './PageShell'
import { PageHeader } from './PageHeader'
import { EmptyState } from './EmptyState'
import { EmbeddedScope, ScreenHeading, useEmbedded, useScreenHeadingLevel } from './embedded'

function LevelProbe({ level }: { level: 2 | 3 }) {
  return <span data-testid="level">{useScreenHeadingLevel(level)}</span>
}
function EmbeddedProbe() {
  return <span data-testid="embedded">{String(useEmbedded())}</span>
}

describe('embedded scope (04-09, D-05)', () => {
  it('outside a scope PageShell and PageHeader render as before', () => {
    const { container } = render(
      <PageShell>
        <PageHeader title="Trade Deals" />
        <p>body</p>
      </PageShell>,
    )
    expect(container.firstElementChild).toHaveClass('ds-page')
    expect(screen.getByRole('heading', { level: 1, name: 'Trade Deals' })).toBeInTheDocument()
    expect(screen.getByText('body')).toBeInTheDocument()
  })

  it('outside a scope ScreenHeading level 2 is an h2 and level 3 an h3, and the hook returns the same level', () => {
    render(
      <>
        <ScreenHeading level={2}>Two</ScreenHeading>
        <ScreenHeading level={3}>Three</ScreenHeading>
        <LevelProbe level={3} />
        <EmbeddedProbe />
      </>,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Two' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: 'Three' })).toBeInTheDocument()
    expect(screen.getByTestId('level')).toHaveTextContent('3')
    expect(screen.getByTestId('embedded')).toHaveTextContent('false')
  })

  it('inside a scope PageHeader renders nothing, so there is no h1', () => {
    render(
      <EmbeddedScope>
        <PageHeader title="Trade Deals" subtitle="sub" action={<button>Act</button>} />
      </EmbeddedScope>,
    )
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(screen.queryByText('Trade Deals')).toBeNull()
    expect(screen.queryByText('sub')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Act' })).toBeNull()
  })

  it('inside a scope PageShell is a plain container without the page width and padding class', () => {
    const { container } = render(
      <EmbeddedScope>
        <PageShell>
          <p>inside</p>
        </PageShell>
      </EmbeddedScope>,
    )
    const shell = container.firstElementChild as HTMLElement
    expect(shell).not.toHaveClass('ds-page')
    expect(shell).toContainElement(screen.getByText('inside'))
  })

  it('inside a scope headings shift two levels: h2 becomes h4 and h3 becomes h5', () => {
    render(
      <EmbeddedScope>
        <ScreenHeading level={2}>Two</ScreenHeading>
        <ScreenHeading level={3}>Three</ScreenHeading>
        <LevelProbe level={3} />
        <EmbeddedProbe />
      </EmbeddedScope>,
    )
    expect(screen.getByRole('heading', { level: 4, name: 'Two' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 5, name: 'Three' })).toBeInTheDocument()
    expect(screen.getByTestId('level')).toHaveTextContent('5')
    expect(screen.getByTestId('embedded')).toHaveTextContent('true')
  })

  it('ScreenHeading passes id, style and children through', () => {
    render(
      <ScreenHeading level={2} id="x-heading" style={{ margin: 0 }}>
        <em>Styled</em> title
      </ScreenHeading>,
    )
    const h = screen.getByRole('heading', { level: 2 })
    expect(h).toHaveAttribute('id', 'x-heading')
    expect(h.style.margin).toBe('0px')
    expect(h).toHaveTextContent('Styled title')
  })

  it('EmptyState follows the scope: default h2 outside, h4 inside; an explicit level 3 becomes h5', () => {
    const { unmount } = render(<EmptyState title="Nothing" description="d" />)
    expect(screen.getByRole('heading', { level: 2, name: 'Nothing' })).toBeInTheDocument()
    unmount()
    render(
      <EmbeddedScope>
        <EmptyState title="Nothing" description="d" />
        <EmptyState title="Deeper" description="d" headingLevel={3} />
      </EmbeddedScope>,
    )
    expect(screen.getByRole('heading', { level: 4, name: 'Nothing' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 5, name: 'Deeper' })).toBeInTheDocument()
  })
})
