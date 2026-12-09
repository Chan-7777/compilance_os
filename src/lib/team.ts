// Team members and invite links (07-12, PLAN-12, D-24). The database decides who may do
// what (07-08); this file only calls it and turns a refusal into plain words. An invite
// token travels in the URL fragment so it never reaches a server log or a referrer.
import { supabase } from '@/lib/supabase'
import { creditRefusal } from '@/lib/credits'

export interface TeamMember { id: string; email: string; full_name: string | null; role: string }
export interface PendingInvite { id: string; email: string; role: string; created_at: string; expires_at: string }
export type InviteRole = 'admin' | 'viewer'

export const INVITE_TOKEN_KEY = 'cos_invite_token'
export const INVITE_PATH = '/invite'

export type TeamResult<T> = { ok: true; data: T } | { ok: false; text: string; buyCredits?: boolean }

const PLAIN: Record<string, string> = {
  BAD_INVITE: 'Give an email address and choose Admin or Viewer.',
  BAD_ROLE: 'The role is Admin or Viewer.',
  INVITE_INVALID: 'This invite link is not valid any more. Ask for a new one.',
  INVITE_OTHER_EMAIL: 'This invite is for a different email address. Sign in with the invited address.',
  COMPANY_NOT_EMPTY: 'Your account already has its own data, so it cannot join another company.',
}
const FALLBACK = 'That did not work. Reload the page and try again.'

function refusal(error: unknown): { ok: false; text: string; buyCredits?: boolean } {
  // The invite and role hints come first: PT403 is also the code of a viewer's refusal.
  const { hint } = (error ?? {}) as { hint?: unknown }
  if (typeof hint === 'string' && PLAIN[hint]) return { ok: false, text: PLAIN[hint] }
  const credit = creditRefusal(error)
  if (credit) return { ok: false, text: credit.text, buyCredits: credit.buyCredits }
  return { ok: false, text: FALLBACK }
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<TeamResult<T>> {
  const res = await supabase.rpc(fn, args)
  if (res.error) return refusal(res.error)
  return { ok: true, data: res.data as T }
}

export const listTeam = () => call<TeamMember[]>('list_team')
export const listInvites = () => call<PendingInvite[]>('list_invites')
export const createInvite = (email: string, role: InviteRole) => call<string>('create_invite', { p_email: email, p_role: role })
export const revokeInvite = (id: string) => call<null>('revoke_invite', { p_id: id })
export const setMemberRole = (user: string, role: InviteRole) => call<null>('set_member_role', { p_user: user, p_role: role })
export const removeMember = (user: string) => call<null>('remove_member', { p_user: user })
export const acceptInvite = (token: string) => call<null>('accept_invite', { p_token: token })

/** The link to send. The token is after the #, so it is never sent to a server. */
export function inviteLink(token: string): string {
  return `${window.location.origin}${INVITE_PATH}#${token}`
}

/** Reads the token from an /invite#TOKEN address and keeps it for the sign-in step. */
export function captureInviteToken(pathname: string, hash: string): string | null {
  if (pathname.replace(/\/+$/, '').toLowerCase() !== INVITE_PATH) return sessionStorage.getItem(INVITE_TOKEN_KEY)
  const token = hash.replace(/^#/, '').trim()
  if (token) sessionStorage.setItem(INVITE_TOKEN_KEY, token)
  return token || sessionStorage.getItem(INVITE_TOKEN_KEY)
}

export const clearInviteToken = () => sessionStorage.removeItem(INVITE_TOKEN_KEY)
