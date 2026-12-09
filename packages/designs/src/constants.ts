// Lightweight constants shared by production UI and overlay builds without pulling the
// built-in catalogue into client bundles.

import type { Design } from '@ferrocast/api'

/** The alert design a new install plays alerts with: Sparky peeks, in the Ferrocast colours. */
export const DEFAULT_ALERT_ID = 'builtin.sparky-peeks'

export const CATALOG_FORMAT = 'ferrocast-designs'
export const CATALOG_VERSION = 1

export interface Catalog {
  format: typeof CATALOG_FORMAT
  version: typeof CATALOG_VERSION
  designs: Design[]
}
