// Shipped offline default alert only (~9.5 KB serialized): Sparky peeks.
// Full built-in catalogue comes from the signed cloud catalog and falls back to this single design.

import sparkyPeeks from './alerts/sparky-peeks'
import { CATALOG_FORMAT, CATALOG_VERSION, DEFAULT_ALERT_ID, type Catalog } from './constants'

export { CATALOG_FORMAT, CATALOG_VERSION, DEFAULT_ALERT_ID, type Catalog }

/** The shipped fallback alert design when cloud and disk cache are unavailable. */
export const DEFAULT_ALERT = sparkyPeeks

/** Single-design catalog JSON written to `dist/overlays/designs/default-alert.json`. */
export function defaultAlertCatalog(): Catalog {
  return {
    format: CATALOG_FORMAT,
    version: CATALOG_VERSION,
    designs: [structuredClone(DEFAULT_ALERT)],
  }
}
