import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Button } from './ds/Button'
import { PageHeader } from './ds/PageHeader'
import { PageShell } from './ds/PageShell'

interface Props {
  children: ReactNode
  label?: string
  /**
   * The screen title, passed only when the page owns the title (the screen renders the ds
   * PageHeader and the top bar leaves its h1 out). The fallback then renders it as the h1,
   * so a crashed screen still has exactly one. On every other screen leave it out: the top
   * bar already holds the h1 and the fallback adds no heading.
   */
  title?: string
}

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary:${this.props.label ?? 'view'}]`, error, info.componentStack)
  }

  handleReset = () => this.setState({ error: null })

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    const { breach } = ds.colors.status
    const fallback = (
      <div style={{
        padding: ds.spacing.lg,
        // Inside PageShell the page padding already frames the box; bare, it keeps its own margin.
        margin: this.props.title ? 0 : ds.spacing.lg,
        backgroundColor: breach.banner,
        border: `1px solid ${breach.border}`,
        borderRadius: ds.radius.base,
        maxWidth: 600,
      }}>
        <div style={{
          fontWeight: ds.fontWeight.strong,
          fontSize: ds.fontSize.body,
          color: breach.text,
          marginBottom: ds.spacing.sm,
        }}>
          Something went wrong in {this.props.label ?? 'this view'}
        </div>
        <pre style={{
          margin: `0 0 ${ds.spacing.md}`,
          fontFamily: ds.fontFamily.code,
          fontSize: ds.fontSize.caption,
          color: breach.text,
          backgroundColor: ds.colors.surface,
          border: `1px solid ${breach.border}`,
          padding: ds.spacing.sm,
          borderRadius: ds.radius.base,
          overflowX: 'auto',
          whiteSpace: 'pre-wrap',
        }}>
          {error.message}
        </pre>
        <Button variant="primary" onClick={this.handleReset}>
          Try again
        </Button>
      </div>
    )

    if (!this.props.title) return fallback
    return (
      <PageShell>
        <PageHeader title={this.props.title} />
        {fallback}
      </PageShell>
    )
  }
}
