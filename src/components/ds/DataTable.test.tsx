import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { DataTable, type DataColumn, type CardSpec } from './DataTable'
import { RecordCard } from './RecordCard'
import { ds } from '@theme/ds'
import { NO_VALUE } from '@/lib/glyphs'
import { setViewport, resetViewport } from '@/test/viewport'

interface Row {
  id: string
  buyer: string
  amount: number
  status: string
}

const ROWS: Row[] = [
  { id: 'BRC-001', buyer: 'Acme GmbH', amount: 1200, status: 'Pending' },
  { id: 'BRC-002', buyer: 'Globex Ltd', amount: 3400, status: 'Realized' },
]

const COLUMNS: DataColumn<Row>[] = [
  { key: 'id', header: 'Reference', render: (r) => r.id, nowrap: true },
  { key: 'buyer', header: 'Buyer', render: (r) => r.buyer },
  { key: 'amount', header: 'Amount', render: (r) => r.amount, align: 'right', nowrap: true },
]

const CARD: CardSpec<Row> = {
  title: (r) => r.id,
  titleText: (r) => r.id,
  status: (r) => r.status,
  lines: [
    { label: 'Buyer', render: (r) => r.buyer },
    { label: 'Amount', render: (r) => r.amount },
  ],
}

function renderTable(rows: Row[] = ROWS) {
  return render(
    <DataTable label="Receipts" columns={COLUMNS} rows={rows} rowKey={(r) => r.id} card={CARD} />,
  )
}

afterEach(() => {
  resetViewport()
})

describe('DataTable table branch', () => {
  it('at 1280 renders one table with the headers in order and one body row per record', () => {
    setViewport(1280)
    renderTable()
    const table = screen.getByRole('table', { name: 'Receipts' })
    const headers = within(table).getAllByRole('columnheader')
    expect(headers.map((h) => h.textContent)).toEqual(['Reference', 'Buyer', 'Amount'])
    headers.forEach((h) => expect(h).toHaveAttribute('scope', 'col'))
    // one header row plus two body rows
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    expect(screen.queryByRole('list')).toBeNull()
  })
})

describe('DataTable card branch', () => {
  it('at 640 renders a list of cards and no table', () => {
    setViewport(640)
    renderTable()
    expect(screen.queryByRole('table')).toBeNull()
    const list = screen.getByRole('list', { name: 'Receipts' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('BRC-001')
    expect(items[0]).toHaveTextContent('Buyer')
    expect(items[0]).toHaveTextContent('Amount')
    expect(items[0]).toHaveTextContent('Acme GmbH')
    expect(items[1]).toHaveTextContent('BRC-002')
  })

  it('at 641 renders the table (the 640/641 edge, EP-14)', () => {
    setViewport(641)
    renderTable()
    expect(screen.getByRole('table', { name: 'Receipts' })).toBeInTheDocument()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('at 390 renders the list', () => {
    setViewport(390)
    renderTable()
    expect(screen.getByRole('list', { name: 'Receipts' })).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('setViewport / resetViewport', () => {
  it('resetViewport restores the original width and the setup matchMedia mock', () => {
    const before = window.innerWidth
    setViewport(500)
    expect(window.innerWidth).toBe(500)
    expect(window.matchMedia('(max-width: 640px)').matches).toBe(true)
    expect(window.matchMedia('(max-width: 400px)').matches).toBe(false)
    expect(window.matchMedia('(min-width: 500px)').matches).toBe(true)
    resetViewport()
    expect(window.innerWidth).toBe(before)
    expect(window.matchMedia('(max-width: 640px)').matches).toBe(false)
  })
})

describe('RecordCard', () => {
  function renderCard(lines: { label: string; value: ReactNode }[] = [{ label: 'Buyer', value: 'Acme GmbH' }]) {
    return render(
      <RecordCard
        title="BRC-001"
        titleText="BRC-001 full reference"
        status={<span data-testid="status">Pending</span>}
        lines={lines}
        actions={<button type="button">Open</button>}
      />,
    )
  }

  it('is a flat bordered white article with 16px padding and no shadow', () => {
    renderCard()
    const card = screen.getByRole('article')
    expect(card).toHaveStyle({
      border: `1px solid ${ds.colors.divider}`,
      borderRadius: ds.radius.base,
      backgroundColor: ds.colors.surface,
      padding: ds.spacing.md,
    })
    expect(card.style.boxShadow).toBe('')
  })

  it('puts the id (ds-id, full value in title) and the status in the same top row', () => {
    renderCard()
    const id = screen.getByText('BRC-001')
    expect(id).toHaveClass('ds-id')
    expect(id).toHaveAttribute('title', 'BRC-001 full reference')
    expect(id.parentElement).toBe(screen.getByTestId('status').parentElement)
  })

  it('prints an em dash for null, undefined, false and empty string, and keeps 0', () => {
    renderCard([
      { label: 'A', value: null },
      { label: 'B', value: undefined },
      { label: 'C', value: '' },
      { label: 'D', value: false },
      { label: 'E', value: 0 },
    ])
    const dd = (label: string) => screen.getByText(label).nextElementSibling as HTMLElement
    expect(dd('A')).toHaveTextContent(NO_VALUE)
    expect(dd('B')).toHaveTextContent(NO_VALUE)
    expect(dd('C')).toHaveTextContent(NO_VALUE)
    expect(dd('D')).toHaveTextContent(NO_VALUE)
    expect(dd('E').textContent).toBe('0')
  })

  it('right-aligns values and puts the actions in a row with an 8px gap', () => {
    renderCard()
    const dd = screen.getByText('Buyer').nextElementSibling as HTMLElement
    expect(dd).toHaveStyle({ textAlign: 'right' })
    const actions = screen.getByRole('button', { name: 'Open' }).parentElement as HTMLElement
    expect(actions).toHaveStyle({ display: 'flex', gap: ds.spacing.sm })
  })
})

describe('DataTable ledger details', () => {
  it('cells that render null, undefined or empty show an em dash; 0 stays 0', () => {
    setViewport(1280)
    const cols: DataColumn<Row>[] = [
      { key: 'id', header: 'Reference', render: (r) => r.id },
      { key: 'a', header: 'A', render: () => null },
      { key: 'b', header: 'B', render: () => undefined },
      { key: 'c', header: 'C', render: () => '' },
      { key: 'd', header: 'D', render: () => 0 },
    ]
    render(<DataTable label="Receipts" columns={cols} rows={[ROWS[0]]} rowKey={(r) => r.id} card={CARD} />)
    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
    expect(cells.map((c) => c.textContent)).toEqual(['BRC-001', NO_VALUE, NO_VALUE, NO_VALUE, '0'])
  })

  it('card lines with a missing value show an em dash and never borrow another column', () => {
    setViewport(390)
    const card: CardSpec<Row> = { ...CARD, lines: [{ label: 'Buyer', render: () => null }] }
    render(<DataTable label="Receipts" columns={COLUMNS} rows={[ROWS[0]]} rowKey={(r) => r.id} card={card} />)
    const dd = screen.getByText('Buyer').nextElementSibling as HTMLElement
    expect(dd.textContent).toBe(NO_VALUE)
  })

  it('right-aligns and no-wraps the marked columns and applies minWidth to the th', () => {
    setViewport(1280)
    const cols: DataColumn<Row>[] = [
      { key: 'id', header: 'Reference', render: (r) => r.id, minWidth: '110px' },
      { key: 'amount', header: 'Amount', render: (r) => r.amount, align: 'right', nowrap: true },
    ]
    render(<DataTable label="Receipts" columns={cols} rows={ROWS} rowKey={(r) => r.id} card={CARD} />)
    const [refTh, amountTh] = screen.getAllByRole('columnheader')
    expect(refTh).toHaveStyle({ minWidth: '110px' })
    expect(amountTh).toHaveStyle({ textAlign: 'right' })
    const bodyCells = within(screen.getAllByRole('row')[1]).getAllByRole('cell')
    expect(bodyCells[1]).toHaveStyle({ textAlign: 'right', whiteSpace: 'nowrap' })
    expect(bodyCells[0].style.whiteSpace).toBe('')
  })

  it('header cells use 12px and a 1px strong bottom border; body rows have a divider and no zebra', () => {
    setViewport(1280)
    renderTable()
    const th = screen.getAllByRole('columnheader')[0]
    expect(th).toHaveStyle({
      fontSize: ds.fontSize.caption,
      borderBottom: `1px solid ${ds.colors.dividerStrong}`,
      color: ds.colors.textMuted,
    })
    const rows = screen.getAllByRole('row').slice(1)
    for (const tr of rows) {
      expect(tr.style.backgroundColor).toBe('')
      for (const td of within(tr).getAllByRole('cell')) {
        expect(td).toHaveStyle({ borderBottom: `1px solid ${ds.colors.divider}` })
        expect(td.style.backgroundColor).toBe('')
      }
    }
  })

  it('the table sits in a ds-table-wrap and the card list uses ds-record-list', () => {
    setViewport(1280)
    const { container, unmount } = renderTable()
    expect(container.querySelector('.ds-table-wrap > table.ds-table')).not.toBeNull()
    unmount()
    setViewport(390)
    renderTable()
    expect(screen.getByRole('list')).toHaveClass('ds-record-list')
  })

  it.each([1280, 390])('renders nothing for zero rows at %i (the screen shows its EmptyState)', (w) => {
    setViewport(w)
    const { container } = renderTable([])
    expect(container.firstChild).toBeNull()
  })

  it('one row keeps both layouts: one body row at 1280, one card with every line at 390', () => {
    setViewport(1280)
    const first = renderTable([ROWS[0]])
    expect(screen.getAllByRole('row')).toHaveLength(2)
    first.unmount()
    setViewport(390)
    renderTable([ROWS[0]])
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent('Buyer')
    expect(items[0]).toHaveTextContent('Amount')
  })

  it('the card branch shows the status and actions from the CardSpec', () => {
    setViewport(390)
    const card: CardSpec<Row> = { ...CARD, actions: (r) => <button type="button">Open {r.id}</button> }
    render(<DataTable label="Receipts" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} card={card} />)
    expect(screen.getByRole('button', { name: 'Open BRC-002' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(within(screen.getAllByRole('listitem')[1]).getByText('Realized')).toBeInTheDocument()
  })
})

describe('DataTable stickyEnd column (limitation a)', () => {
  const stickyCols: DataColumn<Row>[] = [
    { key: 'id', header: 'Reference', render: (r) => r.id },
    { key: 'actions', header: 'Actions', render: (r) => <button type="button">Open {r.id}</button>, stickyEnd: true },
  ]

  it('pins the th and every td of a stickyEnd column to the right edge on the surface colour with a divider on its left', () => {
    setViewport(1280)
    render(<DataTable label="Receipts" columns={stickyCols} rows={ROWS} rowKey={(r) => r.id} card={CARD} />)
    const th = screen.getByRole('columnheader', { name: 'Actions' })
    const cells = screen.getAllByRole('row').slice(1).map((tr) => within(tr).getAllByRole('cell')[1])
    for (const el of [th, ...cells]) {
      expect(el.style.position).toBe('sticky')
      expect(el.style.right).toMatch(/^0(px)?$/)
      expect(el).toHaveStyle({ backgroundColor: ds.colors.surface, borderLeft: `1px solid ${ds.colors.divider}` })
    }
  })

  it('leaves the columns without stickyEnd as they were', () => {
    setViewport(1280)
    render(<DataTable label="Receipts" columns={stickyCols} rows={ROWS} rowKey={(r) => r.id} card={CARD} />)
    const th = screen.getByRole('columnheader', { name: 'Reference' })
    const td = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0]
    for (const el of [th, td]) {
      expect(el.style.position).toBe('')
      expect(el.style.right).toBe('')
      expect(el.style.backgroundColor).toBe('')
    }
  })
})

describe('expansion (accordion under a row)', () => {
  function ExpandedNode({ id }: { id: string }) {
    return <div data-testid="expanded">Detail for {id}</div>
  }

  function renderExpandedTable(expandedKey?: string | null, withRender = true) {
    return render(
      <DataTable
        label="Receipts"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        card={CARD}
        expandedKey={expandedKey}
        renderExpanded={withRender ? (r) => <ExpandedNode id={r.id} /> : undefined}
      />,
    )
  }

  it('table: the expansion row follows the matching row and spans every column', () => {
    setViewport(1280)
    renderExpandedTable('BRC-002')
    const table = screen.getByRole('table', { name: 'Receipts' })
    const rows = within(table).getAllByRole('row')
    // header + 2 data rows + 1 expansion row
    expect(rows).toHaveLength(4)
    expect(rows[2]).toHaveTextContent('BRC-002')
    const cells = within(rows[3]).getAllByRole('cell')
    expect(cells).toHaveLength(1)
    expect(cells[0]).toHaveAttribute('colspan', String(COLUMNS.length))
    expect(within(cells[0]).getByTestId('expanded')).toHaveTextContent('Detail for BRC-002')
  })

  it.each([
    ['null', null, true],
    ['undefined', undefined, true],
    ['a key that matches no row', 'BRC-999', true],
    ['renderExpanded omitted', 'BRC-002', false],
  ])('table: %s renders exactly today (header + data rows only)', (_name, key, withRender) => {
    setViewport(1280)
    const { container } = renderExpandedTable(key as string | null | undefined, withRender)
    expect(screen.getAllByRole('row')).toHaveLength(3)
    expect(screen.queryByTestId('expanded')).toBeNull()
    const plain = render(
      <DataTable label="Receipts" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} card={CARD} />,
    )
    expect(container.innerHTML).toBe(plain.container.innerHTML)
  })

  it('table: only the matching row expands and changing the key moves the expansion', () => {
    setViewport(1280)
    const { rerender } = renderExpandedTable('BRC-001')
    expect(screen.getAllByTestId('expanded')).toHaveLength(1)
    expect(screen.getAllByRole('row')[2]).toHaveTextContent('Detail for BRC-001')
    rerender(
      <DataTable
        label="Receipts"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        card={CARD}
        expandedKey="BRC-002"
        renderExpanded={(r) => <ExpandedNode id={r.id} />}
      />,
    )
    expect(screen.getAllByTestId('expanded')).toHaveLength(1)
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(4)
    expect(rows[3]).toHaveTextContent('Detail for BRC-002')
  })

  it('table: the expansion row is not a column header', () => {
    setViewport(1280)
    renderExpandedTable('BRC-001')
    expect(screen.getAllByRole('columnheader')).toHaveLength(COLUMNS.length)
  })

  it('card: the node renders inside the matching li after the card, and other items hold none', () => {
    setViewport(390)
    renderExpandedTable('BRC-002')
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]).queryByTestId('expanded')).toBeNull()
    const expanded = within(items[1]).getByTestId('expanded')
    expect(expanded).toHaveTextContent('Detail for BRC-002')
    const card = within(items[1]).getByRole('article')
    expect(card.compareDocumentPosition(expanded) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([
    ['null', null, true],
    ['undefined', undefined, true],
    ['a key that matches no row', 'BRC-999', true],
    ['renderExpanded omitted', 'BRC-002', false],
  ])('card: %s renders exactly today', (_name, key, withRender) => {
    setViewport(390)
    const { container } = renderExpandedTable(key as string | null | undefined, withRender)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByTestId('expanded')).toBeNull()
    const plain = render(
      <DataTable label="Receipts" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} card={CARD} />,
    )
    expect(container.innerHTML).toBe(plain.container.innerHTML)
  })
})

describe('RecordCard label column (limitation c)', () => {
  it('never wraps or shrinks the label, and lets the value side shrink and wrap', () => {
    render(
      <RecordCard
        title="BRC-001"
        lines={[{ label: 'Realise by', value: 'a long value that may wrap on the value side' }]}
      />,
    )
    const dt = screen.getByText('Realise by')
    expect(dt).toHaveStyle({ whiteSpace: 'nowrap', flexShrink: '0' })
    const dd = dt.nextElementSibling as HTMLElement
    expect(dd.style.minWidth).toMatch(/^0(px)?$/)
    expect(dd.style.whiteSpace).not.toBe('nowrap')
  })
})
