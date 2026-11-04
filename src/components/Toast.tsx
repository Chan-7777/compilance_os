// ============================================================================
// Toast Component - Success/error notifications
// ============================================================================
// A white notice with a 1px status border, a status line icon and the one
// overlay shadow (D-03). No solid fill; a warning is amber, never teal (D-07).

import { useState, useEffect } from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { ds } from '@theme/ds'
import { DsIcon } from '@/components/ds/icons'

export interface ToastProps {
    message: string
    type?: 'success' | 'error' | 'info' | 'warning'
    duration?: number
    onClose?: () => void
}

interface Tone {
    icon: LucideIcon
    border: string
    mark: string
}

const TONES: Record<NonNullable<ToastProps['type']>, Tone> = {
    success: { icon: CircleCheck, border: ds.colors.status.done.border, mark: ds.colors.status.done.text },
    error: { icon: CircleAlert, border: ds.colors.status.breach.border, mark: ds.colors.status.breach.mark },
    warning: { icon: TriangleAlert, border: ds.colors.status.needs.border, mark: ds.colors.status.needs.mark },
    info: { icon: Info, border: ds.colors.status.info.border, mark: ds.colors.status.info.text },
}

export function Toast({ message, type = 'info', duration = 3000, onClose }: ToastProps) {
    const [visible, setVisible] = useState(true)

    useEffect(() => {
        const timer = setTimeout(() => {
            setVisible(false)
            onClose?.()
        }, duration)

        return () => clearTimeout(timer)
    }, [duration, onClose])

    if (!visible) return null

    const tone = TONES[type] ?? TONES.info

    const toastStyle: React.CSSProperties = {
        position: 'fixed',
        bottom: ds.spacing.lg,
        right: ds.spacing.lg,
        backgroundColor: ds.colors.surface,
        color: ds.colors.text,
        border: `1px solid ${tone.border}`,
        padding: `${ds.spacing.sm} ${ds.spacing.md}`,
        borderRadius: ds.radius.overlay,
        boxShadow: ds.shadow.overlay,
        fontFamily: ds.fontFamily.ui,
        display: 'flex',
        alignItems: 'center',
        gap: ds.spacing.sm,
        zIndex: 9999,
        animation: 'slideIn 0.3s ease-out',
        minWidth: '300px',
        maxWidth: '500px',
    }

    return (
        <>
            <style>
                {`
          @keyframes slideIn {
            from {
              transform: translateX(100%);
              opacity: 0;
            }
            to {
              transform: translateX(0);
              opacity: 1;
            }
          }
        `}
            </style>
            <div style={toastStyle} role="alert">
                <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0, color: tone.mark }}>
                    <DsIcon icon={tone.icon} size={16} />
                </span>
                <span style={{ flex: 1, fontSize: ds.fontSize.body }}>{message}</span>
                <button
                    className="tap-44"
                    onClick={() => {
                        setVisible(false)
                        onClose?.()
                    }}
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: ds.colors.textMuted,
                        cursor: 'pointer',
                        padding: ds.spacing.xs,
                    }}
                    aria-label="Close notice"
                >
                    <DsIcon icon={X} size={16} />
                </button>
            </div>
        </>
    )
}
