// The review strip (06-08, D-08): every reviewable item of one shipment, or of a
// screen, each with its ItemReview. Renders nothing when there is nothing to say.
import { ds } from '@theme/ds'
import { hasReview, type ReviewItem } from '@/lib/ca-review'
import { ItemReview, type ReviewAccess } from './ItemReview'

interface Props extends ReviewAccess {
  items: ReviewItem[]
  /** CA side: the link's scope and the client's name. */
  scope?: number
  clientLabel?: string
}

const box = {
  border: `1px solid ${ds.colors.status.info.border}`,
  borderRadius: ds.radius.base,
  background: ds.colors.surface,
  padding: ds.spacing.md,
  marginBottom: ds.spacing.md,
  fontFamily: ds.fontFamily.ui,
  color: ds.colors.text,
} as const

export function ReviewStrip({ items, scope = 2, clientLabel, ...access }: Props) {
  if (access.side === 'ca' && scope < 2) {
    return <section style={box}>{`Review starts when ${clientLabel} approves wider access.`}</section>
  }
  const shown = access.side === 'ca' ? items : items.filter(i => hasReview(i, access.review))
  if (shown.length === 0) return null
  return (
    <section aria-label="Review" style={box}>
      <h2 style={{ margin: `0 0 ${ds.spacing.sm}`, fontSize: ds.fontSize.heading }}>Review</h2>
      {shown.map((item, n) => (
        <div
          key={`${item.type}:${item.id}`}
          style={{ padding: `${ds.spacing.sm} 0`, borderTop: n ? `1px solid ${ds.colors.divider}` : undefined }}
        >
          <ItemReview item={item} {...access} />
        </div>
      ))}
    </section>
  )
}
