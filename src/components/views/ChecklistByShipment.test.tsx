import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { ChecklistByShipment } from './ChecklistByShipment'
import type { ShipmentGroup } from '@/lib/shipment-groups'

const { ticks, toggle, loadState, asked } = vi.hoisted(() => ({
  ticks: {} as Record<string, boolean>,
  toggle: vi.fn(),
  loadState: { value: 'ready' },
  asked: [] as string[],
}))

vi.mock('@/hooks/useChecklistProgress', () => ({
  useChecklistProgress: ({ countryCode }: { countryCode: string }) => {
    asked.push(countryCode)
    return { checkedItems: ticks, toggle, saveState: 'idle', loadState: loadState.value, retrySave: vi.fn(), reload: vi.fn() }
  },
}))

const item = (id: string, name: string) => ({ id, item: name, category: 'Documentation', priority: 'high', phase: 'pre-shipment' })
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchChecklist: (_p: string, _c: string, hs?: string) => Promise.resolve({
    items: [item('shared', 'Commercial Invoice'), item(`only-${hs}`, `Only ${hs}`)],
  }),
}))

const group = (hsCode: string, name: string): ShipmentGroup => ({
  key: `textiles|US|${hsCode}`, product: 'textiles', destination: 'US', hsCode, shipmentIds: [name], shipmentNames: [name],
})
const props = { companyId: 'co-1', enabled: true, aiItems: {}, onGenerateAi: vi.fn(), onGoShipments: vi.fn() }

beforeEach(() => {
  for (const key of Object.keys(ticks)) delete ticks[key]
  toggle.mockClear(); asked.length = 0; loadState.value = 'ready'
})

describe('ChecklistByShipment', () => {
  it('shows a shared requirement once, naming both shipments, and each group its own items', async () => {
    ticks.shared = true
    render(<ChecklistByShipment {...props} groups={[group('6109', 'Alpha'), group('6203', 'Beta')]} />)
    await screen.findByText('1 of 3 items done across your open shipments')
    fireEvent.click(screen.getAllByRole('button', { name: 'All items' })[0])
    expect(screen.getAllByRole('checkbox', { name: 'Commercial Invoice' })).toHaveLength(1)
    expect(screen.getByText('Applies to: Alpha, Beta')).toBeInTheDocument()
    expect(screen.getByText('HS 6109 to US: Alpha')).toBeInTheDocument()
    expect(new Set(asked)).toEqual(new Set(['US']))
  })

  it('ticking a shared item toggles its one id in that destination store', async () => {
    render(<ChecklistByShipment {...props} groups={[group('6109', 'Alpha'), group('6203', 'Beta')]} />)
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Commercial Invoice' }))
    expect(toggle).toHaveBeenCalledTimes(1)
    expect(toggle).toHaveBeenCalledWith('shared')
  })

  it('shows the load banner when saved ticks cannot be read', async () => {
    loadState.value = 'failed'
    render(<ChecklistByShipment {...props} groups={[group('6109', 'Alpha')]} />)
    expect(await screen.findByText("Couldn't load your saved ticks.")).toBeInTheDocument()
  })

  it('offers Generate only on a group whose HS has no local items, and asks nothing on load', async () => {
    const onGenerateAi = vi.fn().mockResolvedValue(undefined)
    render(<ChecklistByShipment {...props} onGenerateAi={onGenerateAi} groups={[group('999999', 'Gamma')]} />)
    const button = await screen.findByRole('button', { name: /generate checklist \(/i })
    expect(onGenerateAi).not.toHaveBeenCalled()
    fireEvent.click(button)
    await waitFor(() => expect(onGenerateAi).toHaveBeenCalledWith('999999', 'US', expect.any(String)))
  })

  it('asks for a shipment when there is none', () => {
    render(<ChecklistByShipment {...props} groups={[]} />)
    expect(screen.getByText('Add a shipment to see its checklist')).toBeInTheDocument()
    fireEvent.click(within(document.body).getByRole('button', { name: 'Go to Shipments' }))
    expect(props.onGoShipments).toHaveBeenCalled()
  })
})
