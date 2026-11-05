// Release B-2: one Banner implementation. The live path re-exports the ds Banner,
// so every screen's inline message gets the approved look without a screen edit.
export { Banner } from './ds/Banner'
export type { BannerMessage, BannerKind, SaveState } from './ds/Banner'
