import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { Settings } from './Settings'
import type { CompanyProfile, CountryCode } from '@/types'

// The notification handlers talk to Supabase through these three; the rest of
// the module keeps its real implementation.
const { fetchNotificationSettings, updateNotificationSettings, sendWhatsAppAlert } = vi.hoisted(() => ({
  fetchNotificationSettings: vi.fn(),
  updateNotificationSettings: vi.fn(),
  sendWhatsAppAlert: vi.fn(),
}))
vi.mock('@/lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchNotificationSettings,
  updateNotificationSettings,
  sendWhatsAppAlert,
}))

beforeEach(() => {
  fetchNotificationSettings.mockReset().mockResolvedValue({ whatsapp_number: '+919876543210', whatsapp_alerts: true })
  updateNotificationSettings.mockReset().mockResolvedValue(undefined)
  sendWhatsAppAlert.mockReset().mockResolvedValue({ success: true })
})

const LOCK_LINE = 'You can change your product and markets once your saved choice has loaded.'

describe('Settings', () => {
  const mockProfile: CompanyProfile = {
    name: 'Test Company',
    size: 'small',
  }

  const defaultProps = {
    companyProfile: mockProfile,
    selectedProduct: 'steel',
    selectedCountries: ['EU', 'UAE'] as CountryCode[],
    onUpdateProfile: vi.fn(),
    onSelectProduct: vi.fn(),
    onToggleCountry: vi.fn(),
  }

  describe('Rendering', () => {
    it('renders without crashing', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByText(/settings/i)).toBeInTheDocument()
    })

    it('displays company profile section', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByText(/company profile/i)).toBeInTheDocument()
    })

    it('displays product category section', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByText(/product category/i)).toBeInTheDocument()
    })

    it('displays target markets section', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByText(/target markets/i)).toBeInTheDocument()
    })
  })

  describe('Company Profile', () => {
    it('displays company name input', () => {
      render(<Settings {...defaultProps} />)
      const input = screen.getByLabelText(/company name/i)
      expect(input).toHaveValue('Test Company')
    })

    it('calls onUpdateProfile when name changes', () => {
      const onUpdateProfile = vi.fn()
      render(<Settings {...defaultProps} onUpdateProfile={onUpdateProfile} />)

      const input = screen.getByLabelText(/company name/i)
      fireEvent.change(input, { target: { value: 'New Company' } })

      expect(onUpdateProfile).toHaveBeenCalledWith({
        name: 'New Company',
        size: 'small',
      })
    })

    it('displays company size options', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByTestId('size-micro')).toBeInTheDocument()
      expect(screen.getByTestId('size-small')).toBeInTheDocument()
      expect(screen.getByTestId('size-medium')).toBeInTheDocument()
      expect(screen.getByTestId('size-large')).toBeInTheDocument()
    })

    it('calls onUpdateProfile when size is selected', () => {
      const onUpdateProfile = vi.fn()
      render(<Settings {...defaultProps} onUpdateProfile={onUpdateProfile} />)

      fireEvent.click(screen.getByTestId('size-large'))

      expect(onUpdateProfile).toHaveBeenCalledWith({
        name: 'Test Company',
        size: 'large',
      })
    })
  })

  describe('Product Category', () => {
    it('displays product options', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByTestId('product-steel')).toBeInTheDocument()
      expect(screen.getByTestId('product-textiles')).toBeInTheDocument()
    })

    it('calls onSelectProduct when product is clicked', () => {
      const onSelectProduct = vi.fn()
      render(<Settings {...defaultProps} onSelectProduct={onSelectProduct} />)

      fireEvent.click(screen.getByTestId('product-textiles'))

      expect(onSelectProduct).toHaveBeenCalledWith('textiles')
    })

    it('highlights selected product', () => {
      render(<Settings {...defaultProps} selectedProduct="steel" />)
      const steelCard = screen.getByTestId('product-steel')
      expect(steelCard).toHaveStyle({ borderColor: expect.stringContaining('250') })
    })
  })

  describe('Target Markets', () => {
    it('displays all country options', () => {
      render(<Settings {...defaultProps} />)
      expect(screen.getByTestId('country-EU')).toBeInTheDocument()
      expect(screen.getByTestId('country-US')).toBeInTheDocument()
      expect(screen.getByTestId('country-UK')).toBeInTheDocument()
      expect(screen.getByTestId('country-UAE')).toBeInTheDocument()
      expect(screen.getByTestId('country-Japan')).toBeInTheDocument()
      expect(screen.getByTestId('country-Australia')).toBeInTheDocument()
    })

    it('shows selected count badge', () => {
      render(<Settings {...defaultProps} selectedCountries={['EU', 'UAE', 'UK']} />)
      expect(screen.getByText('3 selected')).toBeInTheDocument()
    })

    it('calls onToggleCountry when country is clicked', () => {
      const onToggleCountry = vi.fn()
      render(<Settings {...defaultProps} onToggleCountry={onToggleCountry} />)

      fireEvent.click(screen.getByTestId('country-Japan'))

      expect(onToggleCountry).toHaveBeenCalledWith('Japan')
    })

    it('shows Selected badge for selected countries', () => {
      render(<Settings {...defaultProps} selectedCountries={['EU']} />)
      const euCard = screen.getByTestId('country-EU')
      expect(euCard).toHaveTextContent('Selected')
    })
  })

  describe('Accessibility', () => {
    it('size options are keyboard accessible', () => {
      const onUpdateProfile = vi.fn()
      render(<Settings {...defaultProps} onUpdateProfile={onUpdateProfile} />)

      const sizeOption = screen.getByTestId('size-medium')
      fireEvent.keyDown(sizeOption, { key: 'Enter' })

      expect(onUpdateProfile).toHaveBeenCalled()
    })

    it('product options are keyboard accessible', () => {
      const onSelectProduct = vi.fn()
      render(<Settings {...defaultProps} onSelectProduct={onSelectProduct} />)

      const productOption = screen.getByTestId('product-chemicals')
      fireEvent.keyDown(productOption, { key: ' ' })

      expect(onSelectProduct).toHaveBeenCalledWith('chemicals')
    })

    it('country options are keyboard accessible', () => {
      const onToggleCountry = vi.fn()
      render(<Settings {...defaultProps} onToggleCountry={onToggleCountry} />)

      const countryOption = screen.getByTestId('country-UK')
      fireEvent.keyDown(countryOption, { key: 'Enter' })

      expect(onToggleCountry).toHaveBeenCalledWith('UK')
    })
  })

  describe('Company profile save state', () => {
    it('shows "Couldn\'t save" with a Retry button when the profile save failed', () => {
      const onRetryProfileSave = vi.fn()
      render(<Settings {...defaultProps} profileSaveState="failed" onRetryProfileSave={onRetryProfileSave} />)

      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your company details.")
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(onRetryProfileSave).toHaveBeenCalledTimes(1)
    })

    it('says Saved only once the save is confirmed', () => {
      render(<Settings {...defaultProps} profileSaveState="saved" />)

      // Badge also uses role="status", so find the banner by its text.
      expect(screen.getByText('Saved').closest('[role="status"]')).not.toBeNull()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('shows Saving while the save is in flight, without an alert or a Saved status', () => {
      render(<Settings {...defaultProps} profileSaveState="saving" />)

      expect(screen.getByText(/Saving/)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    })

    it('shows nothing when idle', () => {
      render(<Settings {...defaultProps} profileSaveState="idle" />)

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText('Saved')).not.toBeInTheDocument()
      expect(screen.queryByText(/Saving/)).not.toBeInTheDocument()
    })
  })

  describe('Product and markets save state', () => {
    it("shows Couldn't save your product and markets with a Retry that calls onRetrySettingsSave", () => {
      const onRetrySettingsSave = vi.fn()
      render(<Settings {...defaultProps} settingsSaveState="failed" onRetrySettingsSave={onRetrySettingsSave} />)

      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your product and markets.")
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      expect(onRetrySettingsSave).toHaveBeenCalledTimes(1)
    })

    it('says Saved when the product and markets save is confirmed', () => {
      render(<Settings {...defaultProps} settingsSaveState="saved" />)

      expect(screen.getByText('Saved').closest('[role="status"]')).not.toBeNull()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('keeps the profile and product states independent', () => {
      render(<Settings {...defaultProps} profileSaveState="saved" settingsSaveState="failed" />)

      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your product and markets.")
      expect(screen.getByText('Saved')).toBeInTheDocument()
    })
  })

  describe('Product and markets load failure (FIX-04)', () => {
    // CR-01: the 01-19 version of this case asserted that the options stay clickable while
    // the read has failed. That encoded the defect: a click saved the in-code defaults over the
    // user's saved row. Every option stays on screen (HR-12) but is locked until the read succeeds.
    it("shows Couldn't load your product and markets with a Retry, keeps every option on screen and locks them", () => {
      const onRetrySettingsLoad = vi.fn()
      const onSelectProduct = vi.fn()
      const onToggleCountry = vi.fn()
      render(<Settings {...defaultProps} onSelectProduct={onSelectProduct} onToggleCountry={onToggleCountry} settingsLoadFailed onRetrySettingsLoad={onRetrySettingsLoad} />)

      const alert = screen.getByRole('alert')
      expect(alert).toHaveTextContent("Couldn't load your product and markets.")
      fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
      expect(onRetrySettingsLoad).toHaveBeenCalledTimes(1)

      const product = screen.getByTestId('product-textiles')
      const country = screen.getByTestId('country-Japan')
      expect(product).toHaveAttribute('aria-disabled', 'true')
      expect(country).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(product)
      fireEvent.keyDown(product, { key: 'Enter' })
      fireEvent.click(country)
      fireEvent.keyDown(country, { key: 'Enter' })
      fireEvent.keyDown(country, { key: ' ' })
      expect(onSelectProduct).not.toHaveBeenCalled()
      expect(onToggleCountry).not.toHaveBeenCalled()
      expect(screen.getByText(LOCK_LINE)).toBeInTheDocument()
    })

    it('locks the options with the reason, and no load alert, while the first read is still in flight', () => {
      const onSelectProduct = vi.fn()
      const onToggleCountry = vi.fn()
      render(<Settings {...defaultProps} onSelectProduct={onSelectProduct} onToggleCountry={onToggleCountry} settingsLoaded={false} />)

      expect(screen.queryByText(/couldn't load your product and markets/i)).not.toBeInTheDocument()
      const product = screen.getByTestId('product-textiles')
      const country = screen.getByTestId('country-Japan')
      expect(product).toHaveAttribute('aria-disabled', 'true')
      expect(country).toHaveAttribute('aria-disabled', 'true')
      fireEvent.click(product)
      fireEvent.click(country)
      expect(onSelectProduct).not.toHaveBeenCalled()
      expect(onToggleCountry).not.toHaveBeenCalled()
      expect(screen.getByText(LOCK_LINE)).toBeInTheDocument()
    })

    it('shows no lock and no lock line when the saved choice has loaded, and the options still work', () => {
      const onSelectProduct = vi.fn()
      const onToggleCountry = vi.fn()
      render(<Settings {...defaultProps} onSelectProduct={onSelectProduct} onToggleCountry={onToggleCountry} />)

      expect(screen.queryByText(LOCK_LINE)).not.toBeInTheDocument()
      expect(document.querySelectorAll('[aria-disabled="true"]')).toHaveLength(0)
      fireEvent.click(screen.getByTestId('product-textiles'))
      expect(onSelectProduct).toHaveBeenCalledWith('textiles')
      fireEvent.click(screen.getByTestId('country-Japan'))
      expect(onToggleCountry).toHaveBeenCalledWith('Japan')
    })

    it('shows no such alert when the load did not fail', () => {
      const { rerender } = render(<Settings {...defaultProps} />)
      expect(screen.queryByText(/couldn't load your product and markets/i)).not.toBeInTheDocument()
      rerender(<Settings {...defaultProps} settingsLoadFailed={false} />)
      expect(screen.queryByText(/couldn't load your product and markets/i)).not.toBeInTheDocument()
    })
  })

  describe('Notification results are visible on screen', () => {
    const openNotifications = async () => {
      render(<Settings {...defaultProps} />)
      fireEvent.click(screen.getByRole('tab', { name: 'Notifications' }))
      // The number loads asynchronously; Send Test needs it.
      await waitFor(() => expect(screen.getByLabelText(/whatsapp number/i)).toHaveValue('+919876543210'))
    }

    it("shows Couldn't save notification preferences and keeps the error detail off screen", async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      updateNotificationSettings.mockRejectedValue(new Error('relation "companies" permission denied (db detail)'))
      await openNotifications()

      fireEvent.click(screen.getByRole('button', { name: /save notification/i }))

      expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save notification preferences.")
      expect(document.body.textContent).not.toMatch(/permission denied|db detail/i)
      expect(consoleError).toHaveBeenCalled()
      consoleError.mockRestore()
    })

    it('says "Notification preferences saved" after a successful save', async () => {
      await openNotifications()

      fireEvent.click(screen.getByRole('button', { name: /save notification/i }))

      expect(await screen.findByText('Notification preferences saved')).toBeInTheDocument()
      expect(updateNotificationSettings).toHaveBeenCalledTimes(1)
    })

    it('a sandbox Send Test says Not sent, never claims a message went out, and names no secret', async () => {
      sendWhatsAppAlert.mockResolvedValue({ success: true, simulated: true })
      await openNotifications()

      fireEvent.click(screen.getByRole('button', { name: 'Send Test' }))

      expect(await screen.findByText('Not sent: WhatsApp sending is not switched on yet.')).toBeInTheDocument()
      expect(screen.queryByText(/Test message sent/)).not.toBeInTheDocument()
      expect(document.body.textContent).not.toMatch(/META_WHATSAPP_TOKEN/)
    })

    it('a real Send Test says the message was sent', async () => {
      sendWhatsAppAlert.mockResolvedValue({ success: true })
      await openNotifications()

      fireEvent.click(screen.getByRole('button', { name: 'Send Test' }))

      expect(await screen.findByText('Test message sent to your WhatsApp.')).toBeInTheDocument()
    })

    it('a failed Send Test says "Test not sent." without the provider error', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      sendWhatsAppAlert.mockRejectedValue(new Error('Edge Function returned a non-2xx status code (secret provider detail)'))
      await openNotifications()

      fireEvent.click(screen.getByRole('button', { name: 'Send Test' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('Test not sent.')
      expect(document.body.textContent).not.toMatch(/non-2xx|provider detail/i)
      consoleError.mockRestore()
    })
  })
})
