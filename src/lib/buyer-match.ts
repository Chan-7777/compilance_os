import type { Buyer } from './masters'

/** Case, spaces and punctuation ignored; nothing fuzzier (D-14). */
export const buyerKey = (name: string): string =>
  name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function findMasterBuyer(masters: readonly Buyer[], name: string): Buyer | null {
  const key = buyerKey(name)
  if (!key) return null
  return masters.find(b => buyerKey(b.name) === key) ?? null
}
