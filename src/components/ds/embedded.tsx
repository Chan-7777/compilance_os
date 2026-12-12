/* eslint-disable react-refresh/only-export-components -- the scope, its hook and the heading are one unit; the plan names this single file */
import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'

// Embedded scope (Phase 4, plan 04-09, D-05, SHIP-02). A screen drawn inside a
// tool panel of the shipment page sits under that page's one h1 and the panel's
// h3 title. Inside a scope PageHeader draws nothing, PageShell is a plain
// container, and every screen heading moves two levels down (h2 -> h4,
// h3 -> h5), so the order under the panel's h3 never skips. Outside a scope
// nothing changes. Zero-token: no colour, size or spacing here.

const EmbeddedContext = createContext(false)

/** Everything inside draws as an embedded screen: no page frame, headings two levels lower. */
export function EmbeddedScope({ children }: { children: ReactNode }) {
  return <EmbeddedContext.Provider value={true}>{children}</EmbeddedContext.Provider>
}

export function useEmbedded(): boolean {
  return useContext(EmbeddedContext)
}

const NoPageFrameContext = createContext(false)

/**
 * A screen whose page frame (its h1 and width) is drawn by a parent, so that frame stays up while the
 * parent shows a picker or an empty state. Inside it PageHeader draws nothing and PageShell is a plain
 * container; unlike EmbeddedScope the headings keep their levels.
 */
export function NoPageFrame({ children }: { children: ReactNode }) {
  return <NoPageFrameContext.Provider value={true}>{children}</NoPageFrameContext.Provider>
}

export function useNoPageFrame(): boolean {
  return useContext(NoPageFrameContext)
}

export type ScreenHeadingLevel = 2 | 3
export type ShiftedHeadingLevel = 2 | 3 | 4 | 5

/** The heading level a screen heading draws at: as asked outside a scope, two lower inside. */
export function useScreenHeadingLevel(level: ScreenHeadingLevel): ShiftedHeadingLevel {
  const embedded = useEmbedded()
  return embedded ? ((level + 2) as 4 | 5) : level
}

interface ScreenHeadingProps {
  level: ScreenHeadingLevel
  id?: string
  style?: CSSProperties
  children?: ReactNode
}

/** A screen's section heading: h2 or h3 on its own page, h4 or h5 inside a tool panel. */
export function ScreenHeading({ level, id, style, children }: ScreenHeadingProps) {
  const shifted = useScreenHeadingLevel(level)
  const Tag = `h${shifted}` as 'h2' | 'h3' | 'h4' | 'h5'
  return <Tag id={id} style={style}>{children}</Tag>
}
