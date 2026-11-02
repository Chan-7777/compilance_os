import { useId, type ReactNode } from 'react'
import { Eye } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from './icons'
import {
  ACCESS_PENDING_TEXT,
  READ_ONLY_TEXT,
  ReadOnlyContext,
  useReadOnly,
} from './read-only-context'

// Plan and role components (DS-09). These only change what the user SEES: a
// greyed button, a note, a meter, a locked card. They decide nothing about
// access. Who may write, and what a plan allows, is enforced on the server and
// in the database in Phase 7 (TC-5). Anyone who bypasses the screen is still
// stopped there, so never treat anything in this file as a permission check.

interface ReadOnlyScopeProps {
  /** The signed-in role may view but not change. */
  readOnly?: boolean
  /** The role has not loaded yet; write controls stay greyed until it has. */
  pending?: boolean
  /** Replaces the read-only sentence. Never replaces the access-loading sentence. */
  reason?: string
  children: ReactNode
}

/**
 * Tells every ds Button with `write` inside it whether to grey itself. While the
 * role is loading (`pending`) controls are locked exactly as for a viewer, so a
 * button is never enabled first and locked later (UI-SPEC E8).
 */
export function ReadOnlyScope({ readOnly = false, pending = false, reason, children }: ReadOnlyScopeProps) {
  const noteId = useId()
  return (
    <ReadOnlyContext.Provider value={{ readOnly, pending, reason: reason ?? null, noteId }}>
      {children}
    </ReadOnlyContext.Provider>
  )
}

/**
 * The one visible sentence that says why write controls are greyed. Plain text
 * that wraps, never a tooltip alone (touch screens have none) and never cut off.
 * Renders nothing when the viewer may write.
 */
export function ReadOnlyNote() {
  const scope = useReadOnly()
  if (!scope.readOnly && !scope.pending) return null
  // While pending the read-only wording is never shown: the role is not known.
  const text = scope.pending ? ACCESS_PENDING_TEXT : (scope.reason ?? READ_ONLY_TEXT)
  return (
    <p
      id={scope.noteId ?? undefined}
      style={{
        display: 'flex',
        gap: ds.spacing.sm,
        alignItems: 'flex-start',
        background: ds.colors.status.info.bg,
        color: ds.colors.status.info.text,
        borderRadius: ds.radius.base,
        padding: `${ds.spacing.sm} 12px`,
        fontSize: ds.fontSize.body,
        fontFamily: ds.fontFamily.ui,
        margin: `0 0 ${ds.spacing.md}`,
      }}
    >
      <span style={{ display: 'inline-flex', flexShrink: 0, paddingTop: 2 }}>
        <DsIcon icon={Eye} size={16} />
      </span>
      <span>{text}</span>
    </p>
  )
}
