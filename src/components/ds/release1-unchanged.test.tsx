import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Banner } from '../Banner'
import { PageHeader } from '../PageHeader'
import { EmptyState } from '../EmptyState'
import { Button, type ButtonVariant } from '../Button'
import { Badge, type BadgeVariant } from '../Badge'
import { Card } from '../Card'

// Plan 02-09 task 3 (UI-SPEC constraint 3, D-16): Release B-1 must not change how
// any live screen looks. These are the six live shared components, imported from
// their live paths and rendered with fixed props. The committed snapshot is the
// reference.
//
// Release B-2 (plans 02.1-01 and 02.1-02) restyled these six components on purpose
// and updated the snapshot in the same commits: Banner and PageHeader are now the
// ds versions, Button/Badge/Card/EmptyState take their look from the ds tokens, and
// the EmptyState icon prop no longer renders. The snapshot below is the B-2 look.
// Any further diff here is a decision, never an accident.

const noop = () => {}

describe('live shared components (the markup Release B-2 restyled on purpose)', () => {
  it('Banner: error with Retry, error without, ok', () => {
    const { container } = render(
      <>
        <Banner kind="error" text="Couldn't load your records." onRetry={noop} retryLabel="Retry loading" />
        <Banner kind="error" text="Something failed." />
        <Banner kind="ok" text="Saved." />
      </>,
    )
    expect(container).toMatchSnapshot()
  })

  it('PageHeader: title only, then title, subtitle, action and badge', () => {
    const { container } = render(
      <>
        <PageHeader title="Shipments" />
        <PageHeader
          title="BRC / FIRC"
          subtitle="Record each BRC or FIRC and see what is still waiting to be realised."
          action={<button type="button">Add record</button>}
          badge={<span>Sample</span>}
        />
      </>,
    )
    expect(container).toMatchSnapshot()
  })

  it('EmptyState: with an icon and two actions, and with a title and description only', () => {
    const { container } = render(
      <>
        <EmptyState
          icon={<span>icon</span>}
          title="No records yet"
          description="Add your first record to get started."
          actionLabel="Add record"
          onAction={noop}
          secondaryLabel="Learn more"
          onSecondaryAction={noop}
        />
        <EmptyState title="Nothing here" description="There is nothing to show." />
      </>,
    )
    expect(container).toMatchSnapshot()
  })

  it('Button: each of the six variants, a small one, a large one, a full-width one and a loading one', () => {
    const variants: ButtonVariant[] = ['primary', 'cta', 'secondary', 'outline', 'ghost', 'danger']
    const { container } = render(
      <>
        {variants.map(variant => (
          <Button key={variant} variant={variant}>
            {variant}
          </Button>
        ))}
        <Button size="sm">small</Button>
        <Button size="lg" fullWidth>large</Button>
        <Button loading>loading</Button>
        <Button disabled>disabled</Button>
      </>,
    )
    expect(container).toMatchSnapshot()
  })

  it('Badge: default, success, warning, danger, info and the three sizes', () => {
    const variants: BadgeVariant[] = ['default', 'success', 'warning', 'danger', 'info']
    const { container } = render(
      <>
        {variants.map(variant => (
          <Badge key={variant} variant={variant}>
            {variant}
          </Badge>
        ))}
        <Badge size="sm">small</Badge>
        <Badge size="lg">large</Badge>
      </>,
    )
    expect(container).toMatchSnapshot()
  })

  it('Card: default, outlined and elevated', () => {
    const { container } = render(
      <>
        <Card>default</Card>
        <Card variant="outlined">outlined</Card>
        <Card variant="elevated">elevated</Card>
      </>,
    )
    expect(container).toMatchSnapshot()
  })

  it('renders deterministically: a second render of the same props gives the same markup', () => {
    const once = render(<Banner kind="ok" text="Saved." />).container.innerHTML
    const twice = render(<Banner kind="ok" text="Saved." />).container.innerHTML
    expect(twice).toBe(once)
  })
})
