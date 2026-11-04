// ============================================================================
// Modal Component — accessible overlay with header + footer slots
// ============================================================================

import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { ds } from '@theme/ds'
import { zIndex } from '@theme/index'
import { DsIcon } from '@/components/ds/icons'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title?: string
  children: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'full'
  footer?: ReactNode
  closeOnOverlay?: boolean
}

const sizeMap = {
  sm: '400px',
  md: '560px',
  lg: '720px',
  full: '95vw',
}

export function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
  footer,
  closeOnOverlay = true,
}: ModalProps) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = prev
      document.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: zIndex.modal,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: `${ds.colors.scrim}73`,
        padding: ds.spacing.md,
        fontFamily: ds.fontFamily.ui,
        animation: 'modal-bg-in 150ms ease-out',
      }}
      onClick={closeOnOverlay ? onClose : undefined}
    >
      <div
        style={{
          backgroundColor: ds.colors.surface,
          color: ds.colors.text,
          borderRadius: ds.radius.overlay,
          boxShadow: ds.shadow.overlay,
          width: '100%',
          maxWidth: sizeMap[size],
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          animation: 'modal-in 200ms ease-out',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        {title && (
          <div
            style={{
              padding: `${ds.spacing.md} ${ds.spacing.lg}`,
              borderBottom: `1px solid ${ds.colors.divider}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexShrink: 0,
            }}
          >
            <h2
              style={{
                margin: 0,
                textAlign: 'left',
                fontSize: ds.fontSize.heading,
                fontWeight: ds.fontWeight.strong,
                lineHeight: ds.lineHeight.tight,
                color: ds.colors.text,
              }}
            >
              {title}
            </h2>
            <button
              onClick={onClose}
              aria-label="Close dialog"
              className="tap-44"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '32px',
                height: '32px',
                border: 'none',
                background: 'none',
                cursor: 'pointer',
                color: ds.colors.textMuted,
                borderRadius: ds.radius.base,
                transition: 'background-color 120ms ease',
              }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = ds.colors.surfaceMuted)}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <DsIcon icon={X} size={16} />
            </button>
          </div>
        )}

        {/* Body */}
        <div style={{ padding: ds.spacing.lg, overflowY: 'auto', flex: 1 }}>
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div
            style={{
              padding: `${ds.spacing.md} ${ds.spacing.lg}`,
              borderTop: `1px solid ${ds.colors.divider}`,
              display: 'flex',
              justifyContent: 'flex-end',
              gap: ds.spacing.sm,
              flexShrink: 0,
              backgroundColor: ds.colors.surface,
              borderRadius: `0 0 ${ds.radius.overlay} ${ds.radius.overlay}`,
            }}
          >
            {footer}
          </div>
        )}
      </div>

      <style>{`
        @keyframes modal-bg-in { from { opacity: 0 } to { opacity: 1 } }
        @keyframes modal-in { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
    </div>
  )
}
