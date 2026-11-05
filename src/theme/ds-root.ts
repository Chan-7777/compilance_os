import { dsCssVars } from './ds'

/**
 * Loads the design system into the live page at startup (D-17).
 *
 * The custom properties live on <html> so everything that resolves var(--ds-*)
 * gets them, including portals that render outside #root (the landing sign-in
 * modal). The ds-root class lives on #root, not <html>, so the 16px rem base on
 * <html> is unchanged. Safe to call more than once; a missing #root is ignored.
 */
export function applyDsRoot(doc: Document): void {
  const style = doc.documentElement.style
  for (const [name, value] of Object.entries(dsCssVars)) {
    style.setProperty(name, String(value))
  }
  doc.getElementById('root')?.classList.add('ds-root')
}
