// Test helper for DS-03 on rendered screens (not a test file). A screen test reads
// its page text with pageText() and passes it to isoDatesIn(); any date printed as
// YYYY-MM-DD fails, because the one display format is `15 Jul 2026`. The page text
// includes tooltip and spoken attribute text (title, aria-label, aria-valuetext).
import { NOT_COVERED_NOTE } from '@/lib/rodtep-claims'

/**
 * A 4-2-2 digit date not touching another digit, so a timestamp (`2026-07-28T10:00:00Z`)
 * or an underscore-joined date (`due_2026-07-28`) is caught (global: use through isoDatesIn).
 */
export const ISO_DATE_IN_TEXT = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g

/** Fixed regulatory wording (HR-9) that prints an ISO date and is not changed here. */
export const RENDERED_ISO_DATE_EXCEPTIONS: readonly string[] = [NOT_COVERED_NOTE]

/** Every YYYY-MM-DD date in the text, outside the recorded exceptions' own text. */
export function isoDatesIn(text: string): string[] {
  let left = text
  for (const exception of RENDERED_ISO_DATE_EXCEPTIONS) left = left.split(exception).join('\n')
  return left.match(ISO_DATE_IN_TEXT) ?? []
}

const TEXT_ATTRIBUTES = ['title', 'aria-label', 'aria-valuetext'] as const
const TEXT_ATTRIBUTE_SELECTOR = TEXT_ATTRIBUTES.map(name => `[${name}]`).join(',')

/**
 * The text nodes under root, then the title, aria-label and aria-valuetext values (tooltip
 * and spoken text) on root and under it, each on its own line so adjacent cells never glue
 * into one date. Input values are not read: a native date input holds YYYY-MM-DD by the
 * HTML standard while the form shows dd/mm/yyyy.
 */
export function pageText(root: Node = document.body): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.nodeValue ?? '')
  if (root instanceof Element) {
    const holders = [root, ...Array.from(root.querySelectorAll(TEXT_ATTRIBUTE_SELECTOR))]
    for (const holder of holders) {
      for (const name of TEXT_ATTRIBUTES) {
        const value = holder.getAttribute(name)
        if (value !== null) parts.push(value)
      }
    }
  }
  return parts.join('\n')
}
