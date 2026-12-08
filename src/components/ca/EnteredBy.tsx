// "Entered by <CA firm>, <date>" on a row a CA created or changed, with what changed (06-07, D-07).
import { useId, useState } from 'react'
import { ds } from '@theme/ds'
import { Button } from '@/components/ds/Button'
import { enteredByLabel, historyLines, type CaChange } from '@/lib/ca-write'
import { formatDate } from '@/lib/date'
import { NO_VALUE } from '@/lib/glyphs'

const words = (field: string) => (field.charAt(0).toUpperCase() + field.slice(1)).replace(/_/g, ' ')
const shown = (v: unknown) => (v === null || v === '' ? NO_VALUE : typeof v === 'object' ? JSON.stringify(v) : String(v))

export function EnteredBy({ entries }: { entries: CaChange[] | undefined }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const label = enteredByLabel(entries)
  if (!label || !entries) return null
  return (
    <div style={{ fontSize: ds.fontSize.caption, color: ds.colors.textMuted, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
      <span>{label}</span>{' '}
      <Button variant="ghost" size="sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
        History
      </Button>
      {open && (
        <ul id={id} style={{ margin: 0, paddingLeft: ds.spacing.md }}>
          {entries.map(entry => (
            <li key={entry.id}>
              {formatDate(entry.at)}
              {historyLines(entry).map(l => (
                <div key={l.field}>{`${words(l.field)}: ${shown(l.old)} to ${shown(l.new)}`}</div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
