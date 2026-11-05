import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/react'
import './index.css'
import './components/ds/ds.css'
import App from './App.tsx'
import { CrashFallback } from './components/CrashFallback'
import { StateLoading } from './components/ds/Skeleton'
import { applyDsRoot } from '@theme/ds-root'

// Release B-1 design-system preview: only fetched when the URL has a demo key.
const Preview = lazy(() => import('./components/ds/Preview').then(m => ({ default: m.Preview })))
// ?demo=brc: the BRC / FIRC pilot screen from Meridian dummy data (D-14).
const BRCDemoPage = lazy(() => import('./components/ds/BRCDemoPage').then(m => ({ default: m.BRCDemoPage })))

const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN

if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: import.meta.env.MODE,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: false,
        blockAllMedia: false,
      }),
    ],
    // Capture 10% of transactions for performance monitoring
    tracesSampleRate: 0.1,
    // Capture 10% of sessions for replay (100% on errors)
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    // Don't send PII
    beforeSend(event: Sentry.ErrorEvent) {
      if (event.user) {
        delete event.user.email
        delete event.user.ip_address
      }
      return event
    },
  })
}

const demo = new URLSearchParams(window.location.search).get('demo')

applyDsRoot(document)

const reloadPage = () => window.location.reload()

// The ?demo chunks sit behind their own error boundary and a visible loading
// fallback, so a chunk a new deploy removed never leaves a blank page (WR-11).
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {demo !== null ? (
      <Sentry.ErrorBoundary fallback={<CrashFallback onReload={reloadPage} />}>
        <Suspense fallback={<StateLoading />}>{demo === 'brc' ? <BRCDemoPage /> : <Preview />}</Suspense>
      </Sentry.ErrorBoundary>
    ) : (
      <Sentry.ErrorBoundary fallback={<CrashFallback onReload={reloadPage} />}>
        <App />
      </Sentry.ErrorBoundary>
    )}
  </StrictMode>,
)
