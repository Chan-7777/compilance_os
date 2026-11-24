import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { useMobile } from '@/hooks/useMobile'
import { RecordCard } from './RecordCard'
import { orNoValue } from './empty-value'

// ds DataTable (Release B-1): one list component, two layouts. Above 640px it is
// a dense ledger table; at 640px and below it is one bordered card per record
// (D-02, D-10, DS-08). The hook with breakpoint 641 is true at innerWidth 640 and false at
// 641, so the structural switch matches @media (max-width: 640px) in ds.css
// (EP-14). Both layouts show the same rows.

export interface DataColumn<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
  align?: 'left' | 'right'
  /** Identifier and numeric columns never wrap. */
  nowrap?: boolean
  /** Keeps a key column readable when the table scrolls sideways. */
  minWidth?: string
  /**
   * Pins the column to the right edge of the table frame while the table scrolls
   * sideways, so an actions column is never clipped (limitation a).
   */
  stickyEnd?: boolean
}

export interface CardSpec<T> {
  /** The identifier on the top line of the card. */
  title: (row: T) => ReactNode
  /** Full text of the identifier, shown on hover when it is cut. */
  titleText?: (row: T) => string
  /** The status node on the right of the top line. */
  status?: (row: T) => ReactNode
  lines: { label: string; render: (row: T) => ReactNode }[]
  actions?: (row: T) => ReactNode
}

interface DataTableProps<T> {
  /** Accessible name of the table or list. */
  label: string
  columns: DataColumn<T>[]
  rows: T[]
  rowKey: (row: T) => string
  card: CardSpec<T>
  /**
   * For list screens whose rows open a detail in place: the rowKey of the row that is
   * open. With renderExpanded, that row's detail renders directly under it (a full-width
   * table row, or inside the same list item under the card). Null, undefined or a key
   * that matches no row renders exactly as before.
   */
  expandedKey?: string | null
  /** Builds the detail node for the open row; brings its own padding. */
  renderExpanded?: (row: T) => ReactNode
}

const wrapStyle: CSSProperties = {
  outline: `1px solid ${ds.colors.divider}`,
  borderRadius: ds.radius.base,
}

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: ds.fontSize.body,
  color: ds.colors.text,
}

// A pinned column needs its own surface and divider: without them the cells
// that scroll underneath show through and run into it.
const stickyEndStyle: CSSProperties = {
  position: 'sticky',
  right: 0,
  backgroundColor: ds.colors.surface,
  borderLeft: `1px solid ${ds.colors.divider}`,
}

function thStyle<T>(col: DataColumn<T>): CSSProperties {
  return {
    padding: `${ds.spacing.sm} ${ds.spacing.md}`,
    fontSize: ds.fontSize.caption,
    fontWeight: ds.fontWeight.strong,
    color: ds.colors.textMuted,
    borderBottom: `1px solid ${ds.colors.dividerStrong}`,
    textAlign: col.align === 'right' ? 'right' : 'left',
    minWidth: col.minWidth,
    ...(col.stickyEnd ? stickyEndStyle : null),
  }
}

function tdStyle<T>(col: DataColumn<T>): CSSProperties {
  return {
    padding: `${ds.spacing.sm} ${ds.spacing.md}`,
    borderBottom: `1px solid ${ds.colors.divider}`,
    height: ds.layout.rowMin,
    textAlign: col.align === 'right' ? 'right' : 'left',
    whiteSpace: col.nowrap ? 'nowrap' : undefined,
    ...(col.stickyEnd ? stickyEndStyle : null),
  }
}

// The detail cell brings no padding of its own (the node does); only the divider
// that closes the open row.
const expandedCellStyle: CSSProperties = {
  padding: 0,
  borderBottom: `1px solid ${ds.colors.divider}`,
}

export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  card,
  expandedKey,
  renderExpanded,
}: DataTableProps<T>) {
  const mobile = useMobile(641)

  if (rows.length === 0) return null

  const isOpen = (row: T) =>
    renderExpanded !== undefined && expandedKey != null && expandedKey === rowKey(row)

  if (mobile) {
    return (
      <ul className="ds-record-list" aria-label={label}>
        {rows.map((row) => (
          <li key={rowKey(row)}>
            <RecordCard
              title={card.title(row)}
              titleText={card.titleText?.(row)}
              status={card.status?.(row)}
              lines={card.lines.map((line) => ({ label: line.label, value: line.render(row) }))}
              actions={card.actions?.(row)}
            />
            {isOpen(row) ? renderExpanded?.(row) : null}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="ds-table-wrap" style={wrapStyle}>
      <table className="ds-table" aria-label={label} style={tableStyle}>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" style={thStyle(col)}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <Fragment key={rowKey(row)}>
              <tr>
                {columns.map((col) => (
                  <td key={col.key} style={tdStyle(col)}>
                    {orNoValue(col.render(row))}
                  </td>
                ))}
              </tr>
              {isOpen(row) ? (
                <tr>
                  <td colSpan={columns.length} style={expandedCellStyle}>
                    {renderExpanded?.(row)}
                  </td>
                </tr>
              ) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
