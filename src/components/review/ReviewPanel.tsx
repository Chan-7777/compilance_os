// Loads one company's review rows and items and shows the strip for the part a
// screen asks for. Mounting it again reloads, so "changed" marks show on return.
import { useCallback, useEffect, useState } from 'react'
import { Banner } from '@/components/ds/Banner'
import { loadReviewData, REVIEW_LOAD_ERROR, type ReviewData, type ReviewItem } from '@/lib/ca-review'
import { ReviewStrip } from './ReviewStrip'

interface Props {
  companyId: string
  side: 'ca' | 'exporter'
  /** Which items this screen reviews. */
  pick: (item: ReviewItem) => boolean
  role?: string
  firmId?: string
  scope?: number
  clientLabel?: string
}

export function ReviewPanel({ companyId, side, pick, scope = 2, ...rest }: Props) {
  const [attempt, setAttempt] = useState(0)
  const [done, setDone] = useState<{ key: string; data: ReviewData | null } | null>(null)
  const active = side === 'exporter' || scope >= 2
  const key = `${companyId}:${side}`
  useEffect(() => {
    if (!active) return
    let live = true
    loadReviewData(companyId, side).then(
      data => { if (live) setDone({ key, data }) },
      () => { if (live) setDone({ key, data: null }) },
    )
    return () => { live = false }
  }, [companyId, side, key, active, attempt])
  const reload = useCallback(() => setAttempt(a => a + 1), [])

  if (!active) return <ReviewStrip side={side} items={[]} review={{ signoffs: [], comments: [] }} scope={scope} onChanged={reload} {...rest} />
  if (done?.key !== key) return null
  if (!done.data) return <Banner kind="error" text={REVIEW_LOAD_ERROR} onRetry={reload} />
  return (
    <ReviewStrip side={side} items={done.data.items.filter(pick)} review={done.data.review} scope={scope} onChanged={reload} {...rest} />
  )
}
