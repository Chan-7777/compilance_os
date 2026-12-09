import { createContext, useContext } from 'react'

// ReadOnlyContext only changes how write controls LOOK (greyed, with a reason).
// It is NOT a permission check and decides nothing about access: the database
// and the server enforce who may write, in Phase 7 (TC-5). A control greyed here
// can still be called by someone who bypasses the UI, so never rely on this.

export interface ReadOnlyState {
  /** The signed-in role may view but not change. */
  readOnly: boolean
  /** The role is still loading; write controls stay greyed until it is known. */
  pending: boolean
  /** The sentence that explains why controls are greyed, or null. */
  reason: string | null
  /** Id of the element that shows the reason, for aria-describedby. */
  noteId: string | null
}

export const READ_ONLY_TEXT = 'View only - ask the owner'
export const ACCESS_PENDING_TEXT = 'You can make changes once your access has loaded.'

export const ReadOnlyContext = createContext<ReadOnlyState>({
  readOnly: false,
  pending: false,
  reason: null,
  noteId: null,
})

export function useReadOnly(): ReadOnlyState {
  return useContext(ReadOnlyContext)
}

/** True when write controls must be greyed: the role may only view, or has not loaded yet. */
export function useWriteLock(): boolean {
  const scope = useContext(ReadOnlyContext)
  return scope.readOnly || scope.pending
}
