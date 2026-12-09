// ============================================================================
// Settings View - Configuration for product and market selection + notifications
// ============================================================================

import { useState, useEffect } from 'react'
import { Check } from 'lucide-react'
import { ds } from '@theme/ds'
import { Badge } from '@/components/ds/Badge'
import { Banner, type BannerMessage, type SaveState } from '@/components/ds/Banner'
import { Button } from '@/components/ds/Button'
import { CountryChip } from '@/components/ds/Chip'
import { TextField, SelectField } from '@/components/ds/Field'
import { DsIcon } from '@/components/ds/icons'
import { OptionCard } from '@/components/ds/OptionCard'
import { PageHeader } from '@/components/ds/PageHeader'
import { PageShell } from '@/components/ds/PageShell'
import { PAGE_TITLES } from '@/components/page-titles'
import { WriteFence } from '@/components/ds/plan'
import { TeamAccess, type TeamAccessProps } from './TeamAccess'
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/Tabs'
import { PRODUCT_CATEGORIES } from '@/data'
import { validateGstin } from '@/lib/gstin'
import { DGFT_STATES, DGFT_PORTS } from '@/lib/dgft-reference-maps'
import { resolveStatePick, resolvePortPick, applyStatePick } from '@/lib/reference-pickers'
import { fetchNotificationSettings, updateNotificationSettings, sendWhatsAppAlert } from '@/lib/api'
import type { NotificationSettings } from '@/lib/api'
import { AccountantAccess } from './AccountantAccess'
import { AccountRoleSetting } from '@/components/AccountRoleSetting'
import type { AccountRole } from '@/hooks/useAccountRole'
import type { CountryCode, CompanyProfile, CompanySize } from '@/types'

export interface SettingsProps {
  /** Present when the account has a team. Shows the Team tab. */
  team?: TeamAccessProps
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
  /** Owner/admin who has answered the role question: lets them change it. */
  accountRole?: { companyId: string; role: AccountRole; onSaved: (role: AccountRole) => void }
}

const COUNTRY_LIST: Array<{ code: CountryCode; name: string }> = [
  { code: 'EU', name: 'European Union' },
  { code: 'US', name: 'United States' },
  { code: 'UK', name: 'United Kingdom' },
  { code: 'UAE', name: 'United Arab Emirates' },
  { code: 'Japan', name: 'Japan' },
  { code: 'Australia', name: 'Australia' },
]

const COMPANY_SIZES: Array<{ id: CompanySize; label: string; description: string }> = [
  { id: 'micro', label: 'Micro', description: '< 10 employees' },
  { id: 'small', label: 'Small', description: '10-50 employees' },
  { id: 'medium', label: 'Medium', description: '50-250 employees' },
  { id: 'large', label: 'Large', description: '250+ employees' },
]

export function Settings({
  team,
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
  accountRole,
}: SettingsProps) {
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

  const sectionStyle: React.CSSProperties = { marginBottom: ds.spacing.xl }
  const sectionTitleStyle: React.CSSProperties = {
    fontSize: ds.fontSize.heading,
    fontWeight: ds.fontWeight.strong,
    margin: `0 0 ${ds.spacing.md}`,
    color: ds.colors.text,
  }
  const gridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: ds.spacing.md,
  }
  const captionStyle: React.CSSProperties = { fontSize: ds.fontSize.caption, color: ds.colors.textMuted }
  const fieldGap: React.CSSProperties = { marginBottom: ds.spacing.md }
  const twoCols: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
    gap: ds.spacing.md,
    marginBottom: ds.spacing.md,
  }
  const panelStyle: React.CSSProperties = {
    border: `1px solid ${ds.colors.divider}`,
    borderRadius: ds.radius.base,
    background: ds.colors.surface,
    padding: ds.spacing.md,
  }
  const subheadStyle: React.CSSProperties = {
    ...captionStyle,
    fontWeight: ds.fontWeight.strong,
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  }

  // Until the saved product and markets have loaded, what is selected is the in-code default,
  // not the user's choice, and a click would save it over the saved row. The options stay on
  // screen (HR-12) but do nothing, and the line under the heading says why.
  const selectionLocked = settingsLoadFailed || !settingsLoaded

  const countryCardStyle = (isSelected: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: ds.spacing.sm,
    textAlign: 'left',
    padding: isSelected ? '11px' : '12px',
    borderRadius: ds.radius.base,
    background: ds.colors.surface,
    color: ds.colors.text,
    fontFamily: ds.fontFamily.ui,
    border: isSelected ? `2px solid ${ds.colors.selected}` : `1px solid ${ds.colors.divider}`,
    cursor: selectionLocked ? 'not-allowed' : 'pointer',
    opacity: selectionLocked ? 0.55 : 1,
  })

  const savingLine = (
    <div aria-live="polite" style={{ ...captionStyle, marginBottom: ds.spacing.md }}>Saving…</div>
  )

  const gstinRaw = companyProfile.gstin ?? ''
  const gstinCheck = gstinRaw.trim().length === 0 ? null : validateGstin(gstinRaw, companyProfile.state)
  const statePick = resolveStatePick(companyProfile.state)
  const portPick = resolvePortPick(companyProfile.portOfLoading)

  const triggers = [
    { label: 'Critical regulatory changes', desc: 'New laws, bans, or mandatory certificates affecting your markets' },
    { label: 'Filing deadlines', desc: 'RoDTEP claim windows closing within 90 days' },
    { label: 'Sanctions updates', desc: 'New OFAC/UN designations relevant to your shipments' },
  ]

  return (
    <PageShell>
      <PageHeader title={PAGE_TITLES.settings} subtitle="Configure your export compliance profile" />

      <Tabs index={activeTab} onChange={setActiveTab}>
        <TabList>
          <Tab>Profile &amp; Markets</Tab>
          <Tab>Notifications</Tab>
          {canManageAccountants && <Tab>Accountant access</Tab>}
          {team && <Tab>Team</Tab>}
        </TabList>
        <TabPanels>
          {/* Tab 1: Profile & Markets */}
          <TabPanel>
            <WriteFence>
            {accountRole && (
              <div style={sectionStyle}>
                <h2 style={sectionTitleStyle}>What best describes you?</h2>
                <AccountRoleSetting {...accountRole} />
              </div>
            )}
            <div style={sectionStyle}>
              <h2 style={sectionTitleStyle}>Company Profile</h2>
              {profileSaveState === 'saving' && savingLine}
              {profileSaveState === 'saved' && <Banner kind="ok" text="Saved" />}
              {profileSaveState === 'failed' && (
                <Banner kind="error" text="Couldn't save your company details." onRetry={onRetryProfileSave} />
              )}
              <div style={panelStyle}>
                <div style={fieldGap}>
                  <TextField
                    id="company-name"
                    label="Company Name"
                    value={companyProfile.name}
                    onChange={e => onUpdateProfile({ ...companyProfile, name: e.target.value })}
                    placeholder="Enter company name"
                  />
                </div>
                <div style={fieldGap}>
                  <TextField
                    id="iec-code"
                    label="IEC Code (Import Export Code)"
                    value={companyProfile.iec ?? ''}
                    onChange={e => onUpdateProfile({ ...companyProfile, iec: e.target.value })}
                    placeholder="e.g. 0388277364"
                    maxLength={10}
                  />
                </div>
                {/* A transposed digit here reaches the RoDTEP claim register, the LC template
                    and the CoO worksheet. Catch it at entry, not at filing. */}
                <div style={fieldGap}>
                  <TextField
                    id="gstin"
                    label="GSTIN"
                    value={gstinRaw}
                    onChange={e => onUpdateProfile({ ...companyProfile, gstin: e.target.value.toUpperCase() })}
                    placeholder="e.g. 27AABCU9603R1Z5"
                    maxLength={15}
                    error={gstinCheck && !gstinCheck.valid ? gstinCheck.error : undefined}
                  />
                  {gstinCheck && gstinCheck.valid && (
                    <div style={{ ...captionStyle, marginTop: ds.spacing.xs, color: ds.colors.status.done.text }}>
                      Valid · {gstinCheck.stateFromCode}
                    </div>
                  )}
                </div>

                {/* ICEGATE / Customs Filing Fields */}
                <div style={{
                  marginTop: ds.spacing.md,
                  marginBottom: ds.spacing.sm,
                  paddingTop: ds.spacing.md,
                  borderTop: `1px solid ${ds.colors.divider}`,
                  ...subheadStyle,
                }}>
                  Customs Filing Details (ICEGATE)
                </div>
                <div style={{ ...captionStyle, marginBottom: ds.spacing.md }}>
                  Used in Shipping Bill generation. All fields optional — defaults applied if blank.
                </div>

                <div style={fieldGap}>
                  <TextField
                    id="company-address"
                    label="Registered Address"
                    value={companyProfile.address ?? ''}
                    onChange={e => onUpdateProfile({ ...companyProfile, address: e.target.value })}
                    placeholder="e.g. 101 Export House, MIDC"
                  />
                </div>

                <div style={twoCols}>
                  <TextField
                    id="company-city"
                    label="City"
                    value={companyProfile.city ?? ''}
                    onChange={e => onUpdateProfile({ ...companyProfile, city: e.target.value })}
                    placeholder="e.g. Mumbai"
                  />
                  {/* A saved value the DGFT list lacks stays selected, as its own option,
                      until the user picks another. */}
                  <div>
                    <SelectField
                      id="company-state"
                      label="State"
                      value={statePick.kind === 'empty' ? '' : statePick.value}
                      onChange={e => onUpdateProfile(applyStatePick(companyProfile, e.target.value))}
                    >
                      <option value="" disabled>Select state</option>
                      {statePick.kind === 'unlisted' && (
                        <option value={statePick.value}>{statePick.value} (not in DGFT list)</option>
                      )}
                      {DGFT_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                    </SelectField>
                    {statePick.kind === 'unlisted' && (
                      <div style={{ ...captionStyle, marginTop: ds.spacing.xs, color: ds.colors.status.needs.text }}>
                        Saved as "{statePick.value}", which is not in the DGFT state list. Kept until you pick one.
                      </div>
                    )}
                  </div>
                </div>

                <div style={twoCols}>
                  <TextField
                    id="company-pin"
                    label="PIN Code"
                    value={companyProfile.pin ?? ''}
                    onChange={e => onUpdateProfile({ ...companyProfile, pin: e.target.value })}
                    placeholder="e.g. 400001"
                    maxLength={6}
                  />
                  <TextField
                    id="company-state-code"
                    label="State Code (2-letter)"
                    value={companyProfile.stateCode ?? ''}
                    onChange={e => onUpdateProfile({ ...companyProfile, stateCode: e.target.value.toUpperCase() })}
                    placeholder="e.g. MH"
                    maxLength={2}
                  />
                </div>

                <div style={fieldGap}>
                  <TextField
                    id="port-of-loading"
                    label="Port of Loading (ICEGATE Code)"
                    value={companyProfile.portOfLoading ?? ''}
                    onChange={e => onUpdateProfile({ ...companyProfile, portOfLoading: e.target.value.toUpperCase() })}
                    placeholder="Type a code or place, e.g. INNSA1 or Mundra"
                    list="dgft-ports"
                    autoComplete="off"
                  />
                  <datalist id="dgft-ports">
                    {DGFT_PORTS.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
                  </datalist>
                  {portPick.kind === 'listed' && (
                    <div style={{ ...captionStyle, marginTop: ds.spacing.xs }}>
                      {portPick.value} · {portPick.label}
                    </div>
                  )}
                  {portPick.kind !== 'empty' && portPick.kind !== 'listed' && (
                    <div style={{ ...captionStyle, marginTop: ds.spacing.xs, color: ds.colors.status.needs.text }}>
                      "{portPick.value}" is not in the DGFT port list. That list is an extract and may be
                      incomplete, so it is kept as typed; check it against your shipping bill.
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ ...subheadStyle, marginBottom: ds.spacing.sm }}>Company Size</div>
                  <div style={gridStyle}>
                    {COMPANY_SIZES.map(size => (
                      <OptionCard
                        key={size.id}
                        testId={`size-${size.id}`}
                        selected={companyProfile.size === size.id}
                        onSelect={() => onUpdateProfile({ ...companyProfile, size: size.id })}
                        title={size.label}
                        description={size.description}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Product Category Section */}
            <div style={sectionStyle}>
              <h2 style={sectionTitleStyle}>Product Category</h2>
              {settingsLoadFailed && (
                <Banner kind="error" text="Couldn't load your product and markets." onRetry={onRetrySettingsLoad} />
              )}
              {selectionLocked && (
                <div style={{ ...captionStyle, marginBottom: ds.spacing.md }}>
                  You can change your product and markets once your saved choice has loaded.
                </div>
              )}
              {settingsSaveState === 'saving' && savingLine}
              {settingsSaveState === 'saved' && <Banner kind="ok" text="Saved" />}
              {settingsSaveState === 'failed' && (
                <Banner kind="error" text="Couldn't save your product and markets." onRetry={onRetrySettingsSave} />
              )}
              <div style={gridStyle}>
                {PRODUCT_CATEGORIES.map(product => (
                  <OptionCard
                    key={product.id}
                    testId={`product-${product.id}`}
                    selected={selectedProduct === product.id}
                    disabled={selectionLocked}
                    onSelect={() => onSelectProduct(product.id)}
                    title={product.label}
                    description={`HS: ${product.hsPrefix.join(', ')}`}
                  />
                ))}
              </div>
            </div>

            {/* Target Markets Section */}
            <div style={sectionStyle}>
              <h2 style={sectionTitleStyle}>
                Target Markets
                <span style={{ marginLeft: ds.spacing.sm, display: 'inline-block', verticalAlign: 'middle' }}>
                  <Badge>{selectedCountries.length} selected</Badge>
                </span>
              </h2>
              <div style={gridStyle}>
                {COUNTRY_LIST.map(country => {
                  const isSelected = selectedCountries.includes(country.code)
                  return (
                    <button
                      key={country.code}
                      type="button"
                      className="ds-tap"
                      role="checkbox"
                      aria-checked={isSelected}
                      aria-disabled={selectionLocked ? true : undefined}
                      onClick={() => { if (!selectionLocked) onToggleCountry(country.code) }}
                      style={countryCardStyle(isSelected)}
                      data-testid={`country-${country.code}`}
                    >
                      <CountryChip code={country.code} name={country.name} />
                      <span style={{ flex: 1 }}>
                        <span style={{ display: 'block', fontWeight: ds.fontWeight.strong }}>{country.name}</span>
                        <span style={{ display: 'block', ...captionStyle }}>{country.code}</span>
                      </span>
                      {isSelected && <Badge variant="success">Selected</Badge>}
                    </button>
                  )
                })}
              </div>
            </div>

            </WriteFence>
            {onNavigateToDashboard && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: ds.spacing.lg }}>
                <Button variant="primary" onClick={onNavigateToDashboard}>
                  Go to Dashboard →
                </Button>
              </div>
            )}
          </TabPanel>

          {/* Tab 2: Notifications */}
          <TabPanel>
            <WriteFence>
            <div style={sectionStyle}>
              <h2 style={sectionTitleStyle}>WhatsApp Alerts</h2>
              {notifMessage && <Banner {...notifMessage} />}
              <Banner
                kind="info"
                text="Get instant WhatsApp messages when critical regulatory changes affect your export markets. Powered by Meta WhatsApp Cloud API."
              />
              <div style={panelStyle}>
                {notifLoading ? (
                  <div style={{ textAlign: 'center', padding: ds.spacing.md, color: ds.colors.textMuted }}>Loading…</div>
                ) : (
                  <>
                    <div style={{ marginBottom: ds.spacing.lg }}>
                      <div style={{ display: 'flex', gap: ds.spacing.sm, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <TextField
                            id="wa-number"
                            label="WhatsApp Number"
                            type="tel"
                            value={notifSettings.whatsapp_number ?? ''}
                            onChange={e => setNotifSettings(s => ({ ...s, whatsapp_number: e.target.value || null }))}
                            placeholder="+91 98765 43210"
                            hint="Use E.164 format, e.g. +919876543210"
                          />
                        </div>
                        <Button
                          variant="ghost"
                          onClick={handleTestWhatsApp}
                          disabled={testSending || !notifSettings.whatsapp_number}
                        >
                          {testSending ? 'Sending…' : 'Send Test'}
                        </Button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: ds.spacing.md, padding: `${ds.spacing.md} 0`, borderTop: `1px solid ${ds.colors.divider}` }}>
                      <div>
                        <div style={{ fontWeight: ds.fontWeight.strong }}>Enable WhatsApp Alerts</div>
                        <div style={captionStyle}>Receive critical regulatory updates instantly on WhatsApp</div>
                      </div>
                      <button
                        type="button"
                        className="ds-tap"
                        role="switch"
                        aria-checked={notifSettings.whatsapp_alerts}
                        aria-label="Enable WhatsApp Alerts"
                        onClick={() => setNotifSettings(s => ({ ...s, whatsapp_alerts: !s.whatsapp_alerts }))}
                        style={{
                          width: 44, height: 24, borderRadius: ds.radius.overlay, border: 'none', cursor: 'pointer', padding: 0,
                          backgroundColor: notifSettings.whatsapp_alerts ? ds.colors.selected : ds.colors.dividerStrong,
                          position: 'relative', flexShrink: 0,
                        }}
                      >
                        <span style={{
                          position: 'absolute', top: 3, left: notifSettings.whatsapp_alerts ? 23 : 3,
                          width: 18, height: 18, borderRadius: ds.radius.base, backgroundColor: ds.colors.surface,
                        }} />
                      </button>
                    </div>

                    <div style={{ marginTop: ds.spacing.lg }}>
                      <div style={{ ...subheadStyle, marginBottom: ds.spacing.sm }}>Alert triggers</div>
                      {triggers.map(item => (
                        <div key={item.label} style={{ display: 'flex', alignItems: 'flex-start', gap: ds.spacing.sm, padding: `${ds.spacing.xs} 0`, borderBottom: `1px solid ${ds.colors.divider}` }}>
                          <span style={{ marginTop: 2, flexShrink: 0, display: 'inline-flex', color: ds.colors.status.done.text }}>
                            <DsIcon icon={Check} size={16} />
                          </span>
                          <div>
                            <div style={{ fontWeight: ds.fontWeight.strong }}>{item.label}</div>
                            <div style={captionStyle}>{item.desc}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: ds.spacing.lg, display: 'flex', justifyContent: 'flex-end' }}>
                      <Button variant="primary" write onClick={handleSaveNotifications} disabled={notifSaving}>
                        {notifSaving ? 'Saving…' : 'Save Notification Settings'}
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
            </WriteFence>
          </TabPanel>

          {/* Tab 3: Accountant access (owner/admin). Mounted only while
              selected, so the request list is not fetched otherwise. */}
          {canManageAccountants && (
            <TabPanel>
              {activeTab === 2 && <AccountantAccess onChange={onAccountantAccessChange} />}
            </TabPanel>
          )}

          {team && (
            <TabPanel>
              {activeTab === (canManageAccountants ? 3 : 2) && <TeamAccess {...team} />}
            </TabPanel>
          )}
        </TabPanels>
      </Tabs>
    </PageShell>
  )
}
