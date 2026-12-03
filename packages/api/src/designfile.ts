// `.ferrodesign` archive builder & reader matching `crates/store/src/designfile.rs` and
// `packages/api/src/demo/features/designs.ts`.

import { strToU8, unzipSync, zipSync } from 'fflate'
import { BUILTIN_PREFIX, designMediaIds, stripBrand, validateDesign } from './design'
import type { Design, DesignKind } from './types'

export const FERRODESIGN_FORMAT = 'ferrodesign' as const
export const FERRODESIGN_VERSION = 1 as const
export const FERRODESIGN_EXT = '.ferrodesign' as const
export const MAX_FERRODESIGN_BYTES = 100 * 1024 * 1024
export const MAX_FERRODESIGN_DESIGNS = 10
export const MAX_FERRODESIGN_JSON_BYTES = 2 * 1024 * 1024
function defaultFerrodesignMtime(): Date {
  return new Date(1980, 0, 1, 0, 0, 0)
}

export const FERRODESIGN_FIXED_MTIME = defaultFerrodesignMtime()

export interface FerrodesignFileEntry {
  sha256: string
  bytes: number
  mime: string
}

export interface FerrodesignManifest {
  format: typeof FERRODESIGN_FORMAT
  version: typeof FERRODESIGN_VERSION
  app_version: string
  created_at: number
  name: string
  kind: DesignKind
  designs: number
  files: Record<string, FerrodesignFileEntry>
}

export interface BuildFerrodesignInput {
  name: string
  kind: DesignKind
  designs: readonly Design[]
  appVersion?: string
  createdAt?: number
  mtime?: Date | string | number
  /** Keep each design's own id inside `designs/<n>.json` (default true, matching Store packages). */
  preserveIds?: boolean
}

export interface BuiltFerrodesignArchive {
  manifest: FerrodesignManifest
  designs: Design[]
  entries: Record<string, Uint8Array>
  bytes: Uint8Array
}

function assertFiniteJson(value: unknown, path: string): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`${path}: non-finite number is not valid JSON`)
    }
    return
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertFiniteJson(value[i], `${path}[${i}]`)
    }
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        assertFiniteJson(v, `${path}.${k}`)
      }
    }
  }
}

function encodeBoundedJson(value: unknown, path: string): Uint8Array {
  assertFiniteJson(value, path)
  const raw = strToU8(JSON.stringify(value, null, 2))
  if (raw.length > MAX_FERRODESIGN_JSON_BYTES) {
    throw new Error(
      `${path}: serialized JSON is ${raw.length} bytes (max ${MAX_FERRODESIGN_JSON_BYTES})`,
    )
  }
  return raw
}

/**
 * Packages validated `Design` objects into a `.ferrodesign` zip archive accepted by
 * Ferrocast engine import, Store catalog validation (`store-add.py`), and `importEntries`.
 */
export function buildFerrodesignArchive(input: BuildFerrodesignInput): BuiltFerrodesignArchive {
  if (input.designs.length === 0 || input.designs.length > MAX_FERRODESIGN_DESIGNS) {
    throw new Error(
      `ferrodesign archive must contain 1 to ${MAX_FERRODESIGN_DESIGNS} designs (got ${input.designs.length})`,
    )
  }

  const preserveIds = input.preserveIds ?? true
  const idMap = new Map<string, string>()
  input.designs.forEach((d, i) => {
    idMap.set(d.id, preserveIds ? d.id : `d${i + 1}`)
  })

  const prepared: Design[] = []
  const seenIds = new Set<string>()
  for (const [index, source] of input.designs.entries()) {
    const mediaRefs = designMediaIds(source)
    if (mediaRefs.length > 0) {
      throw new Error(
        `designs/${index + 1}.json (${source.id}): unbundled media reference(s) ${mediaRefs.join(', ')}`,
      )
    }
    // The Ferrocast mark belongs to built-in designs only: a copy leaves it behind.
    const clean = stripBrand(source)
    const nextId = idMap.get(source.id) ?? source.id
    if (seenIds.has(nextId)) {
      throw new Error(`ferrodesign archive contains duplicate design id "${nextId}"`)
    }
    seenIds.add(nextId)

    clean.id = nextId
    clean.built_in = false
    clean.branded = false
    clean.pro = false
    if (clean.kind === 'theme') {
      const alertRef = clean.content.alert_design
      if (alertRef === null) {
        clean.content.alert_design = null
      } else if (idMap.has(alertRef)) {
        clean.content.alert_design = idMap.get(alertRef) ?? null
      } else if (!alertRef.startsWith(BUILTIN_PREFIX)) {
        clean.content.alert_design = null
      }
    }

    const problem = validateDesign(clean)
    if (problem !== null) {
      throw new Error(`designs/${index + 1}.json (${clean.id}): ${problem}`)
    }
    prepared.push(clean)
  }

  const manifest: FerrodesignManifest = {
    format: FERRODESIGN_FORMAT,
    version: FERRODESIGN_VERSION,
    app_version: input.appVersion ?? '4.0.0',
    created_at: input.createdAt ?? 0,
    name: input.name,
    kind: input.kind,
    designs: prepared.length,
    files: {},
  }

  const entries: Record<string, Uint8Array> = {
    'manifest.json': encodeBoundedJson(manifest, 'manifest.json'),
  }
  prepared.forEach((design, i) => {
    const entryName = `designs/${i + 1}.json`
    entries[entryName] = encodeBoundedJson(design, entryName)
  })

  const bytes = zipSync(entries, { mtime: input.mtime ?? defaultFerrodesignMtime() })
  if (bytes.length === 0 || bytes.length > MAX_FERRODESIGN_BYTES) {
    throw new Error(
      `ferrodesign archive size ${bytes.length} bytes is outside 1..=${MAX_FERRODESIGN_BYTES}`,
    )
  }

  return {
    manifest,
    designs: prepared,
    entries,
    bytes,
  }
}

/** Unpacks raw `.ferrodesign` zip bytes into entry byte buffers for `importEntries` validation. */
export function parseFerrodesignEntries(bytes: Uint8Array): Record<string, Uint8Array> {
  if (bytes.length === 0 || bytes.length > MAX_FERRODESIGN_BYTES) {
    throw new Error(
      `ferrodesign archive size ${bytes.length} bytes is outside 1..=${MAX_FERRODESIGN_BYTES}`,
    )
  }
  return unzipSync(bytes)
}
