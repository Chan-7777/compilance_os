// ============================================================================
// EmptyState Component - Reusable empty state UI
//
// Release B-2: left-aligned, 48px of vertical padding, no large icon or emoji, a
// Heading-size title, one muted sentence and the next-step button (UI-SPEC
// "Empty state"). The secondary action stays, as a ghost button: nothing is removed.
// ============================================================================

import type { CSSProperties, ReactNode } from 'react'
import { ds } from '@theme/ds'
import { Button } from './Button'

export interface EmptyStateProps {
    /**
     * @deprecated UI-SPEC Empty state: no large icon; callers drop it in their Phase 2.2 batch (Alerts, Checklist) or Phase 5 (Dashboard).
     * Accepted so existing callers compile; it is not rendered.
     */
    icon?: ReactNode
    title: string
    description: string
    actionLabel?: string
    onAction?: () => void
    secondaryLabel?: string
    onSecondaryAction?: () => void
}

export function EmptyState({ title, description, actionLabel, onAction, secondaryLabel, onSecondaryAction }: EmptyStateProps) {
    const containerStyle: CSSProperties = {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        paddingTop: ds.spacing['2xl'],
        paddingBottom: ds.spacing['2xl'],
    }

    const titleStyle: CSSProperties = {
        margin: `0 0 ${ds.spacing.sm}`,
        fontFamily: ds.fontFamily.ui,
        fontSize: ds.fontSize.heading,
        fontWeight: ds.fontWeight.strong,
        lineHeight: ds.lineHeight.tight,
        color: ds.colors.text,
    }

    const descriptionStyle: CSSProperties = {
        margin: `0 0 ${ds.spacing.md}`,
        fontFamily: ds.fontFamily.ui,
        fontSize: ds.fontSize.body,
        color: ds.colors.textMuted,
        maxWidth: '560px',
        lineHeight: ds.lineHeight.body,
    }

    return (
        <div style={containerStyle}>
            <h3 style={titleStyle}>{title}</h3>
            <p style={descriptionStyle}>{description}</p>
            <div style={{ display: 'flex', gap: ds.spacing.sm, flexWrap: 'wrap' }}>
                {actionLabel && onAction && (
                    <Button onClick={onAction} variant="primary">
                        {actionLabel}
                    </Button>
                )}
                {secondaryLabel && onSecondaryAction && (
                    <Button onClick={onSecondaryAction} variant="ghost">
                        {secondaryLabel}
                    </Button>
                )}
            </div>
        </div>
    )
}
