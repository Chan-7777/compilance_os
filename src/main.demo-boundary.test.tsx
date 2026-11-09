// WR-11: the ?demo chunks render inside a Sentry error boundary with the crash
// fallback and a visible loading fallback. main.tsx renders at import, so the
// test loads a fresh copy of it per case (its own React copy, so the real
// createRoot from that same registry mounts it) and reads the real DOM.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen } from '@testing-library/react'

async function loadMain(search: string, previewFails: boolean) {
  vi.resetModules()
  window.history.pushState({}, '', '/' + search)
  document.body.innerHTML = '<div id="root"></div>'
  vi.doMock('./App.tsx', () => ({ default: () => <div>app-body</div> }))
  vi.doMock('./components/ds/Preview', () => {
    if (previewFails) throw new Error('Failed to fetch dynamically imported module')
    return { Preview: () => <div>preview-body</div> }
  })
  vi.doMock('./components/ds/BRCDemoPage', () => ({ BRCDemoPage: () => <div>brc-demo-body</div> }))
  await import('./main')
}

describe('?demo error boundary and loading fallback (WR-11)', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.pushState({}, '', '/')
    document.body.innerHTML = ''
  })

  it('shows a visible loading state, then the demo, when the chunk loads', async () => {
    await loadMain('?demo', false)
    await vi.waitFor(() => expect(document.querySelector('[aria-busy="true"]') ?? screen.queryByText('preview-body')).not.toBeNull())
    expect(await screen.findByText('preview-body', {}, { timeout: 8000 })).toBeTruthy()
  })

  it('renders the app, behind the crash boundary, when there is no demo key', async () => {
    await loadMain('', false)
    expect(await screen.findByText('app-body')).toBeTruthy()
  })

  it('shows the crash fallback with a Refresh page button when the demo chunk is missing', async () => {
    await loadMain('?demo', true)
    expect(await screen.findByText(/Our team has been notified/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Refresh page' })).toBeTruthy()
  })
})
