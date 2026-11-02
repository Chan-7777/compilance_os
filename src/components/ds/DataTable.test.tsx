import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { DataTable, type DataColumn, type CardSpec } from './DataTable'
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
