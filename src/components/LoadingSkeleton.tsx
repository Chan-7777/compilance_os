// ============================================================================
// LoadingSkeleton Component - Skeleton screen for loading states
// ============================================================================
// Grey bars in the shape of the content, no visible words (DS-07). The container
// is aria-busy and carries visually hidden "Loading" text. The pulse and its
// reduced-motion rule live in ds.css (.ds-skeleton), so no animation is set here.

import { ds } from '@theme/ds'

export interface LoadingSkeletonProps {
    variant?: 'text' | 'card' | 'circle' | 'rectangular'
    width?: string | number
    height?: string | number
    count?: number
}

export function LoadingSkeleton({
    variant = 'text',
    width = '100%',
    height,
    count = 1
}: LoadingSkeletonProps) {
    const getHeight = () => {
        if (height) return height
        switch (variant) {
            case 'text':
                return 16
            case 'circle':
                return 48
            case 'card':
                return 120
            case 'rectangular':
                return 200
            default:
                return 16
        }
    }

    const skeletonStyle: React.CSSProperties = {
        width,
        height: getHeight(),
        backgroundColor: ds.colors.skeleton,
        borderRadius: variant === 'circle' ? ds.radius.round : ds.radius.base,
        marginBottom: variant === 'text' ? ds.spacing.xs : ds.spacing.sm,
    }

    const items = Array.from({ length: count }, (_, i) => (
        <div key={i} className="ds-skeleton" style={skeletonStyle} aria-hidden="true" />
    ))

    return (
        <div aria-busy="true">
            <span className="ds-visually-hidden">Loading</span>
            {items}
        </div>
    )
}
