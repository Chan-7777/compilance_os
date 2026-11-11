// Test helper for DS-03 on rendered screens (not a test file). A screen test reads
// its page text with pageText() and passes it to isoDatesIn(); any date printed as
// YYYY-MM-DD fails, because the one display format is `15 Jul 2026`.
import { NOT_COVERED_NOTE } from '@/lib/rodtep-claims'

/** A 4-2-2 digit date with word boundaries (global: use through isoDatesIn). */
export const ISO_DATE_IN_TEXT = /\b\d{4}-\d{2}-\d{2}\b/g

/** Fixed regulatory wording (HR-9) that prints an ISO date and is not changed here. */
export const RENDERED_ISO_DATE_EXCEPTIONS: readonly string[] = [NOT_COVERED_NOTE]

/** Every YYYY-MM-DD date in the text, outside the recorded exceptions' own text. */
export function isoDatesIn(text: string): string[] {
  let left = text
  for (const exception of RENDERED_ISO_DATE_EXCEPTIONS) left = left.split(exception).join('\n')
  return left.match(ISO_DATE_IN_TEXT) ?? []
}

/** The text nodes under root, joined by a newline so adjacent cells never glue into one date. */
export function pageText(root: Node = document.body): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.nodeValue ?? '')
  return parts.join('\n')
}
