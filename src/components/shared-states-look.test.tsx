import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ds } from '@theme/ds'
import { LoadingSkeleton } from './LoadingSkeleton'
import { Spinner } from './Spinner'
import { Toast } from './Toast'
import { Input, Textarea } from './Input'
import { Tabs, TabList, Tab, TabPanels, TabPanel, type TabsVariant } from './Tabs'
import { Modal } from './Modal'

// Plan 02.1-03 (Release B-2): the look contract for the shared loading, notice,
// field, tab and modal components. Colours are read through the ds tokens so no
// hex is repeated here.

describe('LoadingSkeleton look', () => {
  it('is an aria-busy container with visually hidden Loading text', () => {
    const { container } = render(<LoadingSkeleton />)
    const root = container.querySelector('[aria-busy="true"]')
    expect(root).not.toBeNull()
    const hidden = root?.querySelector('.ds-visually-hidden')
    expect(hidden).not.toBeNull()
    expect(hidden).toHaveTextContent('Loading')
  })

  it('draws grey bars with the ds-skeleton class and a 4px radius', () => {
    const { container } = render(<LoadingSkeleton count={3} />)
    const bars = container.querySelectorAll('.ds-skeleton')
    expect(bars).toHaveLength(3)
    for (const bar of Array.from(bars)) {
      expect(bar).toHaveStyle({ backgroundColor: ds.colors.skeleton, borderRadius: '4px' })
    }
  })

  it('does not paint the bars white and keeps the circle round', () => {
    const { container } = render(<LoadingSkeleton variant="circle" />)
    const bar = container.querySelector('.ds-skeleton') as HTMLElement
    expect(bar.style.backgroundColor).not.toBe('')
    expect(bar).not.toHaveStyle({ backgroundColor: ds.colors.surface })
    expect(bar).toHaveStyle({ borderRadius: '50%' })
  })

  it('leaves the pulse to ds.css so reduced motion can stop it (no inline animation)', () => {
    const { container } = render(<LoadingSkeleton />)
    const bar = container.querySelector('.ds-skeleton') as HTMLElement
    expect(bar.style.animation).toBe('')
    expect(container.querySelector('style')).toBeNull()
  })
})

describe('Spinner look', () => {
  it('defaults to the teal accent with a divider-grey track', () => {
    render(<Spinner />)
    const spinner = screen.getByRole('status')
    expect(spinner).toHaveStyle({ borderTopColor: ds.colors.accent })
    expect(spinner).toHaveStyle({ borderRightColor: ds.colors.divider })
    expect(spinner).toHaveStyle({ borderBottomColor: ds.colors.divider })
    expect(spinner).toHaveStyle({ borderLeftColor: ds.colors.divider })
  })

  it('lets a passed colour win', () => {
    render(<Spinner color={ds.colors.onAccent} />)
    expect(screen.getByRole('status')).toHaveStyle({ borderTopColor: ds.colors.onAccent })
  })
})

describe('Toast look', () => {
  const TONES = {
    success: { icon: 'lucide-circle-check', border: ds.colors.status.done.border },
    error: { icon: 'lucide-circle-alert', border: ds.colors.status.breach.border },
    warning: { icon: 'lucide-triangle-alert', border: ds.colors.status.needs.border },
    info: { icon: 'lucide-info', border: ds.colors.status.info.border },
  } as const

  for (const type of Object.keys(TONES) as Array<keyof typeof TONES>) {
    const spec = TONES[type]
    it(`${type}: white surface, 1px tone border, ${spec.icon}, overlay shadow, 6px radius`, () => {
      render(<Toast message="Saved your ticks" type={type} />)
      const toast = screen.getByRole('alert')
      expect(toast).toHaveTextContent('Saved your ticks')
      expect(toast).toHaveStyle({
        backgroundColor: ds.colors.surface,
        color: ds.colors.text,
        boxShadow: ds.shadow.overlay,
        borderRadius: '6px',
      })
      expect(toast.style.border).toContain('1px solid')
      expect(toast).toHaveStyle({ borderColor: spec.border })
      const svg = toast.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg?.getAttribute('class')).toContain(spec.icon)
    })
  }

  it('never fills a tone with the teal accent, and a warning is not teal', () => {
    for (const type of ['success', 'error', 'warning', 'info'] as const) {
      const { unmount } = render(<Toast message="x" type={type} />)
      const toast = screen.getByRole('alert')
      expect(toast).not.toHaveStyle({ backgroundColor: ds.colors.accent })
      expect(toast).not.toHaveStyle({ borderColor: ds.colors.accent })
      unmount()
    }
  })

  it('has a labelled close control with a line icon', () => {
    render(<Toast message="x" />)
    const close = screen.getByRole('button', { name: 'Close notice' })
    expect(close.querySelector('svg')?.getAttribute('class')).toContain('lucide-x')
    expect(close.className).toContain('tap-44')
  })
})

describe('Input look', () => {
  it('puts the ds-control class and the form-control border on the input, with no inline height', () => {
    render(<Input label="Company name" />)
    const input = screen.getByLabelText('Company name') as HTMLInputElement
    expect(input.className).toContain('ds-control')
    expect(input).toHaveStyle({ borderColor: ds.colors.inputBorder })
    expect(input.style.minHeight).toBe('')
    expect(input.style.height).toBe('')
    expect(input.style.fontSize).toBe('')
  })

  it('merges a caller className with ds-control', () => {
    render(<Input label="Code" className="mine" />)
    const input = screen.getByLabelText('Code')
    expect(input.className).toContain('ds-control')
    expect(input.className).toContain('mine')
  })

  it('sets the label at 12px, weight 600, above the field', () => {
    render(<Input label="Company name" />)
    const label = screen.getByText('Company name')
    expect(label.tagName).toBe('LABEL')
    expect(label).toHaveStyle({ fontSize: '12px', fontWeight: '600' })
  })

  it('shows an error in the breach red with a circle-alert icon, linked by aria-describedby', () => {
    render(<Input label="IEC code" error="IEC must be 10 digits" />)
    const input = screen.getByLabelText('IEC code')
    const describedBy = input.getAttribute('aria-describedby') ?? ''
    expect(describedBy).not.toBe('')
    const note = document.getElementById(describedBy.split(' ')[0]) as HTMLElement
    expect(note).toHaveTextContent('IEC must be 10 digits')
    expect(note).toHaveStyle({ color: ds.colors.status.breach.text })
    expect(note.querySelector('svg')?.getAttribute('class')).toContain('lucide-circle-alert')
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('links a hint by aria-describedby and keeps a caller aria-describedby', () => {
    render(<Input label="Email" hint="Work address" aria-describedby="extra" />)
    const input = screen.getByLabelText('Email')
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ')
    expect(ids).toContain('extra')
    const hint = ids.map((i) => document.getElementById(i)).find((el) => el?.textContent === 'Work address')
    expect(hint).toBeTruthy()
  })

  it('keeps addons and native props working', () => {
    render(<Input label="Value" leftAddon="Rs" placeholder="0" disabled />)
    expect(screen.getByText('Rs')).toBeInTheDocument()
    expect(screen.getByLabelText('Value')).toBeDisabled()
  })

  it('Textarea follows the same rules', () => {
    render(<Textarea label="Remarks" error="Required" />)
    const area = screen.getByLabelText('Remarks')
    expect(area.className).toContain('ds-control')
    expect(area).toHaveStyle({ borderColor: ds.colors.status.breach.mark })
    const note = document.getElementById(area.getAttribute('aria-describedby') ?? '') as HTMLElement
    expect(note).toHaveStyle({ color: ds.colors.status.breach.text })
    expect(note.querySelector('svg')?.getAttribute('class')).toContain('lucide-circle-alert')
  })

  it('Textarea without an error has the plain form-control border', () => {
    render(<Textarea label="Notes" />)
    const area = screen.getByLabelText('Notes')
    expect(area).toHaveStyle({ borderColor: ds.colors.inputBorder })
    expect(area.style.height).toBe('')
  })
})

describe('Tabs look', () => {
  function renderTabs(variant: TabsVariant) {
    return render(
      <Tabs variant={variant}>
        <TabList>
          <Tab>One</Tab>
          <Tab>Two</Tab>
        </TabList>
        <TabPanels>
          <TabPanel>First</TabPanel>
          <TabPanel>Second</TabPanel>
        </TabPanels>
      </Tabs>,
    )
  }

  it('underline: the selected tab has a 2px teal bottom border and the other has none', () => {
    renderTabs('underline')
    const [one, two] = screen.getAllByRole('tab')
    expect(one.style.borderBottom).toContain('2px solid')
    expect(one).toHaveStyle({ borderBottomColor: ds.colors.accent })
    expect(two.style.borderBottom).not.toContain('2px solid')
  })

  it('default: the selected tab has the same 2px teal underline', () => {
    renderTabs('default')
    const [one] = screen.getAllByRole('tab')
    expect(one.style.borderBottom).toContain('2px solid')
    expect(one).toHaveStyle({ borderBottomColor: ds.colors.accent })
  })

  it('pills: the selected tab is a grey fill with dark text, not teal', () => {
    renderTabs('pills')
    const [one, two] = screen.getAllByRole('tab')
    expect(one).toHaveStyle({ backgroundColor: ds.colors.surfaceMuted, color: ds.colors.text, fontWeight: '600' })
    expect(one).not.toHaveStyle({ backgroundColor: ds.colors.accent })
    expect(two).not.toHaveStyle({ backgroundColor: ds.colors.surfaceMuted })
  })

  for (const variant of ['default', 'pills', 'underline'] as const) {
    it(`${variant}: no radius above 4px on the list or any tab`, () => {
      renderTabs(variant)
      const nodes = [screen.getByRole('tablist'), ...screen.getAllByRole('tab')]
      for (const node of nodes) {
        const radius = node.style.borderRadius
        if (radius) expect(parseFloat(radius)).toBeLessThanOrEqual(4)
      }
    })
  }
})

describe('Modal look', () => {
  function renderModal() {
    return render(
      <Modal open onClose={() => {}} title="Confirm">
        <p>Body</p>
      </Modal>,
    )
  }

  it('has a 6px panel with the one overlay shadow', () => {
    renderModal()
    const panel = screen.getByRole('dialog').firstElementChild as HTMLElement
    expect(panel).toHaveStyle({ borderRadius: '6px', boxShadow: ds.shadow.overlay })
  })

  it('uses the ds scrim for the backdrop', () => {
    renderModal()
    const backdrop = screen.getByRole('dialog')
    expect(backdrop).toHaveStyle({ backgroundColor: `${ds.colors.scrim}73` })
  })

  it('enters with a fade only: no translate and no scale in the keyframes', () => {
    renderModal()
    const css = Array.from(document.querySelectorAll('style'))
      .map((n) => n.textContent ?? '')
      .join('\n')
    expect(css).toContain('@keyframes')
    expect(css).not.toContain('translate')
    expect(css).not.toContain('scale')
  })

  it('has a labelled lucide X close control and a heading at the heading size', () => {
    renderModal()
    const close = screen.getByRole('button', { name: 'Close dialog' })
    expect(close.querySelector('svg')?.getAttribute('class')).toContain('lucide-x')
    expect(close.className).toContain('tap-44')
    expect(screen.getByRole('heading', { name: 'Confirm' })).toHaveStyle({ fontSize: ds.fontSize.heading })
  })
})
