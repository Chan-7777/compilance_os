import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { Shipments as ShipmentsScreen } from './Shipments'
import type { Shipment, CountryCode, GateCheckResult } from '@/types'
import { CBAM_LEVY_BASIS } from '@/data/cbam-price'
import { calculateRiskScore } from '@/utils/risk-scoring'
import userEvent from '@testing-library/user-event'
import { riskBand } from './ShipmentsList.helpers'

// 04-02: the list and the shipment page are two screens. App keeps the open id in the address;
// this wrapper keeps it in state so a test can click an opener and land on the page.
function Shipments(props: React.ComponentProps<typeof ShipmentsScreen>) {
  const [openId, setOpenId] = useState<string | null>(props.openShipmentId ?? null)
  return (
    <ShipmentsScreen
      {...props}
      openShipmentId={openId}
      onOpenShipment={id => { setOpenId(id); props.onOpenShipment?.(id) }}
    />
  )
}

// Only the network calls the tests drive are replaced; the rest of the module stays real.
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...actual,
    runGateCheck: vi.fn(), checkHSMismatch: vi.fn(), calculateLandedCost: vi.fn(), generateCustomsPayload: vi.fn(),
    classifyProductHSCode: vi.fn(), processInvoiceOCR: vi.fn(),
  }
})

import { runGateCheck, checkHSMismatch, calculateLandedCost, generateCustomsPayload, classifyProductHSCode, processInvoiceOCR } from '@/lib/api'
import { isoDatesIn, pageText } from '@/test/rendered-dates'

// The shipment's issued invoice is read through the shared loader; tests supply it.
vi.mock('@/lib/shipment-facts', async () => {
  const actual = await vi.importActual<typeof import('@/lib/shipment-facts')>('@/lib/shipment-facts')
  return { ...actual, loadShipmentFacts: vi.fn() }
})

import { loadShipmentFacts } from '@/lib/shipment-facts'

// Masters for the Add form: no buyers unless a test gives some.
vi.mock('@/lib/masters', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/masters')>()
  return { ...actual, loadMasters: vi.fn(async () => actual.NO_MASTERS) }
})

import { loadMasters, NO_MASTERS } from '@/lib/masters'
import type { ShipmentFacts } from '@/lib/shipment-facts'

// 04-07: the stages open by the current stage, which comes from the records of the shipment. By
// default the loaders are the real ones (as before); a test that needs the records settled
// calls settleRecords().
vi.mock('@/components/shipment/records', async () => {
  const actual = await vi.importActual<typeof import('@/components/shipment/records')>('@/components/shipment/records')
  return {
    ...actual,
    loadShipmentRow: vi.fn(actual.loadShipmentRow),
    loadInvoicesFor: vi.fn(actual.loadInvoicesFor),
    loadIgstClaimsFor: vi.fn(actual.loadIgstClaimsFor),
    loadBrcRecordsFor: vi.fn(actual.loadBrcRecordsFor),
    loadLineFiguresFor: vi.fn(actual.loadLineFiguresFor),
  }
})

import * as records from '@/components/shipment/records'

const recordLoaders = () => [
  records.loadShipmentRow, records.loadInvoicesFor, records.loadIgstClaimsFor, records.loadBrcRecordsFor, records.loadLineFiguresFor,
]
function settleRecords() {
  vi.mocked(records.loadShipmentRow).mockResolvedValue(null)
  vi.mocked(records.loadInvoicesFor).mockResolvedValue([])
  vi.mocked(records.loadIgstClaimsFor).mockResolvedValue([])
  vi.mocked(records.loadBrcRecordsFor).mockResolvedValue([])
  vi.mocked(records.loadLineFiguresFor).mockResolvedValue(null)
}

function factsOf(currency: string | null, description = 'Seamless steel tubes', hsCode = '73041900'): ShipmentFacts {
  return {
    invoiceNumber: 'INV-1', currency, fxRateInr: null, fxRateDate: null, buyerName: null, portOfLoading: null,
    portOfDischarge: null, destinationCountry: null, paymentTerms: null, incoterm: null, freightAmount: null,
    insuranceAmount: null,
    lines: [{ lineNo: 1, description, hsCode, amount: 1000, netWeightKg: null, grossWeightKg: null, packageCount: null, packageKind: null }],
  }
}

function gateResult(status: GateCheckResult['gate_status']): GateCheckResult {
  return {
    shipment_id: 'x',
    gate_status: status,
    blocking_reasons: status === 'blocked' ? ['Missing CoO'] : [],
    hs_validation: { valid: true, description: 'ok' } as GateCheckResult['hs_validation'],
    fta_eligibility: { eligible: false, agreement: 'None', saving_note: 'n/a' } as GateCheckResult['fta_eligibility'],
    coo_requirement: { required: false } as GateCheckResult['coo_requirement'],
    rules_of_origin: { applicable: false, rule_text: 'n/a' } as GateCheckResult['rules_of_origin'],
    checklist_progress: { completed_items: 0, total_items: 1, completion_percentage: 0, critical_pending: 0 } as GateCheckResult['checklist_progress'],
    checked_at: '2026-10-28T00:00:00Z',
  }
}

// 04-07: the tools live inside collapsible stages. These open a stage by its h2 button and
// a tool by its "Open {name}" button.
function openStage(title: string) {
  const heading = screen.getAllByRole('heading', { level: 2 }).find(h => h.textContent?.startsWith(title))
  const button = within(heading as HTMLElement).getByRole('button')
  if (button.getAttribute('aria-expanded') === 'false') fireEvent.click(button)
}
function openTool(name: string) {
  const button = screen.queryByRole('button', { name: `Open ${name}` })
  if (button) fireEvent.click(button)
}
// The pre-shipment compliance gate is a tool of the Checks stage.
function openGate() {
  openStage('Checks')
  openTool('compliance gate')
}

describe('Shipments', () => {
  beforeEach(() => {
    // back to the real loaders
    for (const f of recordLoaders()) vi.mocked(f).mockReset()
  })

  const mockShipments: Shipment[] = [
    {
      id: 'ship-1',
      name: 'Steel Export Batch 1',
      product: 'steel',
      country: 'EU',
      date: '2025-03-15',
      status: 'in_progress',
      riskScore: 65,
    },
    {
      id: 'ship-2',
      name: 'Textiles to UAE',
      product: 'textiles',
      country: 'UAE',
      date: '2025-04-01',
      status: 'pending',
      riskScore: 28,
    },
  ]

  const defaultProps = {
    shipments: mockShipments,
    selectedCountries: ['EU', 'UAE'] as CountryCode[],
    companyProfile: { name: 'Test Co', size: 'small' as const },
    checkedItems: {},
    onAddShipment: vi.fn(),
    onSelectShipment: vi.fn(),
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByText(/shipments/i)).toBeInTheDocument()
    })

    it('displays shipment list', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByText(/steel export batch 1/i)).toBeInTheDocument()
      expect(screen.getByText(/textiles to uae/i)).toBeInTheDocument()
    })
  })

  describe('Add Shipment', () => {
    it('renders add shipment button', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByRole('button', { name: 'Add shipment' })).toBeInTheDocument()
    })

    it('shows add shipment form when button clicked', () => {
      render(<Shipments {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))

      expect(screen.getByLabelText(/shipment name/i)).toBeInTheDocument()
      expect(screen.getByLabelText(/^product$/i)).toBeInTheDocument()
      expect(screen.getByLabelText(/destination/i)).toBeInTheDocument()
      expect(screen.getByLabelText('Date')).toBeInTheDocument()
    })

    it('calls onAddShipment with form data', () => {
      const onAddShipment = vi.fn()
      render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)

      // Open form: no product is chosen for the user
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      expect(screen.getByLabelText(/^product$/i)).toHaveValue('')

      // Fill form
      fireEvent.change(screen.getByLabelText(/shipment name/i), {
        target: { value: 'New Test Shipment' },
      })
      fireEvent.change(screen.getByLabelText(/^product$/i), {
        target: { value: 'steel' },
      })
      fireEvent.change(screen.getByLabelText(/destination/i), {
        target: { value: 'EU' },
      })
      fireEvent.change(screen.getByLabelText('Date'), {
        target: { value: '01/05/2025' },
      })

      // Submit
      fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))

      expect(onAddShipment).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'New Test Shipment',
          product: 'steel',
          country: 'EU',
          date: '2025-05-01',
        })
      )
    })
  })

  describe('Buyer from Masters (COLL-04)', () => {
    it('picking a buyer links the new shipment to it; typing over the name unlinks it', async () => {
      vi.mocked(loadMasters).mockResolvedValue({
        ...NO_MASTERS,
        buyers: [{ id: 'b1', name: 'Acme GmbH', address: '1 Harbour Road', country: 'Germany', taxId: 'DE1', paymentTerms: null, currency: null, incoterm: null }],
      })
      const onAddShipment = vi.fn()
      render(<Shipments {...defaultProps} companyId="c1" onAddShipment={onAddShipment} />)
      const fill = () => {
        fireEvent.change(screen.getByLabelText(/shipment name/i), { target: { value: 'N' } })
        fireEvent.change(screen.getByLabelText(/^product$/i), { target: { value: 'steel' } })
        fireEvent.change(screen.getByLabelText(/destination/i), { target: { value: 'EU' } })
        fireEvent.change(screen.getByLabelText('Date'), { target: { value: '01/05/2025' } })
      }

      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      fill()
      fireEvent.change(await screen.findByLabelText('Buyer from Masters'), { target: { value: 'b1' } })
      expect(screen.getByLabelText('Buyer name')).toHaveValue('Acme GmbH')
      expect(screen.getByText('Germany · 1 Harbour Road · Tax ID DE1')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))
      expect(onAddShipment).toHaveBeenLastCalledWith(expect.objectContaining({ buyerName: 'Acme GmbH', buyerId: 'b1' }))

      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      fill()
      fireEvent.change(await screen.findByLabelText('Buyer from Masters'), { target: { value: 'b1' } })
      // "Use it" on a typed near-duplicate picks the master without listing it twice.
      fireEvent.change(screen.getByLabelText('Buyer name'), { target: { value: 'acme gmbh.' } })
      fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
      expect(screen.getByLabelText('Buyer from Masters')).toHaveValue('b1')
      expect(screen.getAllByRole('option', { name: 'Acme GmbH · Germany' })).toHaveLength(1)
      fireEvent.change(screen.getByLabelText('Buyer name'), { target: { value: 'Globex' } })
      expect(screen.getByText('Add Globex to Masters?')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))
      expect(onAddShipment).toHaveBeenLastCalledWith(expect.objectContaining({ buyerName: 'Globex' }))
      expect(onAddShipment.mock.lastCall?.[0]).not.toHaveProperty('buyerId')
    })
  })

  describe('Shipment Card', () => {
    it('displays shipment name', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByText(/steel export batch 1/i)).toBeInTheDocument()
    })

    it('displays shipment status as a sentence-case word', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByText('In progress')).toBeInTheDocument()
      expect(screen.getByText('Pending')).toBeInTheDocument()
    })

    it('displays shipment date in the one display format, never the raw ISO string', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByText('15 Mar 2025')).toBeInTheDocument()
      expect(screen.getByText('1 Apr 2025')).toBeInTheDocument()
      expect(screen.queryByText(/2025-03-15/)).not.toBeInTheDocument()
    })

    it('displays the computed destination risk for each shipment, not the stored score', () => {
      render(<Shipments {...defaultProps} />)
      const eu = String(calculateRiskScore('steel', 'EU', defaultProps.companyProfile).score)
      const uae = String(calculateRiskScore('textiles', 'UAE', defaultProps.companyProfile).score)
      expect(screen.getAllByText(eu).length).toBeGreaterThan(0)
      expect(screen.getAllByText(uae).length).toBeGreaterThan(0)
      // one column header; the label is not repeated on every row
      expect(screen.getAllByText('Destination risk')).toHaveLength(1)
    })

    it('displays country information', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByText(/European Union/)).toBeInTheDocument()
      expect(screen.getByText(/United Arab Emirates/)).toBeInTheDocument()
    })
  })

  describe('Shipment value currency', () => {
    function expand(value: number, valueCurrency?: string) {
      const s: Shipment = { ...mockShipments[0], shipmentValue: value, valueCurrency }
      render(<Shipments {...defaultProps} shipments={[s]} />)
      fireEvent.click(screen.getByText(/steel export batch 1/i))
      openStage('Order') // 04-07: the shipment value is a detail of the Order stage
    }

    it('a USD shipment prints USD, not ₹', () => {
      expand(48500, 'USD')
      expect(screen.getByText('USD 48,500')).toBeInTheDocument()
      expect(screen.queryByText('₹48,500')).not.toBeInTheDocument()
    })

    it('an INR shipment prints ₹', () => {
      expand(500000, 'INR')
      expect(screen.getByText('₹5,00,000')).toBeInTheDocument()
    })
  })

  describe('Shipment Selection', () => {
    it('calls onSelectShipment when shipment clicked', () => {
      const onSelectShipment = vi.fn()
      render(<Shipments {...defaultProps} onSelectShipment={onSelectShipment} />)

      fireEvent.click(screen.getByText(/steel export batch 1/i))

      expect(onSelectShipment).toHaveBeenCalledWith('ship-1')
    })
  })

  describe('Empty State', () => {
    it('shows message when no shipments', () => {
      render(<Shipments {...defaultProps} shipments={[]} />)
      expect(screen.getByText(/no shipments/i)).toBeInTheDocument()
    })

    it('shows call to action in empty state', () => {
      render(<Shipments {...defaultProps} shipments={[]} />)
      // the header action (primary) and the empty state's own (secondary), both 'Add shipment'
      const adds = screen.getAllByRole('button', { name: 'Add shipment' })
      expect(adds.map(b => b.getAttribute('data-variant'))).toEqual(['primary', 'secondary'])
    })
  })

  describe('Form Validation', () => {
    it('disables create button when form incomplete', () => {
      render(<Shipments {...defaultProps} />)

      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))

      const createButton = screen.getByRole('button', { name: 'Save shipment' })
      expect(createButton).toBeDisabled()
    })
  })

  describe('Gate before Customs only (FIX-08)', () => {
    const base: Shipment = { id: 'g1', name: 'Gate Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', gateStatus: 'pending' }
    // 04-07: the gate is a tool of the Checks stage; open the stage and the tool.
    const open = (s: Shipment, extra: Partial<React.ComponentProps<typeof Shipments>> = {}) => {
      render(<Shipments {...defaultProps} shipments={[s]} {...extra} />)
      fireEvent.click(screen.getByText(s.name))
      openGate()
    }

    beforeEach(() => {
      vi.mocked(runGateCheck).mockReset()
      vi.mocked(checkHSMismatch).mockReset()
    })

    it('a delivered shipment shows the stored gate status and no Run button', () => {
      open({ ...base, name: 'Delivered Lot', status: 'delivered', gateStatus: 'approved' })
      expect(screen.queryByRole('button', { name: /run compliance check/i })).not.toBeInTheDocument()
      expect(screen.getByText('Gate status on file: Approved')).toBeInTheDocument()
      expect(screen.getByText('Past Customs: the gate check is not run again.')).toBeInTheDocument()
    })

    it('a pending shipment with a shipping bill is past Customs', () => {
      open({ ...base, name: 'Billed Lot', shippingBillNo: 'SB-1', gateStatus: 'blocked' })
      expect(screen.queryByRole('button', { name: /run compliance check/i })).not.toBeInTheDocument()
      expect(screen.getByText('Gate status on file: Blocked')).toBeInTheDocument()
    })

    // Q11 (04-07): past Customs with no passed gate, Checks says the check was not run and offers no primary.
    it('an in_transit shipment is past Customs and a pending gate reads not run before Customs', () => {
      open({ ...base, name: 'Transit Lot', status: 'in_transit', gateStatus: 'pending' })
      expect(screen.queryByRole('button', { name: /run compliance check/i })).not.toBeInTheDocument()
      expect(screen.getAllByText('Compliance check was not run before Customs.').length).toBeGreaterThanOrEqual(1)
      expect(screen.queryByText(/Pending \(not cleared before Customs\)/)).not.toBeInTheDocument()
    })

    // Q1 (04-07, T-04-20): a stored blocked gate after a reload shows the stored status and never invented reasons.
    it('a blocked gate after Customs says the reasons were not saved, with no reasons and no run button', () => {
      open({ ...base, name: 'Billed Blocked Lot', shippingBillNo: 'SB-9', gateStatus: 'blocked' })
      expect(screen.queryByRole('button', { name: /run compliance check/i })).not.toBeInTheDocument()
      expect(screen.getByText('Gate status on file: Blocked')).toBeInTheDocument()
      expect(screen.getByText('The stored result stands. The reasons were not saved.')).toBeInTheDocument()
      expect(screen.getAllByText('Gate blocked. Reasons were not saved.').length).toBeGreaterThanOrEqual(1)
      expect(screen.queryByText(/Blocking reasons/i)).not.toBeInTheDocument()
    })

    it('a blocked gate before Customs after a reload says to run the check again and offers it', () => {
      open({ ...base, name: 'Reloaded Lot', gateStatus: 'blocked' })
      expect(screen.getAllByText('Gate blocked. Run the check again to see why.').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByRole('button', { name: /run compliance check/i })).toBeInTheDocument()
      expect(screen.queryByText(/Blocking reasons/i)).not.toBeInTheDocument()
    })

    it('a pending shipment with no gate result opens the Checks stage and the gate by itself, with the one primary', async () => {
      settleRecords()
      render(<Shipments {...defaultProps} shipments={[base]} />)
      fireEvent.click(screen.getByText(base.name))
      const run = await screen.findByRole('button', { name: 'Run compliance check' })
      expect(run).toHaveAttribute('data-variant', 'primary')
      expect(screen.getByRole('button', { name: 'Close compliance gate' })).toHaveAttribute('aria-expanded', 'true')
    })

    it('when Checks is not the current stage the same button is secondary', async () => {
      // A pre-Customs shipment whose gate passed: the current stage moves on (an invoice is not linked, so Docs is
      // unknown only while loading; with settled records Docs is the current stage).
      settleRecords()
      render(<Shipments {...defaultProps} shipments={[{ ...base, gateStatus: 'approved' }]} />)
      fireEvent.click(screen.getByText(base.name))
      await waitFor(() => expect(document.querySelector('nav[aria-label="Shipment pipeline"] [aria-current="step"]')).not.toBeNull())
      expect(document.querySelector('nav[aria-label="Shipment pipeline"] [aria-current="step"]')).toHaveTextContent('Docs')
      openGate()
      expect(screen.getByRole('button', { name: 'Run compliance check' })).toHaveAttribute('data-variant', 'secondary')
    })

    it('a pending shipment without a shipping bill offers the gate and stores the result', async () => {
      vi.mocked(runGateCheck).mockResolvedValue(gateResult('blocked'))
      const onGateResult = vi.fn().mockResolvedValue(true)
      open(base, { onGateResult })
      fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
      await waitFor(() => expect(onGateResult).toHaveBeenCalledTimes(1))
      expect(onGateResult).toHaveBeenCalledWith('g1', 'blocked')
    })

    it('a failed save shows an alert with Retry that saves again', async () => {
      vi.mocked(runGateCheck).mockResolvedValue(gateResult('approved'))
      const onGateResult = vi.fn().mockResolvedValue(false)
      open(base, { onGateResult })
      fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent("Couldn't save the gate result.")
      fireEvent.click(screen.getByRole('button', { name: /^retry$/i }))
      await waitFor(() => expect(onGateResult).toHaveBeenCalledTimes(2))
      expect(onGateResult).toHaveBeenLastCalledWith('g1', 'approved')
      expect(runGateCheck).toHaveBeenCalledTimes(1)
    })
  })

  describe('CBAM levy names its basis (FIX-31)', () => {
    const eu: Shipment = { id: 'cb1', name: 'Steel Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', hsCode: '72081000' }

    beforeEach(() => {
      vi.mocked(runGateCheck).mockReset()
      vi.mocked(loadShipmentFacts).mockReset()
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
    })

    it('prints the basis under the levy figure', async () => {
      vi.mocked(runGateCheck).mockResolvedValue({
        ...gateResult('pending'),
        cbam_scope: { applies: true, sector: 'Iron and steel', co2e_tonnes: 10, estimated_levy_eur: 823, emissions_formatted: '10.0 tCO2e' },
      })
      render(<Shipments {...defaultProps} shipments={[eu]} />)
      fireEvent.click(screen.getByText(eu.name))
      openGate()
      fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
      expect(await screen.findByText(/823 CBAM levy/)).toBeInTheDocument()
      expect(screen.getByText(CBAM_LEVY_BASIS.label)).toBeInTheDocument()
    })

    it('prints no levy basis when there is no levy figure', async () => {
      vi.mocked(runGateCheck).mockResolvedValue({
        ...gateResult('pending'),
        cbam_scope: { applies: true, sector: 'Iron and steel' },
      })
      render(<Shipments {...defaultProps} shipments={[eu]} />)
      fireEvent.click(screen.getByText(eu.name))
      openGate()
      fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
      expect(await screen.findByText(/EU CBAM required/)).toBeInTheDocument()
      expect(screen.queryByText(CBAM_LEVY_BASIS.label)).not.toBeInTheDocument()
    })

    // The declaration is the EU side's obligation (FIX-22). The penalty sentence
    // is left for the lawyer and must not change here.
    it('does not tell the exporter to submit an emissions declaration', async () => {
      vi.mocked(runGateCheck).mockResolvedValue({
        ...gateResult('pending'),
        cbam_scope: { applies: true, sector: 'Iron and steel' },
      })
      const { container } = render(<Shipments {...defaultProps} shipments={[eu]} />)
      fireEvent.click(screen.getByText(eu.name))
      openGate()
      fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
      expect(await screen.findByText(/EU CBAM required/)).toBeInTheDocument()
      expect(container.textContent).not.toMatch(/submit embedded emissions declaration/i)
      expect(container.textContent).not.toMatch(/CBAM portal/i)
      expect(screen.getByText('Non-compliance: penalty up to 3× carbon price per tCO₂e.')).toBeInTheDocument()
    })
  })

  describe('FTA line in the Gate says what is in force (FIX-18)', () => {
    const eu: Shipment = { id: 'ft1', name: 'Fta Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', hsCode: '72081000' }
    // 04-09: the FTA eligibility panel repeats the gate's FTA line in its result line, so these read the gate panel only.
    const gateBody = () => within(document.getElementById('tool-gate-body') as HTMLElement)
    const runWith = async (fta: Partial<GateCheckResult['fta_eligibility']>) => {
      vi.mocked(runGateCheck).mockResolvedValue({
        ...gateResult('pending'),
        fta_eligibility: { eligible: false, in_force: false, agreement: 'x', mfn_rate: null, preferential_rate: null, potential_savings: null, ...fta },
      })
      render(<Shipments {...defaultProps} shipments={[eu]} />)
      fireEvent.click(screen.getByText(eu.name))
      openGate()
      fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
      await gateBody().findByText('FTA eligibility')
    }

    beforeEach(() => {
      vi.mocked(runGateCheck).mockReset()
      vi.mocked(loadShipmentFacts).mockReset()
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
    })

    it('no FTA in force: says so and prints no Pref rate line', async () => {
      await runWith({
        agreement: 'No FTA in force', mfn_rate: null, preferential_rate: null,
        saving_note: "No FTA in force with this destination; the importing country's standard (MFN) duty applies.",
      })
      expect(gateBody().getByText('No FTA in force')).toBeInTheDocument()
      expect(screen.queryByText(/Pref/)).not.toBeInTheDocument()
      expect(screen.queryByText(/India-EU/)).not.toBeInTheDocument()
    })

    it('a stale rate pair on a not-in-force result is still not printed', async () => {
      await runWith({ agreement: 'No FTA in force', mfn_rate: 7.5, preferential_rate: 0, saving_note: 'No FTA in force with this destination.' })
      expect(screen.queryByText(/Pref/)).not.toBeInTheDocument()
    })

    it('in force without loaded rates: names the agreement and says the rate depends on the HS line', async () => {
      await runWith({
        in_force: true, agreement: 'India-UK CETA',
        saving_note: "In force; the preferential rate depends on the HS line. Check the partner's official tariff tool.",
      })
      expect(gateBody().getByText(/India-UK CETA/)).toBeInTheDocument()
      expect(screen.getByText(/the preferential rate depends on the HS line/)).toBeInTheDocument()
      expect(screen.queryByText(/Pref:/)).not.toBeInTheDocument()
    })

    it('in force with a loaded row: prints the rate line and labels it indicative', async () => {
      await runWith({
        in_force: true, eligible: true, agreement: 'India-UAE CEPA', mfn_rate: 5, preferential_rate: 0,
        saving_note: '(indicative: the preferential rate is not yet from a published schedule)',
      })
      expect(screen.getByText(/MFN: 5% → Pref: 0%/)).toBeInTheDocument()
      expect(screen.getByText(/indicative/)).toBeInTheDocument()
    })
  })

  describe('Destination risk is computed, not read from the stored column (FIX-16)', () => {
    const profile = defaultProps.companyProfile
    const computed = calculateRiskScore('steel', 'EU', profile).score
    const stored: Shipment = { id: 'dr1', name: 'Risk Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', riskScore: 36 }

    it('precondition: the computed score differs from the stored 36', () => {
      expect(computed).not.toBe(36)
    })

    it('the list row shows the computed score under "Destination risk" and never the stored one', () => {
      render(<Shipments {...defaultProps} shipments={[stored]} />)
      expect(screen.getByRole('columnheader', { name: 'Destination risk' })).toBeInTheDocument()
      expect(screen.queryByText(String(computed)) !== null).toBe(true)
      expect(screen.queryByText('36')).not.toBeInTheDocument()
    })

    it('the shipment page has a "Destination risk" heading with N/100 and no "Risk Score" heading', () => {
      render(<Shipments {...defaultProps} shipments={[stored]} />)
      fireEvent.click(screen.getByText(stored.name))
      openStage('Order')
      // the summary label (the list's column header is on the other screen)
      expect(screen.getAllByText('Destination risk')).toHaveLength(1)
      expect(screen.getByText(`${computed}/100`)).toBeInTheDocument()
      expect(screen.queryByText('36/100')).not.toBeInTheDocument()
      expect(screen.queryByText('Risk Score')).not.toBeInTheDocument()
    })

    it('a shipment with no stored score still shows the computed one', () => {
      render(<Shipments {...defaultProps} shipments={[{ ...stored, riskScore: undefined }]} />)
      expect(screen.getByText(String(computed))).toBeInTheDocument()
    })

    it('at 390px the card has a Destination risk line holding the computed score', () => {
      const original = window.innerWidth
      window.innerWidth = 390
      render(<Shipments {...defaultProps} shipments={[stored]} />)
      const label = screen.getByText('Destination risk')
      expect(label.parentElement).toContainElement(screen.getByText(String(computed)))
      window.innerWidth = original
    })

    it('says what the number is not: a rating of the destination, not of the exporter', () => {
      render(<Shipments {...defaultProps} shipments={[stored]} />)
      expect(screen.getByText(String(computed))).toHaveAttribute('title', expect.stringMatching(/not a rating of your own compliance/i))
    })
  })

  describe('Landed cost uses the shipment currency and fails visibly (FIX-14)', () => {
    const eur: Shipment = { id: 'lc1', name: 'Euro Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', hsCode: '7304', shipmentValue: 1000, valueCurrency: 'EUR' }
    const lcResult = {
      duties: [{ amount: 50, currency: 'EUR', description: 'Customs duty', type: 'duty' }],
      taxes: [], fees: [], total_duties: 50, total_taxes: 0, total_fees: 0, grand_total: 1050, currency: 'EUR',
    }
    // 04-07: Landed cost is a tool of the Order stage; open the stage, then the tool.
    const open = (s: Shipment) => {
      render(<Shipments {...defaultProps} shipments={[s]} />)
      fireEvent.click(screen.getByText(s.name))
      openStage('Order')
      openTool('landed cost')
    }
    const calcButton = () => screen.getByRole('button', { name: /calculate landed cost|calculating/i })

    beforeEach(() => {
      vi.mocked(calculateLandedCost).mockReset()
      vi.mocked(loadShipmentFacts).mockReset()
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
    })

    it('asks for the landed cost in the shipment currency, not INR', async () => {
      vi.mocked(calculateLandedCost).mockResolvedValue(lcResult)
      open(eur)
      fireEvent.click(calcButton())
      await waitFor(() => expect(calculateLandedCost).toHaveBeenCalledTimes(1))
      expect(calculateLandedCost).toHaveBeenCalledWith('7304', 1000, 'EU', 'IN', 'EUR')
      expect(await screen.findByText('EUR 1,050')).toBeInTheDocument()
    })

    it('a failure shows an alert with Retry; Retry repeats the same call and a success clears the alert', async () => {
      vi.mocked(calculateLandedCost).mockRejectedValueOnce(new Error('Anthropic credit balance too low SECRET_NAME'))
      vi.mocked(calculateLandedCost).mockResolvedValueOnce(lcResult)
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      open(eur)
      fireEvent.click(calcButton())
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Landed cost is unavailable right now.')
      expect(alert).not.toHaveTextContent('Anthropic')
      expect(alert).not.toHaveTextContent('SECRET_NAME')
      expect(spy).toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: /retry landed cost/i }))
      await waitFor(() => expect(calculateLandedCost).toHaveBeenCalledTimes(2))
      expect(vi.mocked(calculateLandedCost).mock.calls[1]).toEqual(vi.mocked(calculateLandedCost).mock.calls[0])
      expect(await screen.findByText('EUR 1,050')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      spy.mockRestore()
    })

    it('while a call is pending the button is disabled and a second click does not call again', async () => {
      vi.mocked(calculateLandedCost).mockReturnValue(new Promise(() => {}))
      open(eur)
      fireEvent.click(calcButton())
      await waitFor(() => expect(calcButton()).toBeDisabled())
      fireEvent.click(calcButton())
      expect(calculateLandedCost).toHaveBeenCalledTimes(1)
    })

    it('a shipment with no currency is not sent and says the currency is needed', () => {
      open({ ...eur, valueCurrency: undefined })
      expect(screen.getByText("Set the shipment's currency to calculate landed cost.")).toBeInTheDocument()
      fireEvent.click(calcButton())
      expect(calculateLandedCost).not.toHaveBeenCalled()
    })
  })

  describe('HS mismatch check sends the real product and fails visibly (FIX-14)', () => {
    const hsShip: Shipment = { id: 'h1', name: 'Hs Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', hsCode: '7304.19', shipmentValue: 5000, valueCurrency: 'USD' }
    // 04-07: the HS code check is a tool of the Checks stage.
    const open = (s: Shipment = hsShip) => {
      render(<Shipments {...defaultProps} shipments={[s]} />)
      fireEvent.click(screen.getByText(s.name))
      openStage('Checks')
      openTool('HS code check')
    }
    const checkButton = () => screen.getByRole('button', { name: /check hs code|analysing|re-check/i })
    const hsResult = { mismatch: false, risk: 'clear' as const, confidence: 90, currentCode: { code: '7304', description: 'Tubes' }, suggestedCodes: [], findings: [], penaltyRisk: '', summary: 'Looks right' }

    beforeEach(() => {
      vi.mocked(checkHSMismatch).mockReset()
      vi.mocked(loadShipmentFacts).mockReset()
    })

    it('sends the invoice line description, never the category id', async () => {
      vi.mocked(loadShipmentFacts).mockResolvedValue(factsOf('USD'))
      vi.mocked(checkHSMismatch).mockResolvedValue(hsResult)
      open()
      fireEvent.click(checkButton())
      await waitFor(() => expect(checkHSMismatch).toHaveBeenCalledTimes(1))
      const payload = vi.mocked(checkHSMismatch).mock.calls[0][0]
      expect(payload.productDescription).toBe('Seamless steel tubes')
      expect(payload.productDescription).not.toBe('steel')
    })

    it('sends invoiceValue only when the invoice currency is USD', async () => {
      vi.mocked(checkHSMismatch).mockResolvedValue(hsResult)
      vi.mocked(loadShipmentFacts).mockResolvedValue(factsOf('EUR'))
      open({ ...hsShip, valueCurrency: 'EUR' })
      fireEvent.click(checkButton())
      await waitFor(() => expect(checkHSMismatch).toHaveBeenCalledTimes(1))
      expect(vi.mocked(checkHSMismatch).mock.calls[0][0]).not.toHaveProperty('invoiceValue')
    })

    it('sends invoiceValue for a USD invoice', async () => {
      vi.mocked(checkHSMismatch).mockResolvedValue(hsResult)
      vi.mocked(loadShipmentFacts).mockResolvedValue(factsOf('USD'))
      open()
      fireEvent.click(checkButton())
      await waitFor(() => expect(checkHSMismatch).toHaveBeenCalledTimes(1))
      expect(vi.mocked(checkHSMismatch).mock.calls[0][0]).toMatchObject({ invoiceValue: 5000, destinationCountry: 'EU' })
    })

    it('without an invoice it falls back to the shipment currency for the USD rule', async () => {
      vi.mocked(checkHSMismatch).mockResolvedValue(hsResult)
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
      open({ ...hsShip, hsCode: '0904.21', valueCurrency: 'INR' })
      fireEvent.click(checkButton())
      await waitFor(() => expect(checkHSMismatch).toHaveBeenCalledTimes(1))
      const payload = vi.mocked(checkHSMismatch).mock.calls[0][0]
      expect(payload).not.toHaveProperty('invoiceValue')
      expect(payload.productDescription).not.toBe('steel')
      expect(payload.productDescription.length).toBeGreaterThan(0)
    })

    it('with no description available the check is disabled and says why', async () => {
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
      open({ ...hsShip, hsCode: '999999' })
      expect(await screen.findByText("Add a product description on the shipment's invoice to run this check.")).toBeInTheDocument()
      expect(checkButton()).toBeDisabled()
      expect(checkHSMismatch).not.toHaveBeenCalled()
    })

    it('a failed check shows a neutral alert with Retry that calls again; success clears it', async () => {
      vi.mocked(loadShipmentFacts).mockResolvedValue(factsOf('USD'))
      vi.mocked(checkHSMismatch).mockRejectedValueOnce(new Error('Your credit balance is too low to access the Anthropic API'))
      vi.mocked(checkHSMismatch).mockResolvedValueOnce(hsResult)
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      open()
      fireEvent.click(checkButton())
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('This check is unavailable right now.')
      expect(alert).not.toHaveTextContent(/anthropic|credit/i)
      expect(spy).toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: /retry hs code check/i }))
      await waitFor(() => expect(checkHSMismatch).toHaveBeenCalledTimes(2))
      expect(vi.mocked(checkHSMismatch).mock.calls[1][0]).toEqual(vi.mocked(checkHSMismatch).mock.calls[0][0])
      expect(await screen.findByText('Code looks correct')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      spy.mockRestore()
    })

    it('a second click while the request is in flight does not start another', async () => {
      vi.mocked(loadShipmentFacts).mockResolvedValue(factsOf('USD'))
      vi.mocked(checkHSMismatch).mockReturnValue(new Promise(() => {}))
      open()
      fireEvent.click(checkButton())
      await waitFor(() => expect(checkHSMismatch).toHaveBeenCalledTimes(1))
      expect(checkButton()).toBeDisabled()
      fireEvent.click(checkButton())
      expect(checkHSMismatch).toHaveBeenCalledTimes(1)
    })
  })

  describe('ICEGATE draft is built from the shipment and labelled a sample (FIX-15)', () => {
    const cf: Shipment = { id: 'cf1', name: 'Customs Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', hsCode: '7304', shipmentValue: 1000, valueCurrency: 'EUR' }
    const draft = {
      status: 'payload_ready' as const, reference_number: null, live_submission: false, icegate_job_number: null, draft_job_number: 1234567,
      icegate_response: null, payload: { master: { portOfDischarge: null } }, sample: true,
      missing: ['Container number', 'DSC signature'], schema_version: 'CACHE01 v1.1 (Jan 2026)', note: 'Draft only.', timestamp: '2026-10-29T00:00:00Z',
    }
    const open = (s: Shipment = cf) => {
      render(<Shipments {...defaultProps} shipments={[s]} />)
      fireEvent.click(screen.getByText(s.name))
      // 04-08: the ICEGATE payload is a tool of the Customs stage.
      openStage('Customs')
      openTool('ICEGATE payload')
    }
    // 04-08: the TReDS request is in Realisation, under Post-shipment finance.
    const openFinance = () => {
      openStage('Realisation')
      openTool('post-shipment finance')
    }
    const generateButton = () => screen.getByRole('button', { name: /generate filing payload|generating payload/i })

    beforeEach(() => {
      vi.mocked(generateCustomsPayload).mockReset()
      vi.mocked(loadShipmentFacts).mockReset()
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
    })

    it('sends the shipment together with the facts from its issued invoice', async () => {
      const facts = factsOf('EUR')
      vi.mocked(loadShipmentFacts).mockResolvedValue(facts)
      vi.mocked(generateCustomsPayload).mockResolvedValue(draft)
      open()
      fireEvent.click(generateButton())
      await waitFor(() => expect(generateCustomsPayload).toHaveBeenCalledTimes(1))
      expect(vi.mocked(generateCustomsPayload).mock.calls[0][0]).toMatchObject({ id: 'cf1' })
      expect(vi.mocked(generateCustomsPayload).mock.calls[0][1]).toEqual(facts)
    })

    it('a sample draft says "Sample - not for filing" and lists what is missing', async () => {
      vi.mocked(generateCustomsPayload).mockResolvedValue(draft)
      open()
      fireEvent.click(generateButton())
      expect(await screen.findByText('Sample - not for filing')).toBeInTheDocument()
      expect(screen.getByText(/Missing:/)).toHaveTextContent('Container number')
      expect(screen.getByText(/Missing:/)).toHaveTextContent('DSC signature')
    })

    it('a response without the sample flag is still shown as a sample', async () => {
      const old: Partial<typeof draft> = { ...draft }
      delete old.sample
      delete old.missing
      vi.mocked(generateCustomsPayload).mockResolvedValue(old as typeof draft)
      open()
      fireEvent.click(generateButton())
      expect(await screen.findByText('Sample - not for filing')).toBeInTheDocument()
    })

    it('a failure shows a fixed alert with Retry; the detail stays out of the screen', async () => {
      vi.mocked(generateCustomsPayload).mockRejectedValueOnce(new Error('ICEGATE token error: 401 SECRET_NAME'))
      vi.mocked(generateCustomsPayload).mockResolvedValueOnce(draft)
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
      open()
      fireEvent.click(generateButton())
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('The customs draft could not be prepared right now.')
      expect(alert).not.toHaveTextContent('SECRET_NAME')
      expect(spy).toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: /retry icegate payload/i }))
      await waitFor(() => expect(generateCustomsPayload).toHaveBeenCalledTimes(2))
      expect(await screen.findByText('Sample - not for filing')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      spy.mockRestore()
    })

    it('a payload_ready draft shows the Sample label and Missing list and no TReDS request panel (FIX-21)', async () => {
      vi.mocked(generateCustomsPayload).mockResolvedValue(draft)
      open()
      fireEvent.click(generateButton())
      expect(await screen.findByText('Sample - not for filing')).toBeInTheDocument()
      expect(screen.getByText(/Missing:/)).toHaveTextContent('Container number')
      openFinance()
      expect(screen.queryByText('Prepare TReDS Financing Request')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /generate treds request/i })).not.toBeInTheDocument()
    })

    it('a submitted filing still shows the TReDS request panel', async () => {
      vi.mocked(generateCustomsPayload).mockResolvedValue({ ...draft, status: 'submitted', reference_number: 'SB-2026-1234567', icegate_job_number: 1234567, sample: false, missing: [] })
      open()
      fireEvent.click(generateButton())
      await waitFor(() => expect(generateCustomsPayload).toHaveBeenCalledTimes(1))
      openFinance()
      expect(await screen.findByText('Prepare TReDS Financing Request')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /generate treds request/i })).toBeInTheDocument()
      expect(screen.queryByText('Sample - not for filing')).not.toBeInTheDocument()
    })

    // Characterisation (04-08): written against the screen before the TReDS panel moved. The request is offered
    // only for a filing ICEGATE accepted; with no ICEGATE reference the handler says so and sends nothing.
    it('a submitted filing with no ICEGATE reference answers the request with the draft sentence', async () => {
      vi.mocked(generateCustomsPayload).mockResolvedValue({ ...draft, status: 'submitted', reference_number: null, sample: false, missing: [] })
      open()
      fireEvent.click(generateButton())
      await waitFor(() => expect(generateCustomsPayload).toHaveBeenCalledTimes(1))
      openFinance()
      fireEvent.click(await screen.findByRole('button', { name: /generate treds request/i }))
      expect(await screen.findByText('TReDS needs a submitted shipping bill. This filing is still a draft with no ICEGATE reference.')).toBeInTheDocument()
      expect(screen.queryByText('Request Recorded')).not.toBeInTheDocument()
    })
  })

  describe('Needs-action first (FIX-07)', () => {
    const mk = (id: string, over: Partial<Shipment>): Shipment => ({
      id, name: `Lot ${id}`, product: 'steel', country: 'EU', date: '2026-10-01', status: 'in_progress', gateStatus: 'approved', ...over,
    })

    it('renders the blocked shipment first even when it is last in the props', () => {
      const list = [
        mk('ok', { date: '2026-10-09' }),
        mk('pend', { gateStatus: 'pending' }),
        mk('blk', { gateStatus: 'blocked', date: '2026-01-01' }),
      ]
      render(<Shipments {...defaultProps} shipments={list} />)
      const order = ['Lot blk', 'Lot pend', 'Lot ok'].map(n => screen.getByText(n))
      for (let i = 0; i < order.length - 1; i++) {
        expect(order[i].compareDocumentPosition(order[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
    })
  })

  describe('Shipments table (02.4-04)', () => {
    const original = window.innerWidth
    afterEach(() => { window.innerWidth = original })
    const bodyRows = () => within(screen.getByRole('table', { name: 'Shipments' })).getAllByRole('row').slice(1)
    // sortShipmentsForList puts the pending Textiles shipment before the in-progress Steel one
    const rowNamed = (name: string) => bodyRows().find(r => within(r).queryByRole('button', { name }))!

    it('at 1280px the table has the six columns in order and no Actions column', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      const heads = within(screen.getByRole('table', { name: 'Shipments' })).getAllByRole('columnheader').map(h => h.textContent)
      expect(heads).toEqual(['Shipment', 'Destination', 'Date', 'Status', 'Checks', 'Destination risk'])
      expect(screen.queryByRole('columnheader', { name: /actions/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('columnheader', { name: /value|buyer|hs/i })).not.toBeInTheDocument()
    })

    it('the Shipment column is first, at least 200px, and Checks at least 160px wide', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByRole('columnheader', { name: 'Shipment' })).toHaveStyle({ minWidth: '200px' })
      expect(screen.getByRole('columnheader', { name: 'Checks' })).toHaveStyle({ minWidth: '160px' })
      expect(screen.getByRole('columnheader', { name: 'Destination risk' })).toHaveStyle({ textAlign: 'right' })
    })

    it('the table sits in the scrolling ds-table-wrap frame', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.getByRole('table', { name: 'Shipments' }).closest('.ds-table-wrap')).not.toBeNull()
    })

    it('one body row per shipment, product label under the name, country chip and name', () => {
      render(<Shipments {...defaultProps} />)
      expect(bodyRows()).toHaveLength(2)
      const row = rowNamed('Steel Export Batch 1')
      expect(within(row).getByText('Steel & Iron Products')).toBeInTheDocument()
      expect(within(row).getByText('European Union')).toBeInTheDocument()
      expect(within(row).getByText('15 Mar 2025')).toBeInTheDocument()
      expect(within(row).getByText('In progress')).toBeInTheDocument()
    })

    it('an unknown product prints its raw id and an unknown country its code', () => {
      render(<Shipments {...defaultProps} shipments={[{ ...mockShipments[0], product: 'gadgets', country: 'ZZ' }]} />)
      const row = bodyRows()[0]
      expect(within(row).getByText('gadgets')).toBeInTheDocument()
      expect(within(row).getAllByText('ZZ').length).toBeGreaterThan(0)
    })

    it('the Destination risk cell holds the computed score, its band word and the title', () => {
      render(<Shipments {...defaultProps} />)
      const score = calculateRiskScore('steel', 'EU', defaultProps.companyProfile).score
      const band = riskBand(score)
      expect(band).not.toBeNull()
      const cell = rowNamed('Steel Export Batch 1').querySelectorAll('td')[5] as HTMLElement
      expect(within(cell).getByText(String(score))).toHaveAttribute('title', expect.stringMatching(/not a rating of your own compliance/i))
      expect(within(cell).getByText(band!.label)).toHaveAttribute('data-variant', band!.tone)
    })

    it('Checks: gate, sanctions and CBAM badges print their words and tones', () => {
      const s: Shipment = { ...mockShipments[0], id: 'chk', name: 'Checked Lot', gateStatus: 'approved', sanctionsRisk: 'flag', hsCode: '72081000' }
      render(<Shipments {...defaultProps} shipments={[s]} />)
      const cell = bodyRows()[0].querySelectorAll('td')[4] as HTMLElement
      expect(within(cell).getByText('Gate approved')).toHaveAttribute('data-variant', 'success')
      expect(within(cell).getByText('Sanctions flag')).toHaveAttribute('data-variant', 'warning')
      expect(within(cell).getByText(/^CBAM: /)).toHaveAttribute('data-variant', 'neutral')
    })

    it('Checks: a blocked gate and a sanctions block read danger', () => {
      const s: Shipment = { ...mockShipments[1], id: 'blk', name: 'Blocked Lot', gateStatus: 'blocked', sanctionsRisk: 'block' }
      render(<Shipments {...defaultProps} shipments={[s]} />)
      const cell = bodyRows()[0].querySelectorAll('td')[4] as HTMLElement
      expect(within(cell).getByText('Gate blocked')).toHaveAttribute('data-variant', 'danger')
      expect(within(cell).getByText('Sanctions block')).toHaveAttribute('data-variant', 'danger')
    })

    it('Checks: a shipment with none prints the no-value dash', () => {
      render(<Shipments {...defaultProps} shipments={[mockShipments[1]]} />)
      const cell = bodyRows()[0].querySelectorAll('td')[4] as HTMLElement
      expect(cell.textContent).toBe('—')
    })

    it('no inline svg inside a badge, no upper-case badge text and no down-triangle glyph', () => {
      const s: Shipment = { ...mockShipments[0], gateStatus: 'blocked', sanctionsRisk: 'block', hsCode: '72081000' }
      render(<Shipments {...defaultProps} shipments={[s]} />)
      const badges = Array.from(document.querySelectorAll('.ds-badge'))
      expect(badges.length).toBeGreaterThan(2)
      for (const b of badges) {
        expect(b.querySelector('svg')).toBeNull()
        expect((b.textContent ?? '').replace('CBAM', '')).not.toMatch(/[A-Z]{3,}/) // CBAM is the regulation's name
      }
      // the list only: the Finance toggle's own glyph is page chrome (02.4-05)
      expect(screen.getByRole('table', { name: 'Shipments' }).textContent).not.toContain('▼')
    })

    it('a long name stays whole in the opener and may wrap', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} shipments={[{ ...mockShipments[0], name: 'B'.repeat(80) }]} />)
      expect(screen.getByRole('button', { name: 'B'.repeat(80) })).toHaveStyle({ whiteSpace: 'normal' })
    })
  })

  describe('Shipment cards at 640px and under (02.4-04)', () => {
    const original = window.innerWidth
    const s: Shipment = { id: 'p1', name: 'Phone Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', riskScore: 65, gateStatus: 'approved' }
    const score = String(calculateRiskScore('steel', 'EU', defaultProps.companyProfile).score)
    beforeEach(() => { window.innerWidth = 390 })
    afterEach(() => { window.innerWidth = original })

    it('there is no table; one list item per shipment', () => {
      render(<Shipments {...defaultProps} />)
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(within(screen.getByRole('list', { name: 'Shipments' })).getAllByRole('listitem')).toHaveLength(2)
    })

    it('the card title is the opener and the lines read Product, Destination, Date, Destination risk, Checks', () => {
      render(<Shipments {...defaultProps} shipments={[s]} />)
      const item = screen.getByRole('listitem')
      expect(within(item).getByRole('button', { name: 'Phone Lot' })).not.toHaveAttribute('aria-expanded')
      const labels = Array.from(item.querySelectorAll('dt')).map(d => d.textContent)
      expect(labels).toEqual(['Product', 'Destination', 'Date', 'Destination risk', 'Checks'])
      expect(within(item).getByText(score)).toBeInTheDocument()
      expect(within(item).getByText('1 Oct 2026')).toBeInTheDocument()
      expect(within(item).getByText('Gate approved')).toBeInTheDocument()
    })

    it('the card status badge is on the top line', () => {
      render(<Shipments {...defaultProps} shipments={[s]} />)
      expect(within(screen.getByRole('listitem')).getByText('Pending')).toHaveAttribute('data-variant', 'neutral')
    })

    it('a long name is cut in the card title and keeps its full text in the title attribute', () => {
      render(<Shipments {...defaultProps} shipments={[{ ...s, name: 'A'.repeat(80) }]} />)
      const title = screen.getByRole('button', { name: 'A'.repeat(80) }).closest('.ds-id') as HTMLElement
      expect(title).toHaveAttribute('title', 'A'.repeat(80))
    })

    it('the opened shipment is its own page, not a detail inside the card (04-02, D-06)', () => {
      render(<Shipments {...defaultProps} shipments={[s]} />)
      fireEvent.click(screen.getByRole('button', { name: 'Phone Lot' }))
      // The pipeline strip (04-03) is a list of its own; no card list remains.
      expect(screen.queryAllByRole('listitem').filter(li => !li.closest('nav[aria-label="Shipment pipeline"]'))).toHaveLength(0)
      expect(screen.getByRole('heading', { level: 1, name: 'Phone Lot' })).toBeInTheDocument()
      expect(document.querySelector('[id^="shipment-detail-"]')).toBeNull() // 04-08: the old detail is gone
    })

    it('the needs-action order holds in the cards', () => {
      const mk = (id: string, over: Partial<Shipment>): Shipment => ({
        id, name: `Card ${id}`, product: 'steel', country: 'EU', date: '2026-10-01', status: 'in_progress', gateStatus: 'approved', ...over,
      })
      render(<Shipments {...defaultProps} shipments={[mk('ok', {}), mk('blk', { gateStatus: 'blocked' })]} />)
      const names = within(screen.getByRole('list', { name: 'Shipments' })).getAllByRole('button').map(b => b.textContent)
      expect(names).toEqual(['Card blk', 'Card ok'])
    })
  })

  describe('Opener opens the shipment page (04-02, D-06)', () => {
    it('the opener is a real button with no disclosure attributes and no chevron', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      const opener = screen.getByRole('button', { name: 'Steel Export Batch 1' })
      expect(opener.tagName).toBe('BUTTON')
      expect(opener).not.toHaveAttribute('aria-expanded')
      expect(opener).not.toHaveAttribute('aria-controls')
      expect(opener.querySelector('svg')).toBeNull()
    })

    it('clicking it calls onSelectShipment and onOpenShipment with the id and leaves no in-place detail', () => {
      const onSelectShipment = vi.fn()
      const onOpenShipment = vi.fn()
      render(<ShipmentsScreen {...defaultProps} onSelectShipment={onSelectShipment} onOpenShipment={onOpenShipment} />)
      fireEvent.click(screen.getByRole('button', { name: 'Steel Export Batch 1' }))
      expect(onSelectShipment).toHaveBeenCalledWith('ship-1')
      expect(onOpenShipment).toHaveBeenCalledWith('ship-1')
      expect(document.querySelector('[id^="shipment-detail-"]')).toBeNull()
    })

    it('the page opens, and Back to shipments returns to the list', () => {
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Steel Export Batch 1' }))
      expect(screen.getByRole('heading', { level: 1, name: 'Steel Export Batch 1' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Back to shipments' }))
      expect(screen.getByRole('button', { name: 'Textiles to UAE' })).toBeInTheDocument()
    })
  })

  // Pins today's behaviour on the unchanged screen so the 02.4 restyle (plans 04 and 05)
  // can change it knowingly. A case named 'known gap (02.4-NN)' is flipped on purpose by
  // that plan; every other case here must keep passing after the restyle.
  describe('Characterization before the 02.4 restyle', () => {
    const profile = defaultProps.companyProfile

    // Spies are restored one by one: vi.restoreAllMocks would also strip the matchMedia
    // mock from src/test/setup.ts that every render of this screen needs.
    const spies: Array<{ mockRestore: () => void }> = []
    beforeEach(() => {
      localStorage.clear()
      vi.mocked(loadShipmentFacts).mockReset()
      vi.mocked(loadShipmentFacts).mockResolvedValue(null)
      vi.mocked(classifyProductHSCode).mockReset()
      vi.mocked(processInvoiceOCR).mockReset()
      vi.mocked(runGateCheck).mockReset()
      vi.mocked(generateCustomsPayload).mockReset()
    })
    afterEach(() => {
      localStorage.clear()
      while (spies.length) spies.pop()!.mockRestore()
    })

    const rowOf = (name: string) => screen.getByRole('button', { name })
    const openForm = () => fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
    // The Date field is a text input in dd/mm/yyyy; the tests give ISO and this converts.
    const type = (label: string, value: string) => {
      const text = label === 'Date' ? value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1') : value
      fireEvent.change(screen.getByLabelText(label), { target: { value: text } })
    }
    const fillRequired = () => {
      type('Shipment name', 'Lot A')
      type('Product', 'steel')
      type('Destination', 'EU')
      type('Date', '2026-11-01')
    }
    const createButton = () => screen.getByRole('button', { name: 'Save shipment' })
    const storedDraft = () => JSON.parse(localStorage.getItem('cos_shipment_draft') ?? 'null')

    describe('opener', () => {
      it('opening a row calls onSelectShipment with its id and shows the shipment page', () => {
        const onSelectShipment = vi.fn()
        render(<Shipments {...defaultProps} onSelectShipment={onSelectShipment} />)
        fireEvent.click(rowOf('Steel Export Batch 1'))
        expect(onSelectShipment).toHaveBeenCalledTimes(1)
        expect(onSelectShipment).toHaveBeenCalledWith('ship-1')
        expect(screen.getByRole('heading', { level: 1, name: 'Steel Export Batch 1' })).toBeInTheDocument()
        expect(document.querySelector('[id^="shipment-detail-"]')).toBeNull() // 04-08: the old detail is gone
      })

      it('Enter on the focused opener opens the page and calls onSelectShipment', async () => {
        const user = userEvent.setup()
        const onSelectShipment = vi.fn()
        render(<Shipments {...defaultProps} onSelectShipment={onSelectShipment} />)
        rowOf('Steel Export Batch 1').focus()
        await user.keyboard('{Enter}')
        expect(onSelectShipment).toHaveBeenCalledWith('ship-1')
        expect(screen.getByRole('heading', { level: 1, name: 'Steel Export Batch 1' })).toBeInTheDocument()
      })

      it('another key does nothing', async () => {
        const user = userEvent.setup()
        const onSelectShipment = vi.fn()
        render(<Shipments {...defaultProps} onSelectShipment={onSelectShipment} />)
        rowOf('Steel Export Batch 1').focus()
        await user.keyboard('a')
        expect(screen.queryByRole('heading', { level: 1, name: 'Steel Export Batch 1' })).toBeNull()
        expect(onSelectShipment).not.toHaveBeenCalled()
      })
    })

    describe('opened summary', () => {
      const full: Shipment = {
        id: 'sum1', name: 'Sum Lot', product: 'steel', country: 'EU', date: '2026-10-01',
        status: 'in_progress', hsCode: '72081000', shipmentValue: 48500, valueCurrency: 'USD',
      }

      it('shows Product, Destination, Ship date, Status, Destination risk (N/100) and HS code', () => {
        render(<Shipments {...defaultProps} />)
        expect(screen.queryByText('Ship date')).not.toBeInTheDocument()
        fireEvent.click(rowOf('Steel Export Batch 1'))
        openStage('Order') // 04-07: the summary grid is the Order stage's details
        const detail = within(document.querySelector('#stage-order') as HTMLElement)
        for (const label of ['Product', 'Destination', 'Ship date', 'Status', 'HS code']) {
          expect(detail.getByText(label)).toBeInTheDocument()
        }
        // the summary label (the column header is on the list screen)
        expect(screen.getAllByText('Destination risk')).toHaveLength(1)
        const score = calculateRiskScore('steel', 'EU', profile).score
        expect(screen.getByText(`${score}/100`)).toBeInTheDocument()
        // 04-07: a missing value prints the em dash (it no longer hides the row)
        expect(detail.getByText('Shipment value').nextElementSibling).toHaveTextContent('—')
      })

      it('a shipment with an HS code and a value also shows Shipment Value in its own currency', async () => {
        render(<Shipments {...defaultProps} shipments={[full]} />)
        fireEvent.click(rowOf('Sum Lot'))
        await waitFor(() => expect(loadShipmentFacts).toHaveBeenCalledWith('sum1'))
        openStage('Order')
        expect(screen.getByText('Shipment value')).toBeInTheDocument()
        expect(screen.getByText('USD 48,500')).toBeInTheDocument()
        expect(screen.getByText('72081000')).toBeInTheDocument()
      })

      it('the row prints the formatted date and the sentence-case status', () => {
        render(<Shipments {...defaultProps} />)
        expect(screen.getAllByText('15 Mar 2025')).toHaveLength(1)
        expect(screen.getAllByText('In progress')).toHaveLength(1)
        expect(screen.getAllByText('Pending')).toHaveLength(1)
        expect(screen.queryByText('2025-03-15')).not.toBeInTheDocument()
        expect(screen.queryByText('in progress')).not.toBeInTheDocument()
      })

      it('the opened summary prints the formatted date and the sentence-case status as well (DS-03)', () => {
        render(<Shipments {...defaultProps} />)
        fireEvent.click(rowOf('Steel Export Batch 1'))
        openStage('Order')
        expect(screen.queryByText('2025-03-15')).not.toBeInTheDocument()
        expect(screen.queryByText('in progress')).not.toBeInTheDocument()
        expect(screen.getAllByText('15 Mar 2025')).toHaveLength(1) // the summary (the row is on the list screen)
        expect(screen.getAllByText('In progress')).toHaveLength(1)
      })

      it('the frame: one section with the detail id, summary labels in sentence case, HS code as an id', () => {
        render(<Shipments {...defaultProps} shipments={[full]} />)
        fireEvent.click(rowOf('Sum Lot'))
        openStage('Order')
        const detail = document.querySelector('#stage-order') as HTMLElement
        expect(detail.tagName).toBe('SECTION')
        expect(within(detail).getByText('72081000')).toHaveClass('ds-id')
        expect(detail.style.border).not.toContain('15, 118, 110') // no teal border
        for (const label of ['Product', 'Destination', 'Ship date', 'Status', 'Destination risk', 'HS code', 'Shipment value']) {
          expect(within(detail).getByText(label).textContent).toBe(label)
        }
      })

      it('the summary grid has three columns at 1280 and one at 390', () => {
        const original = window.innerWidth
        try {
          window.innerWidth = 1280
          const { unmount } = render(<Shipments {...defaultProps} shipments={[full]} />)
          fireEvent.click(rowOf('Sum Lot'))
          openStage('Order')
          const grid = () => document.querySelector('#stage-order [data-summary-grid]') as HTMLElement
          expect(grid().style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))')
          unmount()
          window.innerWidth = 390
          render(<Shipments {...defaultProps} shipments={[full]} />)
          fireEvent.click(rowOf('Sum Lot'))
          openStage('Order')
          expect(grid().style.gridTemplateColumns).toBe('minmax(0, 1fr)')
        } finally {
          window.innerWidth = original
        }
      })
    })

    describe('add form: draft', () => {
      it('typing a Shipment Name writes the draft to localStorage', () => {
        render(<Shipments {...defaultProps} />)
        openForm()
        expect(screen.queryByText('Draft saved')).not.toBeInTheDocument()
        expect(localStorage.getItem('cos_shipment_draft')).toBeNull()
        type('Shipment name', 'Typed Lot')
        expect(storedDraft()).toMatchObject({ name: 'Typed Lot' })
        expect(screen.getByText('Draft saved')).toBeInTheDocument()
      })

      it('Cancel closes the form and keeps the typed values and the draft; reopening shows Draft saved', () => {
        render(<Shipments {...defaultProps} />)
        openForm()
        type('Shipment name', 'Kept Lot')
        fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
        expect(screen.queryByLabelText('Shipment name')).not.toBeInTheDocument()
        expect(storedDraft()).toMatchObject({ name: 'Kept Lot' })
        openForm()
        expect(screen.getByText('Draft saved')).toBeInTheDocument()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('Kept Lot')
      })

      it('a stored draft is restored on mount and shown as Draft saved', () => {
        localStorage.setItem('cos_shipment_draft', JSON.stringify({
          name: 'Restored Lot', product: 'steel', description: '', country: 'EU', date: '2026-09-09',
          hsCode: '7208', shipmentValue: '1200', buyerName: 'Acme',
        }))
        render(<Shipments {...defaultProps} />)
        openForm()
        expect(screen.getByText('Draft saved')).toBeInTheDocument()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('Restored Lot')
        expect(screen.getByLabelText('HS code')).toHaveValue('7208')
        expect(screen.getByLabelText('Buyer name')).toHaveValue('Acme')
      })

      it('Discard draft removes the key, empties the fields and leaves the form open', () => {
        render(<Shipments {...defaultProps} />)
        openForm()
        type('Shipment name', 'Doomed Lot')
        type('Date', '2026-11-01')
        type('Buyer name', 'Someone')
        fireEvent.click(screen.getByRole('button', { name: 'Discard saved draft' }))
        expect(localStorage.getItem('cos_shipment_draft')).toBeNull()
        expect(screen.queryByText('Draft saved')).not.toBeInTheDocument()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('')
        expect(screen.getByLabelText('Date')).toHaveValue('')
        expect(screen.getByLabelText('Buyer name')).toHaveValue('')
        // defaults come back: the selected product and the first selected destination
        expect(screen.getByLabelText('Product')).toHaveValue('')
        expect(screen.getByLabelText('Destination')).toHaveValue('EU')
      })

      it('a corrupt stored draft is ignored and shows no Draft saved', () => {
        localStorage.setItem('cos_shipment_draft', '{not valid json')
        render(<Shipments {...defaultProps} />)
        openForm()
        expect(screen.queryByText('Draft saved')).not.toBeInTheDocument()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('')
      })
    })

    describe('add form: create and cancel', () => {
      it('Create with only the required fields sends undefined for the optional ones, removes the draft and closes', () => {
        const onAddShipment = vi.fn()
        render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)
        openForm()
        fillRequired()
        expect(localStorage.getItem('cos_shipment_draft')).not.toBeNull()
        fireEvent.click(createButton())
        expect(onAddShipment).toHaveBeenCalledTimes(1)
        expect(onAddShipment.mock.calls[0][0]).toStrictEqual({
          name: 'Lot A', product: 'steel', country: 'EU', date: '2026-11-01',
          hsCode: undefined, shipmentValue: undefined, buyerName: undefined,
        })
        expect(localStorage.getItem('cos_shipment_draft')).toBeNull()
        expect(screen.queryByLabelText('Shipment name')).not.toBeInTheDocument()
        expect(screen.queryByText('Draft saved')).not.toBeInTheDocument()
      })

      it('Create with the optional fields sends the HS code, the parsed value and the buyer', () => {
        const onAddShipment = vi.fn()
        render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)
        openForm()
        fillRequired()
        type('HS code', '7208.51')
        type('Shipment value (INR)', '48500.5')
        type('Buyer name', 'Acme Imports GmbH')
        fireEvent.click(createButton())
        expect(onAddShipment).toHaveBeenCalledTimes(1)
        expect(onAddShipment.mock.calls[0][0]).toStrictEqual({
          name: 'Lot A', product: 'steel', country: 'EU', date: '2026-11-01',
          hsCode: '7208.51', shipmentValue: 48500.5, buyerName: 'Acme Imports GmbH',
        })
        expect(localStorage.getItem('cos_shipment_draft')).toBeNull()
      })

      it('after Create the form opens empty again', () => {
        render(<Shipments {...defaultProps} onAddShipment={vi.fn()} />)
        openForm()
        fillRequired()
        fireEvent.click(createButton())
        openForm()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('')
        expect(screen.getByLabelText('Date')).toHaveValue('')
        expect(screen.queryByText('Draft saved')).not.toBeInTheDocument()
      })

      it('Cancel on an untouched form closes it, writes no shipment and no draft', () => {
        const onAddShipment = vi.fn()
        render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)
        openForm()
        fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
        expect(screen.queryByLabelText('Shipment name')).not.toBeInTheDocument()
        expect(onAddShipment).not.toHaveBeenCalled()
        expect(localStorage.getItem('cos_shipment_draft')).toBeNull()
      })

      it('Create Shipment stays disabled until name, product, destination and date are all set', () => {
        const onAddShipment = vi.fn()
        render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)
        openForm()
        expect(createButton()).toBeDisabled()
        fillRequired()
        expect(createButton()).toBeEnabled()
        for (const [label, restore] of [
          ['Shipment name', 'Lot A'], ['Product', 'steel'], ['Destination', 'EU'], ['Date', '2026-11-01'],
        ] as const) {
          type(label, '')
          expect(createButton()).toBeDisabled()
          fireEvent.click(createButton())
          expect(onAddShipment).not.toHaveBeenCalled()
          type(label, restore)
          expect(createButton()).toBeEnabled()
        }
      })
    })

    function deferred<T>() {
      let resolve!: (v: T) => void
      let reject!: (e: unknown) => void
      const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
      return { promise, resolve, reject }
    }
    const DESCRIPTION_LABEL = 'Product description (triggers AI classification)'
    const suggestButton = () => screen.getByRole('button', { name: /suggest hs code|classifying/i })
    const suggestions = [
      { hsCode: '7208.51', name: 'Hot-rolled flat steel', confidence: 'high', reason: 'matches' },
      { hsCode: '7208.52', name: 'Hot-rolled flat steel, thinner', confidence: 'medium', reason: 'close' },
    ]

    describe('Suggest HS code', () => {
      it('is disabled with no description, and with a description but no destination', () => {
        render(<Shipments {...defaultProps} />)
        openForm()
        expect(suggestButton()).toBeDisabled()
        type(DESCRIPTION_LABEL, 'Seamless steel tubes')
        expect(suggestButton()).toBeEnabled()
        type('Destination', '')
        expect(suggestButton()).toBeDisabled()
        fireEvent.click(suggestButton())
        expect(classifyProductHSCode).not.toHaveBeenCalled()
      })

      it('calls the classifier once, shows Classifying… while pending, then lists the suggestions; choosing one fills the HS code and clears the list', async () => {
        const pending = deferred<Awaited<ReturnType<typeof classifyProductHSCode>>>()
        vi.mocked(classifyProductHSCode).mockReturnValue(pending.promise)
        render(<Shipments {...defaultProps} />)
        openForm()
        type('Product', 'steel')
        type(DESCRIPTION_LABEL, 'Hot rolled steel sheet')
        fireEvent.click(suggestButton())
        expect(classifyProductHSCode).toHaveBeenCalledTimes(1)
        expect(classifyProductHSCode).toHaveBeenCalledWith('Hot rolled steel sheet', 'EU', 'steel')
        expect(screen.getByRole('button', { name: 'Classifying…' })).toHaveAttribute('aria-disabled', 'true')
        pending.resolve({ hs_code: '7208.51', confidence: 0.9, description: 'Hot-rolled flat steel', suggestions })
        expect(await screen.findByText('2 suggestions - choose one')).toBeInTheDocument()
        // the top suggestion is already in the field before the user chooses
        expect(screen.getByLabelText('HS code')).toHaveValue('7208.51')
        expect(screen.getByText('Hot-rolled flat steel')).toBeInTheDocument()
        fireEvent.click(screen.getByText('Hot-rolled flat steel, thinner'))
        expect(screen.getByLabelText('HS code')).toHaveValue('7208.52')
        expect(screen.queryByText(/choose one/)).not.toBeInTheDocument()
        expect(suggestButton()).toHaveTextContent('Suggest HS code')
      })

      // The heading prints the count as is; the restyle uses the shared plural helper and
      // 'choose one' (UIC-07). Today's heading only appears for two or more suggestions.
      it('the heading is "{n} suggestions - choose one" through the plural helper', async () => {
        vi.mocked(classifyProductHSCode).mockResolvedValue({
          hs_code: '7208.51', confidence: 0.9, description: 'x',
          suggestions: [...suggestions, { hsCode: '7208.53', name: 'Third option', confidence: 'low', reason: 'far' }],
        })
        render(<Shipments {...defaultProps} />)
        openForm()
        type(DESCRIPTION_LABEL, 'Hot rolled steel sheet')
        fireEvent.click(suggestButton())
        expect(await screen.findByText('3 suggestions - choose one')).toBeInTheDocument()
      })

      // One result never opens the list today (the screen needs two or more), so the
      // singular heading cannot be seen yet; UIC-07 in 02.4-05 shows '1 suggestion - choose one'.
      it('a single result fills the HS code and opens no list', async () => {
        vi.mocked(classifyProductHSCode).mockResolvedValue({
          hs_code: '7208.51', confidence: 0.9, description: 'x', suggestions: [suggestions[0]],
        })
        render(<Shipments {...defaultProps} />)
        openForm()
        type(DESCRIPTION_LABEL, 'Hot rolled steel sheet')
        fireEvent.click(suggestButton())
        await waitFor(() => expect(screen.getByLabelText('HS code')).toHaveValue('7208.51'))
        expect(screen.queryByText(/suggestion/)).not.toBeInTheDocument()
      })

      it('a failed classification shows a fixed message and logs the detail', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        spies.push(spy)
        vi.mocked(classifyProductHSCode).mockRejectedValue(new Error('hs-lookup 500 SECRET_NAME'))
        render(<Shipments {...defaultProps} />)
        openForm()
        type(DESCRIPTION_LABEL, 'Hot rolled steel sheet')
        fireEvent.click(suggestButton())
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('HS classification failed. Please try again.')
        expect(alert).not.toHaveTextContent('SECRET_NAME')
        expect(spy).toHaveBeenCalled()
        expect(suggestButton()).toBeEnabled()
      })
    })

    describe('OCR drop', () => {
      const ZONE_TEXT = 'Drop a commercial invoice or bill of lading here'
      const pdf = () => new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' })
      const drop = (el: HTMLElement, file: File) => fireEvent.drop(el, { dataTransfer: { files: [file] } })
      type OcrResponse = Awaited<ReturnType<typeof processInvoiceOCR>>
      const ocrOk = (over: Partial<OcrResponse> = {}): OcrResponse => ({
        success: true,
        data: {
          name: 'OCR Lot', product: 'steel', description: 'Seamless tubes', country: 'EU', origin: 'IN',
          value: 12345, currency: 'USD', weight: 100, hsCode: '7304.19',
        },
        ...over,
      })

      it('a PDF drop shows Processing, calls processInvoiceOCR once with the file, fills the form and says it is done', async () => {
        const pending = deferred<OcrResponse>()
        vi.mocked(processInvoiceOCR).mockReturnValue(pending.promise)
        render(<Shipments {...defaultProps} />)
        openForm()
        drop(screen.getByText(ZONE_TEXT), pdf())
        expect(await screen.findByText('Processing invoice (OCR)…')).toBeInTheDocument()
        await waitFor(() => expect(processInvoiceOCR).toHaveBeenCalledTimes(1))
        expect(processInvoiceOCR).toHaveBeenCalledWith(btoa('%PDF-1.4'), 'invoice.pdf')
        pending.resolve(ocrOk())
        expect(await screen.findByText('OCR Extraction Complete: Form auto-populated!')).toBeInTheDocument()
        expect(screen.queryByText('Processing invoice (OCR)…')).not.toBeInTheDocument()
        expect(screen.getByText(ZONE_TEXT)).toBeInTheDocument()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('OCR Lot')
        expect(screen.getByLabelText('Product')).toHaveValue('steel')
        expect(screen.getByLabelText('Destination')).toHaveValue('EU')
        expect(screen.getByLabelText('Shipment value (INR)')).toHaveValue(12345)
        expect(screen.getByLabelText('HS code')).toHaveValue('7304.19')
        expect(screen.getByLabelText(DESCRIPTION_LABEL)).toHaveValue('Seamless tubes')
        // the extracted fields are also kept as the draft
        expect(storedDraft()).toMatchObject({ name: 'OCR Lot', hsCode: '7304.19', shipmentValue: '12345' })
      })

      it('a second drop while the first is processing is ignored', async () => {
        const pending = deferred<OcrResponse>()
        vi.mocked(processInvoiceOCR).mockReturnValue(pending.promise)
        render(<Shipments {...defaultProps} />)
        openForm()
        drop(screen.getByText(ZONE_TEXT), pdf())
        await waitFor(() => expect(processInvoiceOCR).toHaveBeenCalledTimes(1))
        drop(screen.getByText('Processing invoice (OCR)…'), pdf())
        await new Promise(r => setTimeout(r, 30))
        expect(processInvoiceOCR).toHaveBeenCalledTimes(1)
        pending.resolve(ocrOk())
        expect(await screen.findByText('OCR Extraction Complete: Form auto-populated!')).toBeInTheDocument()
        expect(processInvoiceOCR).toHaveBeenCalledTimes(1)
      })

      it('an image file is accepted too', async () => {
        vi.mocked(processInvoiceOCR).mockResolvedValue(ocrOk())
        render(<Shipments {...defaultProps} />)
        openForm()
        drop(screen.getByText(ZONE_TEXT), new File(['x'], 'scan.png', { type: 'image/png' }))
        await waitFor(() => expect(processInvoiceOCR).toHaveBeenCalledTimes(1))
        expect(vi.mocked(processInvoiceOCR).mock.calls[0][1]).toBe('scan.png')
      })

      it('a text file shows the file-type message and calls nothing', async () => {
        render(<Shipments {...defaultProps} />)
        openForm()
        drop(screen.getByText(ZONE_TEXT), new File(['hello'], 'notes.txt', { type: 'text/plain' }))
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('Please upload a PDF or Image file.')
        expect(processInvoiceOCR).not.toHaveBeenCalled()
        expect(screen.queryByText('Processing invoice (OCR)…')).not.toBeInTheDocument()
      })

      it('a drop with no file does nothing', () => {
        render(<Shipments {...defaultProps} />)
        openForm()
        fireEvent.drop(screen.getByText(ZONE_TEXT), { dataTransfer: { files: [] } })
        expect(processInvoiceOCR).not.toHaveBeenCalled()
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })

      it('a rejected OCR shows the fixed failure message, logs the error and frees the zone', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
        spies.push(spy)
        vi.mocked(processInvoiceOCR).mockRejectedValue(new Error('document-ocr 500 SECRET_NAME'))
        render(<Shipments {...defaultProps} />)
        openForm()
        drop(screen.getByText(ZONE_TEXT), pdf())
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('OCR failed. Please try again or fill the form by hand.')
        expect(alert).not.toHaveTextContent('SECRET_NAME')
        expect(spy).toHaveBeenCalled()
        expect(screen.getByText(ZONE_TEXT)).toBeInTheDocument()
        expect(screen.getByLabelText('Shipment name')).toHaveValue('')
      })

      it('a response with warnings shows the completion line and each OCR Warning line as an error message', async () => {
        vi.mocked(processInvoiceOCR).mockResolvedValue(ocrOk({ warnings: ['Low scan quality', 'Currency not found'] }))
        render(<Shipments {...defaultProps} />)
        openForm()
        drop(screen.getByText(ZONE_TEXT), pdf())
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('OCR Extraction Complete: Form auto-populated!')
        expect(alert).toHaveTextContent('OCR Warning: Low scan quality')
        expect(alert).toHaveTextContent('OCR Warning: Currency not found')
        expect(screen.getByLabelText('Shipment name')).toHaveValue('OCR Lot')
      })
    })

    describe('no browser dialogs', () => {
      it('window.confirm, prompt and alert are never called through open, add, HS suggest, OCR and a gate run', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
        const prompt = vi.spyOn(window, 'prompt').mockReturnValue('x')
        const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
        spies.push(confirm, prompt, alert)
        vi.mocked(classifyProductHSCode).mockResolvedValue({ hs_code: '7208.51', confidence: 0.9, description: 'x', suggestions })
        vi.mocked(processInvoiceOCR).mockResolvedValue({
          success: true,
          data: { name: 'OCR Lot', product: 'steel', description: 'd', country: 'EU', origin: 'IN', value: 1, currency: 'USD', weight: 1, hsCode: '7304' },
        })
        vi.mocked(runGateCheck).mockResolvedValue(gateResult('approved'))
        const gateShip: Shipment = { id: 'nd1', name: 'No Dialog Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending', gateStatus: 'pending' }
        const onAddShipment = vi.fn()
        const onGateResult = vi.fn().mockResolvedValue(true)
        render(<Shipments {...defaultProps} shipments={[gateShip]} onAddShipment={onAddShipment} onGateResult={onGateResult} />)

        openForm()
        type(DESCRIPTION_LABEL, 'Hot rolled steel sheet')
        fireEvent.click(suggestButton())
        await screen.findByText('2 suggestions - choose one')
        fireEvent.drop(screen.getByText('Drop a commercial invoice or bill of lading here'), {
          dataTransfer: { files: [new File(['%PDF-1.4'], 'invoice.pdf', { type: 'application/pdf' })] },
        })
        await screen.findByText('OCR Extraction Complete: Form auto-populated!')
        type('Date', '2026-11-01')
        fireEvent.click(createButton())
        expect(onAddShipment).toHaveBeenCalledTimes(1)
        fireEvent.click(rowOf('No Dialog Lot'))
        openGate()
        fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
        await waitFor(() => expect(onGateResult).toHaveBeenCalledWith('nd1', 'approved'))

        expect(confirm).not.toHaveBeenCalled()
        expect(prompt).not.toHaveBeenCalled()
        expect(alert).not.toHaveBeenCalled()
      })
    })

    describe('every action stays (D-26)', () => {
      // The buttons of the page with one fully populated, pre-Customs shipment open and
      // the add form closed. 02.4-04 and 02.4-05 re-assert this list; only
      // '+ New Shipment' (now 'Add shipment') and, with the form open, 'Create Shipment' ('Save shipment') are renamed on purpose.
      // Taken from the <button> elements only: the list row (a div role="button") is the
      // accordion pinned above.
      // 04-02: the split is on purpose. The list and the shipment page are two screens now.
      // Phase 9 adds the three closure filters of the list.
      const LIST_BUTTON_NAMES = ['Add shipment', 'Action Lot', 'Finance This Order', 'Active (1)', 'Ready to close', 'Closed (0)']
      // 04-07: three names are renamed on purpose (sentence case): Run compliance check,
      // Calculate landed cost, Check HS code. Download LC template joins them once the
      // LC template tool is open (it is a tool of the Order stage now).
      const PAGE_BUTTON_NAMES = [
        'Back to shipments',
        'Calculate landed cost', // renamed on purpose (04-07, sentence case)
        'Check HS code', // renamed on purpose (04-07, sentence case)
        'Download deal pack', // renamed on purpose (04-08, sentence case)
        'Download LC template',
        'Generate filing payload', // renamed on purpose (04-08, sentence case)
        // 04-06: the right-column Finance panel has one ghost link on each of its two rows.
        'Go to finance documents',
        'Go to finance documents',
        // 04-05: Records for this shipment, once its records have loaded (the test settles them).
        'Import shipping bill',
        'Import shipping bill', // 04-08: the Customs stage's own next action
        'Link BRC record',
        'Link IGST claim',
        'Link invoice',
        'Link invoice', // 04-08: the Documents stage has its own jump to the Invoice row
        // 04-08 (Q8): the next-step actions of Documents and Customs, secondary while their stage is not current.
        'Create invoice',
        'Run compliance check', // renamed on purpose (04-07, sentence case)
      ]
      const buttonNames = () =>
        screen.getAllByRole('button')
          .filter(b => b.tagName === 'BUTTON')
          // The pipeline strip (04-03) is pinned by its own tests.
          .filter(b => !b.closest('nav[aria-label="Shipment pipeline"]'))
          // 04-07: the stage headers (disclosures) are pinned by the stage tests.
          .filter(b => !(b.getAttribute('aria-controls') ?? '').startsWith('stage-'))
          // ... and so are the Open / Close buttons of the tool panels.
          .filter(b => !(b.getAttribute('aria-controls') ?? '').startsWith('tool-'))
          .map(b => (b.textContent ?? '').replace(/\s+/g, ' ').trim())
          // The Finance toggle also holds its subtitle and a chevron; the name pinned is the heading.
          .map(n => (n.startsWith('Finance This Order') ? 'Finance This Order' : n))
          .sort()
      const populated: Shipment = {
        id: 'act1', name: 'Action Lot', product: 'steel', country: 'EU', date: '2026-10-01', status: 'pending',
        gateStatus: 'pending', hsCode: '7304', shipmentValue: 1000, valueCurrency: 'USD',
      }

      it('the list page offers Add shipment, Finance This Order and one opener per shipment', () => {
        render(<Shipments {...defaultProps} shipments={[populated]} />)
        expect(buttonNames()).toEqual([...LIST_BUTTON_NAMES].sort())
      })

      it('the shipment page of a fully populated shipment offers every pipeline action and Back', async () => {
        settleRecords()
        render(<Shipments {...defaultProps} shipments={[populated]} />)
        fireEvent.click(rowOf('Action Lot'))
        await waitFor(() => expect(loadShipmentFacts).toHaveBeenCalledWith('act1'))
        await screen.findByRole('button', { name: 'Run compliance check' }) // Checks is current: the gate opens itself
        openStage('Order')
        openTool('landed cost')
        openTool('LC template')
        openStage('Checks')
        openTool('HS code check')
        openStage('Documents') // 04-08: the deal pack is a tool of the Documents stage
        openTool('deal pack')
        openStage('Customs') // 04-08: so is the ICEGATE payload, of Customs
        openTool('ICEGATE payload')
        expect(buttonNames()).toEqual([...PAGE_BUTTON_NAMES].sort())
        expect(screen.getByRole('button', { name: 'Calculate landed cost' })).toBeEnabled()
      })

      it('one primary in an opened detail: Run compliance check; the other actions are secondary (02.4-04)', async () => {
        settleRecords()
        render(<Shipments {...defaultProps} shipments={[populated]} />)
        fireEvent.click(rowOf('Action Lot'))
        await waitFor(() => expect(loadShipmentFacts).toHaveBeenCalledWith('act1'))
        await screen.findByRole('button', { name: 'Run compliance check' })
        openStage('Order')
        openTool('landed cost')
        openStage('Checks')
        openTool('HS code check')
        openStage('Documents')
        openTool('deal pack')
        openStage('Customs')
        openTool('ICEGATE payload')
        // 04-07: the tools sit in stages now, so the page is the scope.
        const detail = within(document.body)
        const variantOf = (name: string) => detail.getByRole('button', { name }).getAttribute('data-variant')
        expect(variantOf('Run compliance check')).toBe('primary')
        expect(variantOf('Calculate landed cost')).toBe('secondary')
        expect(variantOf('Download deal pack')).toBe('secondary')
        expect(variantOf('Check HS code')).toBe('ghost')
        expect(variantOf('Generate filing payload')).toBe('secondary')
        expect(variantOf('Create invoice')).toBe('secondary') // 04-08: not the current stage
        expect(detail.getByRole('button', { name: 'Generate filing payload' }).style.backgroundColor).not.toBe('rgb(13, 148, 136)')
        expect(detail.getByRole('button', { name: 'Generate filing payload' }).style.color).not.toBe('white')
        expect(detail.getAllByRole('button').filter(b => b.getAttribute('data-variant') === 'primary')).toHaveLength(1)
        for (const b of detail.getAllByRole('button').filter(b => b.getAttribute('data-variant'))) {
          expect(b).toHaveClass('ds-btn')
        }
      })

      it('the Finance panel offers the LC template and the ECGC link', () => {
        render(<Shipments {...defaultProps} />)
        fireEvent.click(screen.getByRole('button', { name: /finance this order/i }))
        expect(screen.getByRole('button', { name: 'Download LC Template' })).toBeInTheDocument()
        expect(screen.getByRole('link', { name: /get a quote from ECGC/i })).toHaveAttribute('href', 'https://www.ecgc.in')
        expect(screen.getByText('Export Invoice Financing')).toBeInTheDocument()
      })

      it('a gate result that requires a Certificate of Origin offers the CoO application worksheet', async () => {
        vi.mocked(runGateCheck).mockResolvedValue({
          ...gateResult('pending'),
          coo_requirement: { required: true, issuing_authority: 'EPC', document_type: 'Non-preferential CoO' } as GateCheckResult['coo_requirement'],
        })
        render(<Shipments {...defaultProps} shipments={[{ ...populated, hsCode: undefined, shipmentValue: undefined }]} />)
        fireEvent.click(rowOf('Action Lot'))
        openGate()
        expect(screen.queryByRole('button', { name: /coo application worksheet/i })).not.toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
        await screen.findByText('Certificate of origin') // the gate's own line
        // 04-08: the worksheet is under Documents, in the Certificate of origin tool.
        expect(screen.getByText('The CoO application worksheet is under Documents.')).toBeInTheDocument()
        openStage('Documents')
        openTool('certificate of origin')
        expect(await screen.findByRole('button', { name: /coo application worksheet/i })).toBeInTheDocument()
      })

      it('a gate result with no CoO requirement offers no worksheet button', async () => {
        vi.mocked(runGateCheck).mockResolvedValue(gateResult('pending'))
        render(<Shipments {...defaultProps} shipments={[{ ...populated, hsCode: undefined, shipmentValue: undefined }]} />)
        fireEvent.click(rowOf('Action Lot'))
        openGate()
        fireEvent.click(screen.getByRole('button', { name: /run compliance check/i }))
        await screen.findByText('Certificate of origin')
        openStage('Documents')
        openTool('certificate of origin')
        expect(screen.queryByRole('button', { name: /coo application worksheet/i })).not.toBeInTheDocument()
        expect(screen.queryByText('The CoO application worksheet is under Documents.')).not.toBeInTheDocument()
      })

      it('a submitted filing offers the TReDS request button', async () => {
        vi.mocked(generateCustomsPayload).mockResolvedValue({
          status: 'submitted', reference_number: 'SB-2026-1', live_submission: false, icegate_job_number: 1,
          draft_job_number: 1, icegate_response: null, payload: {}, sample: false, missing: [],
          schema_version: 'CACHE01 v1.1 (Jan 2026)', note: '', timestamp: '2026-10-29T00:00:00Z',
        })
        render(<Shipments {...defaultProps} shipments={[populated]} />)
        fireEvent.click(rowOf('Action Lot'))
        expect(screen.queryByRole('button', { name: /generate treds request/i })).not.toBeInTheDocument()
        openStage('Customs')
        openTool('ICEGATE payload')
        fireEvent.click(screen.getByRole('button', { name: /generate filing payload/i }))
        await waitFor(() => expect(generateCustomsPayload).toHaveBeenCalledTimes(1))
        openStage('Realisation')
        openTool('post-shipment finance')
        const treds = await screen.findByRole('button', { name: 'Generate TReDS Request' })
        expect(treds).toHaveAttribute('data-variant', 'secondary')
        expect(treds.style.backgroundColor).not.toBe('rgb(22, 163, 74)')
      })

      // The list and the opened shipment print the shipment date as YYYY-MM-DD; DS-03 in
      // 02.4-04 changes that to the one display format ('15 Mar 2025').
      it('an opened shipment prints no raw ISO date (DS-03)', () => {
        render(<Shipments {...defaultProps} />)
        fireEvent.click(rowOf('Steel Export Batch 1'))
        expect(isoDatesIn(pageText())).toEqual([])
      })
    })
  })
  describe('Page frame, load states and form (02.4-05)', () => {
    const original = window.innerWidth
    afterEach(() => { window.innerWidth = original; localStorage.clear() })
    const primaries = (root: ParentNode = document) =>
      Array.from(root.querySelectorAll('button[data-variant="primary"]')).map(b => (b.textContent ?? '').trim())
    const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
    const NOTES = () => ({ dataTransfer: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } })
    const ZONE = 'Drop a commercial invoice or bill of lading here'

    it('one h1 Shipments, a short subtitle, no h2 Shipments and one primary on the closed page', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Shipments')
      expect(screen.queryByRole('heading', { level: 2, name: 'Shipments' })).not.toBeInTheDocument()
      const subtitle = screen.getByText('Track each export shipment and run its pre-shipment compliance check.')
      expect(subtitle.textContent!.length).toBeLessThanOrEqual(90)
      expect(primaries()).toEqual(['Add shipment'])
    })

    it('loading shows the loading state and never "No shipments yet"', () => {
      render(<Shipments {...defaultProps} shipments={[]} loadStatus="loading" />)
      expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
      expect(screen.queryByText('No shipments yet')).not.toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
    })

    it('failed shows the alert with Retry loading, no Add button, no empty state, and keeps Finance This Order', () => {
      const onRetryLoad = vi.fn()
      render(<Shipments {...defaultProps} shipments={[]} loadStatus="failed" onRetryLoad={onRetryLoad} />)
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load your shipments.")
      fireEvent.click(screen.getByRole('button', { name: 'Retry loading' }))
      expect(onRetryLoad).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('button', { name: 'Add shipment' })).not.toBeInTheDocument()
      expect(screen.queryByText('No shipments yet')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Finance This Order/ })).toBeInTheDocument()
    })

    it('the empty state has the description and goes away while the form is open', () => {
      render(<Shipments {...defaultProps} shipments={[]} />)
      expect(screen.getByText('No shipments yet')).toBeInTheDocument()
      expect(screen.getByText(/estimate landed cost and prepare the deal pack/)).toBeInTheDocument()
      fireEvent.click(screen.getAllByRole('button', { name: 'Add shipment' })[1])
      expect(screen.queryByText('No shipments yet')).not.toBeInTheDocument()
    })

    it('order: header, form, Finance This Order, list', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      const h1 = screen.getByRole('heading', { level: 1 })
      const form = screen.getByRole('heading', { level: 2, name: 'Add shipment' })
      const finance = screen.getByRole('button', { name: /Finance This Order/ })
      const table = screen.getByRole('table', { name: 'Shipments' })
      const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      expect(follows(h1, form) && follows(form, finance) && follows(finance, table)).toBe(true)
    })

    it('a message sits under the header in a sticky wrapper', async () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      fireEvent.drop(screen.getByText(ZONE), NOTES())
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Please upload a PDF or Image file.')
      expect((alert.parentElement as HTMLElement).style.position).toBe('sticky')
    })

    it('at 390 the message sits inside the sheet, not at page level', async () => {
      window.innerWidth = 390
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      const dialog = screen.getByRole('dialog', { name: 'Add shipment' })
      fireEvent.drop(within(dialog).getByText(ZONE), NOTES())
      await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('Please upload a PDF or Image file.'))
      expect(screen.getAllByRole('alert')).toHaveLength(1)
    })

    it('focus: the form heading takes focus; closing returns it to the header button', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      expect(screen.getByRole('heading', { level: 2, name: 'Add shipment' })).toHaveFocus()
      fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
      expect(screen.getByRole('button', { name: 'Add shipment' })).toHaveFocus()
    })

    it('at 1280 the form is a section with the fields in order; at 390 a dialog', () => {
      window.innerWidth = 1280
      const { unmount } = render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const labels = ['Shipment name', 'Product', 'Destination', 'Date', 'Product description (triggers AI classification)', 'HS code', 'Shipment value (INR)', 'Buyer name']
      const nodes = labels.map(l => screen.getByLabelText(l))
      for (let i = 0; i < nodes.length - 1; i++) {
        expect(nodes[i].compareDocumentPosition(nodes[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
      unmount()
      window.innerWidth = 390
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      expect(screen.getByRole('dialog', { name: 'Add shipment' })).toBeInTheDocument()
    })

    it('Save is disabled with the hint until the four required fields are set', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      const hint = 'Shipment name, product, destination and date are needed to save.'
      expect(screen.getByRole('button', { name: 'Save shipment' })).toBeDisabled()
      expect(screen.getByText(hint)).toBeInTheDocument()
      fill('Shipment name', 'Lot Z'); fill('Product', 'steel'); fill('Destination', 'EU'); fill('Date', '15/03/2025')
      expect(screen.getByRole('button', { name: 'Save shipment' })).toBeEnabled()
      expect(screen.queryByText(hint)).not.toBeInTheDocument()
    })

    it('Save sends the ISO date once, closes the form, clears the draft and shows no message', () => {
      window.innerWidth = 1280
      const onAddShipment = vi.fn()
      render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      fill('Shipment name', 'Lot Z'); fill('Product', 'steel'); fill('Destination', 'EU'); fill('Date', '15/03/2025')
      const save = screen.getByRole('button', { name: 'Save shipment' })
      fireEvent.click(save)
      fireEvent.click(save)
      expect(onAddShipment).toHaveBeenCalledTimes(1)
      expect(onAddShipment.mock.calls[0][0]).toMatchObject({ name: 'Lot Z', product: 'steel', country: 'EU', date: '2025-03-15' })
      expect(screen.queryByRole('heading', { level: 2, name: 'Add shipment' })).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(localStorage.getItem('cos_shipment_draft')).toBeNull()
    })

    it('a date that is not a date blocks Save with the format message', () => {
      window.innerWidth = 1280
      const onAddShipment = vi.fn()
      render(<Shipments {...defaultProps} onAddShipment={onAddShipment} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      fill('Shipment name', 'Lot Z'); fill('Product', 'steel'); fill('Destination', 'EU')
      fill('Date', '15/03/2025')
      fill('Date', '31/02/2025') // ten characters that are not a date
      fireEvent.click(screen.getByRole('button', { name: 'Save shipment' }))
      expect(onAddShipment).not.toHaveBeenCalled()
      expect(screen.getByText('Enter a date as dd/mm/yyyy.')).toBeInTheDocument()
    })

    it('suggestions are real buttons with aria-pressed and confidence badges; choosing moves focus to the HS code', async () => {
      window.innerWidth = 1280
      vi.mocked(classifyProductHSCode).mockResolvedValue({
        hs_code: '7208.51', confidence: 0.9, description: 'x',
        suggestions: [
          { hsCode: '7208.51', name: 'Hot-rolled flat', confidence: 'high', reason: 'a' },
          { hsCode: '7208.52', name: 'Hot-rolled thinner', confidence: 'medium', reason: 'b' },
        ],
      })
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      fill('Product description (triggers AI classification)', 'Hot rolled steel')
      fireEvent.click(screen.getByRole('button', { name: 'Suggest HS code' }))
      const first = await screen.findByRole('button', { name: /7208\.51/ })
      expect(first).toHaveAttribute('aria-pressed', 'true')
      const second = screen.getByRole('button', { name: /7208\.52/ })
      expect(second).toHaveAttribute('aria-pressed', 'false')
      expect(within(first).getByText('High')).toHaveAttribute('data-variant', 'success')
      expect(within(second).getByText('Medium')).toHaveAttribute('data-variant', 'warning')
      fireEvent.click(second)
      await waitFor(() => expect(screen.getByLabelText('HS code')).toHaveFocus())
      expect(screen.getByLabelText('HS code')).toHaveValue('7208.52')
    })

    it('one primary per area: the page and the form at 1280', () => {
      window.innerWidth = 1280
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      expect(primaries()).toEqual(['Add shipment', 'Save shipment'])
    })

    it('no raw ISO date with the form open and a draft restored', () => {
      window.innerWidth = 1280
      localStorage.setItem('cos_shipment_draft', JSON.stringify({ name: 'D', product: 'steel', description: '', country: 'EU', date: '2026-10-01', hsCode: '', shipmentValue: '', buyerName: '' }))
      render(<Shipments {...defaultProps} />)
      fireEvent.click(screen.getByRole('button', { name: 'Add shipment' }))
      expect(screen.getByText('Draft saved')).toBeInTheDocument()
      expect(isoDatesIn(pageText())).toEqual([])
    })
  })

  describe('locks and the FTA source line reach the shipment page (04-10)', () => {
    it('a locked Label check shows as a locked card in Checks and Upgrade plan calls onUpgrade', async () => {
      const onUpgrade = vi.fn()
      render(
        <Shipments
          {...defaultProps} openShipmentId="ship-1"
          lockedViews={new Set(['label-validator']) as never} onUpgrade={onUpgrade}
        />,
      )
      const panel = await waitFor(() => {
        const el = document.getElementById('tool-label-check')
        expect(el).not.toBeNull()
        return el as HTMLElement
      })
      fireEvent.click(within(panel).getByRole('button', { name: 'Upgrade plan' }))
      expect(onUpgrade).toHaveBeenCalledTimes(1)
    })

    it('with no lock set nothing on the page is locked', async () => {
      render(<Shipments {...defaultProps} openShipmentId="ship-1" />)
      await waitFor(() => expect(document.getElementById('tool-label-check')).not.toBeNull())
      expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Open label check' })).toBeInTheDocument()
    })
  })
})
