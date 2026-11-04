// ============================================================================
// Spinner Component - Loading indicator
// ============================================================================

import { ds } from '@theme/ds'

export interface SpinnerProps {
    size?: 'sm' | 'md' | 'lg'
    color?: string
}

export function Spinner({ size = 'md', color = ds.colors.accent }: SpinnerProps) {
    const sizeMap = {
        sm: 16,
        md: 24,
        lg: 32,
    }

    const spinnerSize = sizeMap[size]
    // The default spinner draws its track in the divider grey. A caller colour
    // (for example white on a filled button) keeps a faint tint of itself.
    const track = color === ds.colors.accent ? ds.colors.divider : `${color}33`

    const spinnerStyle: React.CSSProperties = {
        width: spinnerSize,
        height: spinnerSize,
        border: `3px solid ${track}`,
        borderTop: `3px solid ${color}`,
        borderRadius: ds.radius.round,
        animation: 'spin 0.8s linear infinite',
    }

    return (
        <>
            <style>
                {`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}
            </style>
            <div style={spinnerStyle} role="status" aria-label="Loading" />
        </>
    )
}
