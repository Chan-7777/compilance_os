// ============================================================================
// LinkCandidates (Phase 4, plan 04-05, D-10)
//
// The inline list under a "Not linked" row: the company's unlinked records of
// one kind, newest first, five shown and Show more for the rest. Never filtered
// or ranked by amount or name. One click links one record.
// Zero-token: neutral text colours only.
// ============================================================================

import { useEffect, useState } from 'react'
import { ds } from '@theme/ds'
import type { ViewType } from '@/types'
import { Button } from '@/components/ds/Button'
import { DateText, Money, Num } from '@/components/ds/Num'
import { PENDING } from '@/lib/glyphs'
import { KIND_WORD } from './link-words'
import { FAILED, LOADING, ready, type Loadable } from './loadable'
import { listLinkCandidates, RECORD_LOAD_ERROR, type LinkCandidate, type LinkKind } from './records'

const FIRST = 5

interface LinkCandidatesProps {
  kind: LinkKind
  companyId: string | null
  /** Offline and demo shipments cannot be linked. */
  offline: boolean
  busy: boolean
  onLink: (candidate: LinkCandidate) => void
  onNavigate: (view: ViewType) => void
}

export function LinkCandidates({ kind, companyId, offline, busy, onLink, onNavigate }: LinkCandidatesProps) {
  const word = KIND_WORD[kind]
  const [list, setList] = useState<Loadable<LinkCandidate[]>>(LOADING)
  const [all, setAll] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!companyId) return
    let live = true
    listLinkCandidates(kind, companyId).then(
      (rows) => { if (live) setList(ready(rows)) },
      () => { if (live) setList(FAILED) },
    )
    return () => { live = false }
  }, [kind, companyId, attempt])

  const retry = () => { setList(LOADING); setAttempt((n) => n + 1) }

  let body
  if (!companyId) {
    body = <span>{RECORD_LOAD_ERROR[kind]}</span>
  } else if (list.state === 'loading') {
    body = <Num>{PENDING}</Num>
  } else if (list.state === 'failed') {
    body = (
      <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <span>{RECORD_LOAD_ERROR[kind]}</span>
        <Button variant="ghost" size="sm" onClick={retry}>Retry loading</Button>
      </span>
    )
  } else if (list.data.length === 0) {
    body = (
      <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.sm }}>
        <span style={{ color: ds.colors.textMuted }}>{`No unlinked ${word.many}.`}</span>
        <Button variant="ghost" size="sm" onClick={() => onNavigate(word.view)}>{`Open ${word.screen}`}</Button>
      </span>
    )
  } else {
    const shown = all ? list.data : list.data.slice(0, FIRST)
    body = (
      <>
        {shown.map((c) => (
          <div
            key={c.id}
            style={{
              display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: ds.spacing.md,
              minHeight: ds.layout.tap, borderTop: `1px solid ${ds.colors.divider}`,
            }}
          >
            <span style={{ fontWeight: ds.fontWeight.strong, color: ds.colors.text }}>{c.identifier}</span>
            {c.amount !== null && <Money amount={c.amount} currency={c.currency} />}
            {c.date && <DateText value={c.date} />}
            <span style={{ marginLeft: 'auto' }}>
              <Button
                variant="secondary" size="sm" write disabled={offline || busy}
                onClick={() => onLink(c)}
              >
                {`Link ${c.identifier}`}
              </Button>
            </span>
          </div>
        ))}
        {!all && list.data.length > FIRST && (
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>{`Show more ${word.many}`}</Button>
        )}
      </>
    )
  }

  return (
    <div style={{ paddingLeft: ds.spacing.md, display: 'flex', flexDirection: 'column', color: ds.colors.text }}>
      {body}
    </div>
  )
}
