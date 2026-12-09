import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { CreditRefusalError } from '@/lib/credits'
import { Checklist } from './Checklist'
import type { ChecklistItem, CountryCode } from '@/types'

describe('Checklist', () => {
  const mockChecklist: ChecklistItem[] = [
    {
      id: 'doc-1',
      category: 'Documentation',
      item: 'Commercial Invoice',
      required: true,
      phase: 'immediate',
      priority: 'high',
      details: 'Include all transaction details',
    },
    {
      id: 'doc-2',
      category: 'Documentation',
      item: 'Packing List',
      required: true,
      phase: 'immediate',
      priority: 'medium',
    },
    {
      id: 'cert-1',
      category: 'Certifications',
      item: 'CE Marking',
      required: true,
      phase: 'immediate',
      priority: 'high',
    },
    {
      id: 'cbam-1',
      category: 'CBAM',
      item: 'Carbon emissions data',
      required: true,
      phase: 'immediate',
      priority: 'critical',
    },
  ]

  const defaultProps = {
    selectedProduct: 'steel',
    selectedCountries: ['EU'] as CountryCode[],
    checklist: mockChecklist,
    checkedItems: {} as Record<string, boolean>,
    onToggleItem: vi.fn(),
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getByText(/checklist/i)).toBeInTheDocument()
    })

    it('displays checklist items', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getByText(/commercial invoice/i)).toBeInTheDocument()
      expect(screen.getByText(/packing list/i)).toBeInTheDocument()
    })

    it('shows the selected country as a chip, never a flag emoji (D-17, D-12)', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getAllByTitle('European Union').length).toBeGreaterThan(0)
      expect(screen.queryByText(/\u{1F1EA}\u{1F1FA}/u)).not.toBeInTheDocument()
    })
  })

  describe('Categories', () => {
    it('groups items by category', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getByText(/documentation/i)).toBeInTheDocument()
      expect(screen.getByText(/certifications/i)).toBeInTheDocument()
      expect(screen.getByText(/CBAM/i)).toBeInTheDocument()
    })
  })

  describe('Progress Tracking', () => {
    it('displays progress bar', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getByRole('progressbar')).toBeInTheDocument()
    })

    it('shows 0% when no items checked', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getByText(/0%/)).toBeInTheDocument()
    })

    it('updates progress when items checked', () => {
      const checkedItems = { 'doc-1': true, 'doc-2': true }
      render(<Checklist {...defaultProps} checkedItems={checkedItems} />)
      expect(screen.getByText(/50%/)).toBeInTheDocument()
    })

    it('shows completion message at 100%', () => {
      const checkedItems = {
        'doc-1': true,
        'doc-2': true,
        'cert-1': true,
        'cbam-1': true,
      }
      render(<Checklist {...defaultProps} checkedItems={checkedItems} />)
      expect(screen.getByText(/100%/)).toBeInTheDocument()
      expect(screen.getByText(/Complete/)).toBeInTheDocument()
    })
  })

  describe('Item Interaction', () => {
    it('calls onToggleItem when item clicked', () => {
      const onToggleItem = vi.fn()
      render(<Checklist {...defaultProps} onToggleItem={onToggleItem} />)

      const checkbox = screen.getByLabelText(/commercial invoice/i)
      fireEvent.click(checkbox)

      expect(onToggleItem).toHaveBeenCalledWith('doc-1')
    })

    it('shows checked state for completed items', () => {
      const checkedItems = { 'doc-1': true }
      render(<Checklist {...defaultProps} checkedItems={checkedItems} />)

      // Ticked items are hidden in the default Open view.
      fireEvent.click(screen.getByRole('button', { name: 'All items' }))
      const checkbox = screen.getByLabelText(/commercial invoice/i)
      expect(checkbox).toBeChecked()
    })
  })

  describe('Priority Display', () => {
    it('shows priority badges', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getByText(/critical/i)).toBeInTheDocument()
      expect(screen.getAllByText(/high/i).length).toBeGreaterThan(0)
    })
  })

  describe('Phase Display', () => {
    it('shows phase information', () => {
      render(<Checklist {...defaultProps} />)
      expect(screen.getAllByText(/immediate/i).length).toBeGreaterThan(0)
    })
  })

  describe('Country Tabs', () => {
    it('shows tabs for multiple countries', () => {
      render(
        <Checklist
          {...defaultProps}
          selectedCountries={['EU', 'UAE']}
        />
      )
      expect(screen.getByRole('tab', { name: /EU/i })).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: /UAE/i })).toBeInTheDocument()
    })
  })

  describe('Empty State', () => {
    it('shows message when no checklist items', () => {
      render(<Checklist {...defaultProps} checklist={[]} />)
      expect(screen.getByText(/no checklist items/i)).toBeInTheDocument()
    })
  })

  describe('Open items by phase', () => {
    const item = (id: string, category: string, name: string, phase: ChecklistItem['phase']): ChecklistItem => ({
      id, category, item: name, required: true, phase, priority: 'medium',
    })

    it('opens on unticked items when none are in the immediate phase, and never says "immediate actions"', () => {
      const checklist = [
        item('a', 'Documentation', 'Shipping Bill filing', 'pre-shipment'),
        item('b', 'Documentation', 'Bill of Lading check', 'pre-shipment'),
      ]
      render(<Checklist {...defaultProps} checklist={checklist} />)

      expect(screen.getByText('Shipping Bill filing')).toBeInTheDocument()
      expect(screen.getByText('Bill of Lading check')).toBeInTheDocument()
      expect(screen.queryByText(/immediate actions/i)).not.toBeInTheDocument()
      expect(screen.getByText(/2 open of 2/)).toBeInTheDocument()
    })

    it('groups by phase in ChecklistPhase order, with category subheadings inside each phase', () => {
      const checklist = [
        item('q', 'Reporting', 'Quarterly return', 'quarterly'),
        item('s', 'Documentation', 'Pre-shipment inspection', 'pre-shipment'),
        item('i', 'Certifications', 'Register on portal', 'immediate'),
        item('p', 'Documentation', 'Pre-production sample', 'pre-production'),
      ]
      render(<Checklist {...defaultProps} checklist={checklist} />)

      const phaseHeadings = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
      expect(phaseHeadings).toEqual(['Immediate', 'Pre-production', 'Pre-shipment', 'Quarterly'])
    })

    it('keeps an immediate and a pre-shipment item of the same category in separate phase groups', () => {
      const checklist = [
        item('pre', 'Documentation', 'Pre-shipment paperwork', 'pre-shipment'),
        item('imm', 'Documentation', 'Immediate paperwork', 'immediate'),
      ]
      render(<Checklist {...defaultProps} checklist={checklist} />)

      const groups = screen.getAllByTestId('phase-group')
      expect(groups).toHaveLength(2)
      expect(within(groups[0]).getByRole('heading', { level: 3 })).toHaveTextContent('Immediate')
      expect(within(groups[0]).getByText('Documentation')).toBeInTheDocument()
      expect(within(groups[0]).getByText('Immediate paperwork')).toBeInTheDocument()
      expect(within(groups[0]).queryByText('Pre-shipment paperwork')).not.toBeInTheDocument()
      expect(within(groups[1]).getByRole('heading', { level: 3 })).toHaveTextContent('Pre-shipment')
      expect(within(groups[1]).getByText('Documentation')).toBeInTheDocument()
      expect(within(groups[1]).getByText('Pre-shipment paperwork')).toBeInTheDocument()
    })

    it('keeps the generator order of items inside a phase group', () => {
      const checklist = [
        item('1', 'Documentation', 'Zeta document', 'immediate'),
        item('2', 'Certifications', 'Alpha certificate', 'immediate'),
        item('3', 'Documentation', 'Beta document', 'immediate'),
      ]
      render(<Checklist {...defaultProps} checklist={checklist} />)

      const labels = screen.getAllByRole('checkbox').map(c => c.getAttribute('aria-label'))
      // Category blocks appear in order of first item; items keep their order inside each.
      expect(labels).toEqual(['Zeta document', 'Beta document', 'Alpha certificate'])
    })

    it('hides ticked items by default and shows them after choosing All items', () => {
      const checklist = [
        item('a', 'Documentation', 'Ticked document', 'immediate'),
        item('b', 'Documentation', 'Open document', 'pre-shipment'),
      ]
      render(<Checklist {...defaultProps} checklist={checklist} checkedItems={{ a: true }} />)

      expect(screen.queryByText('Ticked document')).not.toBeInTheDocument()
      expect(screen.getByText('Open document')).toBeInTheDocument()
      expect(screen.getByText(/1 open of 2/)).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'All items' }))
      expect(screen.getByText('Ticked document')).toBeInTheDocument()
      expect(screen.getByText('Open document')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Open items' }))
      expect(screen.queryByText('Ticked document')).not.toBeInTheDocument()
    })

    it('says all items are done when every item is ticked, and offers All items', () => {
      const checkedItems = { 'doc-1': true, 'doc-2': true, 'cert-1': true, 'cbam-1': true }
      render(<Checklist {...defaultProps} checkedItems={checkedItems} />)

      expect(screen.getByText(/all 4 items are done/i)).toBeInTheDocument()
      expect(screen.queryByText(/immediate actions/i)).not.toBeInTheDocument()
      expect(screen.queryByText('Commercial Invoice')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'All items' }))
      expect(screen.getByText('Commercial Invoice')).toBeInTheDocument()
    })

    it('shows the empty state, not "0 immediate actions", for an empty checklist', () => {
      render(<Checklist {...defaultProps} checklist={[]} />)

      expect(screen.getByText(/no checklist items/i)).toBeInTheDocument()
      expect(screen.queryByText(/immediate actions/i)).not.toBeInTheDocument()
    })

    it("Mark All in a phase group ticks only that group's items of the category", () => {
      const onToggleItem = vi.fn()
      const checklist = [
        item('imm', 'Documentation', 'Immediate paperwork', 'immediate'),
        item('pre', 'Documentation', 'Pre-shipment paperwork', 'pre-shipment'),
      ]
      render(<Checklist {...defaultProps} checklist={checklist} onToggleItem={onToggleItem} />)

      const first = screen.getAllByTestId('phase-group')[0]
      fireEvent.click(within(first).getByRole('button', { name: 'Mark All' }))

      expect(onToggleItem).toHaveBeenCalledTimes(1)
      expect(onToggleItem).toHaveBeenCalledWith('imm')
    })
  })
  describe('Generate checklist (1 credit)', () => {
    const UNKNOWN = '999999'
    const generateProps = () => ({ ...defaultProps, selectedHsCode: UNKNOWN })

    it('states its cost and makes no call until pressed', () => {
      const onGenerateAi = vi.fn(async (_key: string) => {})
      render(<Checklist {...generateProps()} onGenerateAi={onGenerateAi} />)
      expect(screen.getByRole('button', { name: 'Generate checklist (1 credit)' })).toBeInTheDocument()
      expect(onGenerateAi).not.toHaveBeenCalled()
    })

    it('calls once with a request key when pressed', async () => {
      const onGenerateAi = vi.fn(async (_key: string) => {})
      render(<Checklist {...generateProps()} onGenerateAi={onGenerateAi} />)
      fireEvent.click(screen.getByRole('button', { name: 'Generate checklist (1 credit)' }))
      await waitFor(() => expect(onGenerateAi).toHaveBeenCalledTimes(1))
      expect(onGenerateAi.mock.calls[0][0]).toMatch(/^[0-9a-f-]{36}$/i)
    })

    it('shows nothing for an HS code that is in the local database, or once generated', () => {
      const { rerender } = render(<Checklist {...defaultProps} selectedHsCode="0904.21" onGenerateAi={vi.fn()} />)
      expect(screen.queryByRole('button', { name: /Generate checklist/ })).not.toBeInTheDocument()
      rerender(<Checklist {...generateProps()} onGenerateAi={vi.fn()} aiGenerated />)
      expect(screen.queryByRole('button', { name: /Generate checklist/ })).not.toBeInTheDocument()
    })

    it('shows the refusal text and lets the button be pressed again with a new key', async () => {
      const refusal = new CreditRefusalError({ kind: 'NOT_ENOUGH_CREDITS', text: 'Not enough credits. This check costs 1 credit.', buyCredits: true })
      const onGenerateAi = vi.fn(async (_key: string) => { throw refusal })
      render(<Checklist {...generateProps()} onGenerateAi={onGenerateAi} />)
      fireEvent.click(screen.getByRole('button', { name: 'Generate checklist (1 credit)' }))
      expect(await screen.findByText('Not enough credits. This check costs 1 credit.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Generate checklist (1 credit)' }))
      await waitFor(() => expect(onGenerateAi).toHaveBeenCalledTimes(2))
      expect(onGenerateAi.mock.calls[1][0]).not.toBe(onGenerateAi.mock.calls[0][0])
    })

    it('reuses the key when a try failed without a refusal (the charge may have happened)', async () => {
      const onGenerateAi = vi.fn(async (_key: string) => { throw new Error('Could not generate the checklist. Try again.') })
      render(<Checklist {...generateProps()} onGenerateAi={onGenerateAi} />)
      fireEvent.click(screen.getByRole('button', { name: 'Generate checklist (1 credit)' }))
      await screen.findByText('Could not generate the checklist. Try again.')
      fireEvent.click(screen.getByRole('button', { name: 'Generate checklist (1 credit)' }))
      await waitFor(() => expect(onGenerateAi).toHaveBeenCalledTimes(2))
      expect(onGenerateAi.mock.calls[1][0]).toBe(onGenerateAi.mock.calls[0][0])
    })
  })
})
