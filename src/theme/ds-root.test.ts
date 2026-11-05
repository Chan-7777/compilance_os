import { describe, it, expect, beforeEach } from 'vitest'
import { applyDsRoot } from './ds-root'
import { dsCssVars } from './ds'

// Tracer for plan 02.1-14: the bootstrap that puts the ds custom properties on
// <html> and the ds-root class on #root, so index.css, portals and ds.css
// rules resolve var(--ds-*) on every live page (D-17).

function freshDocument(withRoot: boolean): Document {
  const doc = document.implementation.createHTMLDocument('t')
  if (withRoot) {
    const root = doc.createElement('div')
    root.id = 'root'
    doc.body.appendChild(root)
  }
  return doc
}

describe('applyDsRoot', () => {
  let doc: Document
  beforeEach(() => {
    doc = freshDocument(true)
  })

  it('sets every dsCssVars key on <html>', () => {
    applyDsRoot(doc)
    const style = doc.documentElement.style
    for (const [name, value] of Object.entries(dsCssVars)) {
      expect(style.getPropertyValue(name)).toBe(String(value))
    }
    expect(style.getPropertyValue('--ds-accent')).toBe('#0F766E')
    expect(style.getPropertyValue('--ds-font-ui').startsWith("'IBM Plex Sans'")).toBe(true)
  })

  it('adds the ds-root class to #root and calling twice leaves one token', () => {
    applyDsRoot(doc)
    applyDsRoot(doc)
    const root = doc.getElementById('root')!
    expect(root.classList.contains('ds-root')).toBe(true)
    expect(root.className.split(/\s+/).filter((c) => c === 'ds-root')).toHaveLength(1)
  })

  it('does not add ds-root to <html>, so the rem base stays 16px', () => {
    applyDsRoot(doc)
    expect(doc.documentElement.classList.contains('ds-root')).toBe(false)
    expect(doc.documentElement.style.getPropertyValue('font-size')).toBe('')
  })

  it('does not throw when #root is missing, and still sets the vars', () => {
    const bare = freshDocument(false)
    expect(() => applyDsRoot(bare)).not.toThrow()
    expect(bare.documentElement.style.getPropertyValue('--ds-accent')).toBe('#0F766E')
  })
})
