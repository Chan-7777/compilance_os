// Client-side consent calls (Phase 6, migration 20261207000001). The database
// decides who may do this; a refusal reaches the screen as one fixed sentence.
import { supabase } from '@/lib/supabase'

export const CA_LINK_FAILED = {
  accept: 'Could not accept the request. Reload the page and try again.',
  approve: 'Could not approve wider access. Reload the page and try again.',
  write: 'Could not change data entry. Reload the page and try again.',
}

async function call(fn: string, args: Record<string, unknown>, failed: string): Promise<void> {
  const { error } = await supabase.rpc(fn, args)
  if (error) {
    console.error(`${fn} failed`, error)
    throw new Error(failed)
  }
}

/** A new acceptance grants the full scope in one yes (D-03). */
export const acceptCaLink = (linkId: string) =>
  call('respond_ca_link', { p_link_id: linkId, p_accept: true, p_scope: 2 }, CA_LINK_FAILED.accept)

export const approveCaScope = (linkId: string) =>
  call('approve_ca_scope', { p_link_id: linkId }, CA_LINK_FAILED.approve)

export const setCaWrite = (linkId: string, on: boolean) =>
  call('set_ca_write', { p_link_id: linkId, p_on: on }, CA_LINK_FAILED.write)
