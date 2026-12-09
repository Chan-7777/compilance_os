import { describe, it, expect } from 'vitest'
import { NAV_SECTIONS, NAV_PINNED, navViewsInOrder , navFor } from './nav-config'
import { NAV_ICONS } from './ds/icon-map'

describe('nav-config', () => {
  it('has five sections in order with the agreed uppercase headings', () => {
    expect(NAV_SECTIONS.map(s => s.heading)).toEqual(['HOME', 'PIPELINE', 'CHECKS', 'RECOVERIES', 'UPDATES'])
  })

  it('lists the agreed items per section, in order', () => {
    const ids = (heading: string) => NAV_SECTIONS.find(s => s.heading === heading)?.items.map(i => i.view)
    expect(ids('HOME')).toEqual(['dashboard', 'checklist', 'ca-dashboard'])
    expect(ids('PIPELINE')).toEqual(['shipments', 'invoices', 'masters'])
    expect(ids('CHECKS')).toEqual(['risk', 'fta', 'eu-compliance', 'label-validator', 'contract-review', 'doc-review'])
    expect(ids('RECOVERIES')).toEqual(['rodtep', 'igst-tracker', 'brc-firc', 'license-tracker'])
    expect(ids('UPDATES')).toEqual(['alerts'])
  })

  it('conditions only EU Compliance (eu-market) and CA Dashboard (ca-account)', () => {
    const conditional = NAV_SECTIONS.flatMap(s => s.items).filter(i => i.condition)
    expect(conditional.map(i => [i.view, i.condition])).toEqual([
      ['ca-dashboard', 'ca-account'],
      ['eu-compliance', 'eu-market'],
    ])
  })

  it('pins Settings then Upgrade', () => {
    expect(NAV_PINNED.map(i => i.view)).toEqual(['settings', 'upgrade'])
  })

  it('shows each of the 19 views exactly once across sections and pinned', () => {
    const views = Object.keys(NAV_ICONS).filter(k => k !== 'logout').sort()
    expect(views).toHaveLength(19)
    const listed = navViewsInOrder()
    expect([...listed].sort()).toEqual(views)
    expect(new Set(listed).size).toBe(19)
  })

  it('keeps the labels the sidebar shows today', () => {
    const labels = Object.fromEntries([...NAV_SECTIONS.flatMap(s => s.items), ...NAV_PINNED].map(i => [i.view, i.label]))
    expect(labels).toEqual({
      dashboard: 'Dashboard', checklist: 'My Checklist', alerts: 'Regulatory Updates', risk: 'Risk Score',
      fta: 'Trade Deals', rodtep: 'RoDTEP Recovery', shipments: 'Shipments', invoices: 'Invoices',
      masters: 'Masters', 'doc-review': 'Document Review', 'contract-review': 'Contract Review',
      'eu-compliance': 'EU Compliance', 'ca-dashboard': 'CA Dashboard', 'label-validator': 'Label Checker',
      'igst-tracker': 'IGST Refunds', 'brc-firc': 'BRC / FIRC', 'license-tracker': 'AA & EPCG',
      upgrade: 'Buy credits', settings: 'Settings',
    })
  })

  it('navViewsInOrder returns the section items followed by the pinned items', () => {
    const listed = navViewsInOrder()
    expect(listed.slice(0, 3)).toEqual(['dashboard', 'checklist', 'ca-dashboard'])
    expect(listed.slice(-2)).toEqual(['settings', 'upgrade'])
  })
})

describe('the CA menu (CA-03)', () => {
  it('lists only the CA screens, in order, and navFor picks by mode', () => {
    const ca = navFor('ca')
    expect(navViewsInOrder(ca.sections, ca.pinned)).toEqual([
      'ca-dashboard', 'fta', 'label-validator', 'contract-review', 'doc-review', 'rodtep', 'alerts', 'settings', 'upgrade',
    ])
    expect(ca.sections[0].items[0].label).toBe('Clients')
    expect(ca.sections.flatMap(s => s.items).every(i => !i.condition)).toBe(true)
    expect(navFor('exporter').sections).toBe(NAV_SECTIONS)
  })
})
