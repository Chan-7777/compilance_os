// ============================================================================
// Settings View - Configuration for product and market selection + notifications
// ============================================================================

import { useState, useEffect } from 'react'
import { useMobile } from '@/hooks/useMobile'
import { Card, CardContent } from '@/components/Card'
import { Button } from '@/components/Button'
import { Badge } from '@/components/Badge'
import { Banner, type BannerMessage, type SaveState } from '@/components/Banner'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { colors, spacing, borderRadius } from '@theme/index'
import { PRODUCT_CATEGORIES } from '@/data'
import { validateGstin } from '@/lib/gstin'
import { DGFT_STATES, DGFT_PORTS } from '@/lib/dgft-reference-maps'
import { resolveStatePick, resolvePortPick, applyStatePick } from '@/lib/reference-pickers'
import { fetchNotificationSettings, updateNotificationSettings, sendWhatsAppAlert } from '@/lib/api'
import type { NotificationSettings } from '@/lib/api'
import { AccountantAccess } from './AccountantAccess'
import type { CountryCode, CompanyProfile, CompanySize } from '@/types'

export interface SettingsProps {
  companyProfile: CompanyProfile
  selectedProduct: string
  selectedCountries: CountryCode[]
  onUpdateProfile: (profile: CompanyProfile) => void
  /** Whether the last company profile edit reached the database. */
  profileSaveState?: SaveState
  onRetryProfileSave?: () => void
  /** Whether the last product / target-market change reached the database. */
  settingsSaveState?: SaveState
  onRetrySettingsSave?: () => void
  /** True when the user_settings read failed: the selection shown is the in-code default, not the user's. */
  settingsLoadFailed?: boolean
  /** False until the saved product and markets have loaded; until then the options are locked. */
  settingsLoaded?: boolean
  /** Re-runs only the user_settings read. */
  onRetrySettingsLoad?: () => void
  onSelectProduct: (productId: string) => void
  onToggleCountry: (country: CountryCode) => void
  onNavigateToDashboard?: () => void
  /** Owner/admin: show the Accountant access tab (CA consent). */
  canManageAccountants?: boolean
  /** Called after a CA request is accepted, rejected or revoked. */
  onAccountantAccessChange?: () => void
}

const COUNTRY_LIST: Array<{ code: CountryCode; name: string; flag: string }> = [
  { code: 'EU', name: 'European Union', flag: '🇪🇺' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'UK', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'UAE', name: 'United Arab Emirates', flag: '🇦🇪' },
  { code: 'Japan', name: 'Japan', flag: '🇯🇵' },
  { code: 'Australia', name: 'Australia', flag: '🇦🇺' },
]

const COMPANY_SIZES: Array<{ id: CompanySize; label: string; description: string }> = [
  { id: 'micro', label: 'Micro', description: '< 10 employees' },
  { id: 'small', label: 'Small', description: '10-50 employees' },
  { id: 'medium', label: 'Medium', description: '50-250 employees' },
  { id: 'large', label: 'Large', description: '250+ employees' },
]

export function Settings({
  companyProfile,
  selectedProduct,
  selectedCountries,
  onUpdateProfile,
  profileSaveState = 'idle',
  onRetryProfileSave,
  settingsSaveState = 'idle',
  onRetrySettingsSave,
  settingsLoadFailed = false,
  settingsLoaded = true,
  onRetrySettingsLoad,
  onSelectProduct,
  onToggleCountry,
  onNavigateToDashboard,
  canManageAccountants = false,
  onAccountantAccessChange,
}: SettingsProps) {
  const isMobile = useMobile()
  const [activeTab, setActiveTab] = useState(0)

  // Notifications state
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>({ whatsapp_number: null, whatsapp_alerts: false })
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifSaving, setNotifSaving] = useState(false)
  const [testSending, setTestSending] = useState(false)
  // Result of the last notification save or test message, shown on screen.
  const [notifMessage, setNotifMessage] = useState<BannerMessage | null>(null)

  useEffect(() => {
    setNotifLoading(true)
    fetchNotificationSettings()
      .then(s => setNotifSettings(s))
      .catch(() => { /* column may not exist yet — stay at defaults */ })
      .finally(() => setNotifLoading(false))
  }, [])

  // Error detail goes to the console only; the screen gets fixed neutral text.
  const handleSaveNotifications = async () => {
    setNotifSaving(true)
    setNotifMessage(null)
    try {
      await updateNotificationSettings(notifSettings)
      setNotifMessage({ kind: 'ok', text: 'Notification preferences saved' })
    } catch (err) {
      console.error('Notification preferences were not saved:', err)
      setNotifMessage({ kind: 'error', text: "Couldn't save notification preferences." })
    } finally {
      setNotifSaving(false)
    }
  }

  const handleTestWhatsApp = async () => {
    if (!notifSettings.whatsapp_number) return
    setTestSending(true)
    setNotifMessage(null)
    try {
      const result = await sendWhatsAppAlert({
        to: notifSettings.whatsapp_number,
        severity: 'info',
        country: 'ComplianceOS',
        message: 'This is a test alert from ComplianceOS. Your WhatsApp notifications are working correctly.',
      })
      if (result.simulated) {
        // Sandbox: nothing was delivered, so do not say it was.
        setNotifMessage({ kind: 'error', text: 'Not sent: WhatsApp sending is not switched on yet.' })
      } else if (result.success && !result.skipped) {
        setNotifMessage({ kind: 'ok', text: 'Test message sent to your WhatsApp.' })
      } else {
        setNotifMessage({ kind: 'error', text: 'Test not sent.' })
      }
    } catch (err) {
      console.error('WhatsApp test message was not sent:', err)
      setNotifMessage({ kind: 'error', text: 'Test not sent.' })
    } finally {
      setTestSending(false)
    }
  }

  const containerStyle: React.CSSProperties = {
    padding: isMobile ? spacing.md : spacing.lg,
    maxWidth: '100%',
    boxSizing: 'border-box',
  }

  const headerStyle: React.CSSProperties = {
    marginBottom: spacing.xl,
  }

  const titleStyle: React.CSSProperties = {
    fontSize: '1.5rem',
    fontWeight: 700,
    margin: 0,
    marginBottom: spacing.xs,
    color: colors.text,
  }

  const subtitleStyle: React.CSSProperties = {
    color: colors.textMuted,
    fontSize: '0.875rem',
    margin: 0,
  }

  const sectionStyle: React.CSSProperties = {
    marginBottom: spacing.xl,
  }

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: '1.125rem',
    fontWeight: 600,
    marginBottom: spacing.md,
    color: colors.text,
  }

  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: spacing.md,
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: spacing.sm,
    border: `1px solid ${colors.border}`,
    borderRadius: borderRadius.md,
    fontSize: '1rem',
    backgroundColor: colors.white,
  }

  const optionCardStyle = (isSelected: boolean): React.CSSProperties => ({
    padding: spacing.md,
    border: `2px solid ${isSelected ? colors.primary : colors.border}`,
    borderRadius: borderRadius.lg,
    backgroundColor: isSelected ? colors.surface : colors.white,
    cursor: 'pointer',
    transition: 'all 0.2s',
  })

  // Until the saved product and markets have loaded, what is selected is the in-code default,
  // not the user's choice, and a click would save it over the saved row. The options stay on
  // screen (HR-12) but do nothing, and the line under the heading says why.
  const selectionLocked = settingsLoadFailed || !settingsLoaded
  const lockedStyle: React.CSSProperties = selectionLocked ? { opacity: 0.55, cursor: 'not-allowed' } : {}

  const countryCardStyle = (isSelected: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    border: `2px solid ${isSelected ? colors.primary : colors.border}`,
    borderRadius: borderRadius.lg,
    backgroundColor: isSelected ? colors.surface : colors.white,
    cursor: 'pointer',
    transition: 'all 0.2s',
  })

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <h2 style={titleStyle}>Settings</h2>
        <p style={subtitleStyle}>Configure your export compliance profile</p>
      </div>

      <Tabs index={activeTab} onChange={setActiveTab}>
        <TabList>
          <Tab>Profile &amp; Markets</Tab>
          <Tab>Notifications</Tab>
          {canManageAccountants && <Tab>Accountant access</Tab>}
        </TabList>
        <TabPanels>
          {/* Tab 1: Profile & Markets */}
          <TabPanel>
            {/* Company Profile Section */}
            <div style={sectionStyle}>
              <h3 style={sectionTitleStyle}>Company Profile</h3>
              {profileSaveState === 'saving' && (
                <div aria-live="polite" style={{ color: colors.textMuted, fontSize: '0.85rem', marginBottom: spacing.md }}>Saving…</div>
              )}
              {profileSaveState === 'saved' && <Banner kind="ok" text="Saved" />}
              {profileSaveState === 'failed' && (
                <Banner kind="error" text="Couldn't save your company details." onRetry={onRetryProfileSave} />
              )}
              <Card>
                <CardContent>
                  <div style={{ marginBottom: spacing.md }}>
                    <label
                      htmlFor="company-name"
                      style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                    >
                      Company Name
                    </label>
                    <input
                      id="company-name"
                      type="text"
                      value={companyProfile.name}
                      onChange={e => onUpdateProfile({ ...companyProfile, name: e.target.value })}
                      style={inputStyle}
                      placeholder="Enter company name"
                    />
                  </div>
                  <div style={{ marginBottom: spacing.md }}>
                    <label
                      htmlFor="iec-code"
                      style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                    >
                      IEC Code (Import Export Code)
                    </label>
                    <input
                      id="iec-code"
                      type="text"
                      value={companyProfile.iec ?? ''}
                      onChange={e => onUpdateProfile({ ...companyProfile, iec: e.target.value })}
                      style={inputStyle}
                      placeholder="e.g. 0388277364"
                      maxLength={10}
                    />
                  </div>
                  <div style={{ marginBottom: spacing.md }}>
                    <label
                      htmlFor="gstin"
                      style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                    >
                      GSTIN
                    </label>
                    <input
                      id="gstin"
                      type="text"
                      value={companyProfile.gstin ?? ''}
                      onChange={e => onUpdateProfile({ ...companyProfile, gstin: e.target.value.toUpperCase() })}
                      style={inputStyle}
                      placeholder="e.g. 27AABCU9603R1Z5"
                      maxLength={15}
                    />
                    {/* A transposed digit here reaches the RoDTEP claim
                        register, the LC template and the CoO worksheet. Catch
                        it at entry, not at filing. */}
                    {(() => {
                      const raw = companyProfile.gstin ?? ''
                      if (raw.trim().length === 0) return null
                      const check = validateGstin(raw, companyProfile.state)
                      if (check.valid) {
                        return (
                          <div style={{ marginTop: spacing.xs, fontSize: '0.75rem', color: colors.surfaces.successText }}>
                            Valid · {check.stateFromCode}
                          </div>
                        )
                      }
                      return (
                        <div style={{ marginTop: spacing.xs, fontSize: '0.75rem', color: colors.surfaces.dangerText }}>
                          {check.error}
                        </div>
                      )
                    })()}
                  </div>

                  {/* ICEGATE / Customs Filing Fields */}
                  <div style={{
                    marginTop: spacing.md,
                    marginBottom: spacing.sm,
                    paddingTop: spacing.md,
                    borderTop: `1px solid ${colors.border}`,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: colors.textMuted,
                    textTransform: 'uppercase' as const,
                    letterSpacing: '0.5px',
                  }}>
                    Customs Filing Details (ICEGATE)
                  </div>
                  <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginBottom: spacing.md }}>
                    Used in Shipping Bill generation. All fields optional — defaults applied if blank.
                  </div>

                  <div style={{ marginBottom: spacing.md }}>
                    <label
                      htmlFor="company-address"
                      style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                    >
                      Registered Address
                    </label>
                    <input
                      id="company-address"
                      type="text"
                      value={companyProfile.address ?? ''}
                      onChange={e => onUpdateProfile({ ...companyProfile, address: e.target.value })}
                      style={inputStyle}
                      placeholder="e.g. 101 Export House, MIDC"
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.md, marginBottom: spacing.md }}>
                    <div>
                      <label
                        htmlFor="company-city"
                        style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                      >
                        City
                      </label>
                      <input
                        id="company-city"
                        type="text"
                        value={companyProfile.city ?? ''}
                        onChange={e => onUpdateProfile({ ...companyProfile, city: e.target.value })}
                        style={inputStyle}
                        placeholder="e.g. Mumbai"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="company-state"
                        style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                      >
                        State
                      </label>
                      {/* A saved value the DGFT list lacks stays selected, as
                          its own option, until the user picks another. */}
                      {(() => {
                        const pick = resolveStatePick(companyProfile.state)
                        return (
                          <>
                            <select
                              id="company-state"
                              value={pick.kind === 'empty' ? '' : pick.value}
                              onChange={e => onUpdateProfile(applyStatePick(companyProfile, e.target.value))}
                              style={inputStyle}
                            >
                              <option value="" disabled>Select state</option>
                              {pick.kind === 'unlisted' && (
                                <option value={pick.value}>{pick.value} (not in DGFT list)</option>
                              )}
                              {DGFT_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                            {pick.kind === 'unlisted' && (
                              <div style={{ marginTop: spacing.xs, fontSize: '0.75rem', color: colors.surfaces.warningText }}>
                                Saved as "{pick.value}", which is not in the DGFT state list. Kept until you pick one.
                              </div>
                            )}
                          </>
                        )
                      })()}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.md, marginBottom: spacing.md }}>
                    <div>
                      <label
                        htmlFor="company-pin"
                        style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                      >
                        PIN Code
                      </label>
                      <input
                        id="company-pin"
                        type="text"
                        value={companyProfile.pin ?? ''}
                        onChange={e => onUpdateProfile({ ...companyProfile, pin: e.target.value })}
                        style={inputStyle}
                        placeholder="e.g. 400001"
                        maxLength={6}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="company-state-code"
                        style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                      >
                        State Code (2-letter)
                      </label>
                      <input
                        id="company-state-code"
                        type="text"
                        value={companyProfile.stateCode ?? ''}
                        onChange={e => onUpdateProfile({ ...companyProfile, stateCode: e.target.value.toUpperCase() })}
                        style={inputStyle}
                        placeholder="e.g. MH"
                        maxLength={2}
                      />
                    </div>
                  </div>

                  <div style={{ marginBottom: spacing.md }}>
                    <label
                      htmlFor="port-of-loading"
                      style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}
                    >
                      Port of Loading (ICEGATE Code)
                    </label>
                    <input
                      id="port-of-loading"
                      type="text"
                      value={companyProfile.portOfLoading ?? ''}
                      onChange={e => onUpdateProfile({ ...companyProfile, portOfLoading: e.target.value.toUpperCase() })}
                      style={inputStyle}
                      placeholder="Type a code or place, e.g. INNSA1 or Mundra"
                      list="dgft-ports"
                      autoComplete="off"
                    />
                    <datalist id="dgft-ports">
                      {DGFT_PORTS.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
                    </datalist>
                    {(() => {
                      const pick = resolvePortPick(companyProfile.portOfLoading)
                      if (pick.kind === 'empty') return null
                      if (pick.kind === 'listed') {
                        return (
                          <div style={{ marginTop: spacing.xs, fontSize: '0.75rem', color: colors.textMuted }}>
                            {pick.value} · {pick.label}
                          </div>
                        )
                      }
                      return (
                        <div style={{ marginTop: spacing.xs, fontSize: '0.75rem', color: colors.surfaces.warningText }}>
                          "{pick.value}" is not in the DGFT port list. That list is an extract and may be
                          incomplete, so it is kept as typed; check it against your shipping bill.
                        </div>
                      )
                    })()}
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: spacing.sm, fontWeight: 500 }}>
                      Company Size
                    </label>
                    <div style={gridStyle}>
                      {COMPANY_SIZES.map(size => (
                        <div
                          key={size.id}
                          role="button"
                          tabIndex={0}
                          aria-pressed={companyProfile.size === size.id}
                          onClick={() => onUpdateProfile({ ...companyProfile, size: size.id })}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              onUpdateProfile({ ...companyProfile, size: size.id })
                            }
                          }}
                          style={optionCardStyle(companyProfile.size === size.id)}
                          data-testid={`size-${size.id}`}
                        >
                          <div style={{ fontWeight: 600 }}>{size.label}</div>
                          <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                            {size.description}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Product Category Section */}
            <div style={sectionStyle}>
              <h3 style={sectionTitleStyle}>Product Category</h3>
              {settingsLoadFailed && (
                <Banner kind="error" text="Couldn't load your product and markets." onRetry={onRetrySettingsLoad} />
              )}
              {selectionLocked && (
                <div style={{ color: colors.textMuted, fontSize: '0.85rem', marginBottom: spacing.md }}>
                  You can change your product and markets once your saved choice has loaded.
                </div>
              )}
              {settingsSaveState === 'saving' && (
                <div aria-live="polite" style={{ color: colors.textMuted, fontSize: '0.85rem', marginBottom: spacing.md }}>Saving…</div>
              )}
              {settingsSaveState === 'saved' && <Banner kind="ok" text="Saved" />}
              {settingsSaveState === 'failed' && (
                <Banner kind="error" text="Couldn't save your product and markets." onRetry={onRetrySettingsSave} />
              )}
              <div style={gridStyle}>
                {PRODUCT_CATEGORIES.map(product => (
                  <div
                    key={product.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selectedProduct === product.id}
                    aria-disabled={selectionLocked ? true : undefined}
                    onClick={() => { if (!selectionLocked) onSelectProduct(product.id) }}
                    onKeyDown={e => {
                      if (!selectionLocked && (e.key === 'Enter' || e.key === ' ')) {
                        onSelectProduct(product.id)
                      }
                    }}
                    style={{ ...optionCardStyle(selectedProduct === product.id), ...lockedStyle }}
                    data-testid={`product-${product.id}`}
                  >
                    <div style={{ fontSize: '1.5rem', marginBottom: spacing.xs }}>{product.icon}</div>
                    <div style={{ fontWeight: 600 }}>{product.label}</div>
                    <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>
                      HS: {product.hsPrefix.join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Target Markets Section */}
            <div style={sectionStyle}>
              <h3 style={sectionTitleStyle}>
                Target Markets
                <div style={{ marginLeft: spacing.sm, display: 'inline-block' }}>
                  <Badge variant="default" size="sm">
                    {selectedCountries.length} selected
                  </Badge>
                </div>
              </h3>
              <div style={gridStyle}>
                {COUNTRY_LIST.map(country => (
                  <div
                    key={country.code}
                    role="checkbox"
                    tabIndex={0}
                    aria-checked={selectedCountries.includes(country.code)}
                    aria-disabled={selectionLocked ? true : undefined}
                    onClick={() => { if (!selectionLocked) onToggleCountry(country.code) }}
                    onKeyDown={e => {
                      if (!selectionLocked && (e.key === 'Enter' || e.key === ' ')) {
                        onToggleCountry(country.code)
                      }
                    }}
                    style={{ ...countryCardStyle(selectedCountries.includes(country.code)), ...lockedStyle }}
                    data-testid={`country-${country.code}`}
                  >
                    <span style={{ fontSize: '1.5rem' }}>{country.flag}</span>
                    <div>
                      <div style={{ fontWeight: 600 }}>{country.name}</div>
                      <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>{country.code}</div>
                    </div>
                    {selectedCountries.includes(country.code) && (
                      <div style={{ marginLeft: 'auto' }}>
                        <Badge variant="success" size="sm">
                          Selected
                        </Badge>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {onNavigateToDashboard && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: spacing.lg }}>
                <Button variant="primary" onClick={onNavigateToDashboard}>
                  Go to Dashboard →
                </Button>
              </div>
            )}
          </TabPanel>

          {/* Tab 2: Notifications */}
          <TabPanel>
            <div style={sectionStyle}>
              <h3 style={sectionTitleStyle}>WhatsApp Alerts</h3>
              {notifMessage && <Banner {...notifMessage} />}
              <div style={{ padding: spacing.sm, marginBottom: spacing.md, backgroundColor: colors.surface, borderRadius: borderRadius.md, fontSize: '0.8rem', color: colors.textMuted, lineHeight: 1.6 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-flex', marginRight: '6px', verticalAlign: 'middle', color: colors.accent }}>
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
                </svg>
                Get instant WhatsApp messages when critical regulatory changes affect your export markets. Powered by Meta WhatsApp Cloud API.
              </div>
              <Card>
                <CardContent>
                  {notifLoading ? (
                    <div style={{ textAlign: 'center', padding: spacing.md, color: colors.textMuted }}>Loading…</div>
                  ) : (
                    <>
                      <div style={{ marginBottom: spacing.lg }}>
                        <label htmlFor="wa-number" style={{ display: 'block', marginBottom: spacing.xs, fontWeight: 500 }}>
                          WhatsApp Number
                        </label>
                        <div style={{ display: 'flex', gap: spacing.sm }}>
                          <input
                            id="wa-number"
                            type="tel"
                            value={notifSettings.whatsapp_number ?? ''}
                            onChange={e => setNotifSettings(s => ({ ...s, whatsapp_number: e.target.value || null }))}
                            placeholder="+91 98765 43210"
                            style={{ flex: 1, padding: spacing.sm, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, fontSize: '1rem', backgroundColor: colors.white, fontFamily: 'inherit' }}
                          />
                          <Button
                            variant="ghost"
                            onClick={handleTestWhatsApp}
                            disabled={testSending || !notifSettings.whatsapp_number}
                          >
                            {testSending ? 'Sending…' : 'Send Test'}
                          </Button>
                        </div>
                        <div style={{ marginTop: spacing.xs, fontSize: '0.75rem', color: colors.textMuted }}>
                          Use E.164 format, e.g. +919876543210
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${spacing.md} 0`, borderTop: `1px solid ${colors.border}` }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Enable WhatsApp Alerts</div>
                          <div style={{ fontSize: '0.75rem', color: colors.textMuted, marginTop: '2px' }}>
                            Receive critical regulatory updates instantly on WhatsApp
                          </div>
                        </div>
                        <button
                          role="switch"
                          aria-checked={notifSettings.whatsapp_alerts}
                          onClick={() => setNotifSettings(s => ({ ...s, whatsapp_alerts: !s.whatsapp_alerts }))}
                          style={{
                            width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
                            backgroundColor: notifSettings.whatsapp_alerts ? colors.accent : colors.border,
                            position: 'relative', transition: 'background 200ms ease', flexShrink: 0,
                          }}
                        >
                          <span style={{
                            position: 'absolute', top: 3, left: notifSettings.whatsapp_alerts ? 23 : 3,
                            width: 18, height: 18, borderRadius: '50%', backgroundColor: colors.white,
                            transition: 'left 200ms ease', boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                          }} />
                        </button>
                      </div>

                      <div style={{ marginTop: spacing.lg }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 600, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: '0.5px', marginBottom: spacing.sm }}>
                          Alert triggers
                        </div>
                        {[
                          { label: 'Critical regulatory changes', desc: 'New laws, bans, or mandatory certificates affecting your markets' },
                          { label: 'Filing deadlines', desc: 'RoDTEP claim windows closing within 90 days' },
                          { label: 'Sanctions updates', desc: 'New OFAC/UN designations relevant to your shipments' },
                        ].map(item => (
                          <div key={item.label} style={{ display: 'flex', alignItems: 'flex-start', gap: spacing.sm, padding: `${spacing.xs} 0`, borderBottom: `1px solid ${colors.border}` }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 2, flexShrink: 0 }}>
                              <polyline points="20 6 9 17 4 12"/>
                            </svg>
                            <div>
                              <div style={{ fontSize: '0.85rem', fontWeight: 500 }}>{item.label}</div>
                              <div style={{ fontSize: '0.75rem', color: colors.textMuted }}>{item.desc}</div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div style={{ marginTop: spacing.lg, display: 'flex', justifyContent: 'flex-end' }}>
                        <Button variant="primary" onClick={handleSaveNotifications} disabled={notifSaving}>
                          {notifSaving ? 'Saving…' : 'Save Notification Settings'}
                        </Button>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabPanel>

          {/* Tab 3: Accountant access (owner/admin). Mounted only while
              selected, so the request list is not fetched otherwise. */}
          {canManageAccountants && (
            <TabPanel>
              {activeTab === 2 && <AccountantAccess onChange={onAccountantAccessChange} />}
            </TabPanel>
          )}
        </TabPanels>
      </Tabs>
    </div>
  )
}
