// `.ferrodesign` archive builder & reader matching `crates/store/src/designfile.rs` and
// `packages/api/src/demo/features/designs.ts`.

import { strToU8, unzipSync, zipSync } from 'fflate'
import {
  BUILTIN_PREFIX,
  canonicalizeDesign,
  designMediaIds,
  requiredDesignSchema,
  stripBrand,
  stripDefaultTextBox,
  validateDesign,
} from './design'
import type { Design, DesignKind } from './types'

export const FERRODESIGN_FORMAT = 'ferrodesign' as const
export const FERRODESIGN_VERSION = 1 as const
export const FERRODESIGN_EXT = '.ferrodesign' as const
export const MAX_FERRODESIGN_BYTES = 100 * 1024 * 1024
export const MAX_FERRODESIGN_DESIGNS = 10
export const MAX_FERRODESIGN_JSON_BYTES = 2 * 1024 * 1024
/** One picture, sound or video inside a design file (the Store's own limit, `store-add.py`). */
export const MAX_FERRODESIGN_MEDIA_BYTES = 50 * 1024 * 1024
export const MAX_FERRODESIGN_ENTRIES = 300

/** The file types a design file may carry (`crates/store/src/designfile.rs` MEDIA_EXTS). */
const MEDIA_EXT_FOR_MIME: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
}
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
  schema_version?: number
  abilities?: string[]
  files: Record<string, FerrodesignFileEntry>
}

/**
 * A file a design uses, bundled in the archive. A design points at it with `ref` = the file's
 * lowercase SHA-256 hex digest (the id the engine gives a media file it imports). The caller
 * computes the digest; `buildFerrodesignArchive` only checks its shape (this package also runs
 * in the browser, where `node:crypto` isn't there).
 */
export interface BundledMedia {
  sha256: string
  mime: string
  bytes: Uint8Array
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
  /** Pictures, sounds and videos the designs use (by digest). Every library id must be here. */
  media?: readonly BundledMedia[]
  /** Highest `Design.schema` across the pack's designs (optional manifest metadata). */
  schemaVersion?: number
  /** Capability slugs required to open/use the pack (optional manifest metadata). */
  abilities?: readonly string[]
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

  const bundled = new Map<string, BundledMedia>()
  for (const m of input.media ?? []) {
    if (!/^[0-9a-f]{64}$/.test(m.sha256)) {
      throw new Error(
        `media ${m.sha256.slice(0, 16)}…: the id must be a lowercase SHA-256 hex digest`,
      )
    }
    if (!MEDIA_EXT_FOR_MIME[m.mime]) {
      throw new Error(
        `media ${m.sha256.slice(0, 12)}…: "${m.mime}" isn't a type a design file carries`,
      )
    }
    if (m.bytes.length === 0 || m.bytes.length > MAX_FERRODESIGN_MEDIA_BYTES) {
      throw new Error(
        `media ${m.sha256.slice(0, 12)}…: ${m.bytes.length} bytes is outside 1..=${MAX_FERRODESIGN_MEDIA_BYTES}`,
      )
    }
    if (bundled.has(m.sha256)) throw new Error(`media ${m.sha256.slice(0, 12)}…: listed twice`)
    bundled.set(m.sha256, m)
  }
  const usedMedia = new Set<string>()
  const preserveIds = input.preserveIds ?? true
  const idMap = new Map<string, string>()
  input.designs.forEach((d, i) => {
    idMap.set(d.id, preserveIds ? d.id : `d${i + 1}`)
  })

  const prepared: Design[] = []
  const seenIds = new Set<string>()
  for (const [index, source] of input.designs.entries()) {
    const mediaRefs = designMediaIds(source)
    for (const ref of mediaRefs) usedMedia.add(ref)
    const missing = mediaRefs.filter((ref) => !bundled.has(ref))
    if (missing.length > 0) {
      throw new Error(
        `designs/${index + 1}.json (${source.id}): unbundled media reference(s) ${missing.join(', ')}`,
      )
    }
    // The Ferrocast mark belongs to built-in designs only: a copy leaves it behind.
    const clean = stripDefaultTextBox(stripBrand(source))
    const nextId = idMap.get(source.id) ?? source.id
    if (seenIds.has(nextId)) {
      throw new Error(`ferrodesign archive contains duplicate design id "${nextId}"`)
    }
    seenIds.add(nextId)

    clean.id = nextId
    clean.built_in = false
    clean.branded = false
    clean.pro = false
    clean.schema = requiredDesignSchema(clean)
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
    prepared.push(canonicalizeDesign(clean))
  }

  const unused = [...bundled.keys()].filter((id) => !usedMedia.has(id))
  if (unused.length > 0) {
    throw new Error(
      `bundled media no design uses: ${unused.map((id) => id.slice(0, 12)).join(', ')}`,
    )
  }

  const manifest: FerrodesignManifest = {
    format: FERRODESIGN_FORMAT,
    version: FERRODESIGN_VERSION,
    app_version: input.appVersion ?? '4.0.0',
    created_at: input.createdAt ?? 0,
    name: input.name,
    kind: input.kind,
    designs: prepared.length,
    ...(input.schemaVersion !== undefined ? { schema_version: input.schemaVersion } : {}),
    ...(input.abilities !== undefined ? { abilities: [...input.abilities] } : {}),
    files: {},
  }
  const mediaEntries: Record<string, Uint8Array> = {}
  for (const m of [...bundled.values()].sort((a, b) => (a.sha256 < b.sha256 ? -1 : 1))) {
    const name = `media/${m.sha256}.${MEDIA_EXT_FOR_MIME[m.mime]}`
    manifest.files[name] = { sha256: m.sha256, bytes: m.bytes.length, mime: m.mime }
    mediaEntries[name] = m.bytes
  }

  const entries: Record<string, Uint8Array> = {
    'manifest.json': encodeBoundedJson(manifest, 'manifest.json'),
  }
  prepared.forEach((design, i) => {
    const entryName = `designs/${i + 1}.json`
    entries[entryName] = encodeBoundedJson(design, entryName)
  })

  if (Object.keys(entries).length + Object.keys(mediaEntries).length > MAX_FERRODESIGN_ENTRIES) {
    throw new Error(`a design file holds at most ${MAX_FERRODESIGN_ENTRIES} files`)
  }
  // Pictures, sounds and videos are already compressed: stored as they are.
  const zipInput: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = { ...entries }
  for (const [name, data] of Object.entries(mediaEntries)) zipInput[name] = [data, { level: 0 }]
  const bytes = zipSync(zipInput, { mtime: input.mtime ?? defaultFerrodesignMtime() })
  if (bytes.length === 0 || bytes.length > MAX_FERRODESIGN_BYTES) {
    throw new Error(
      `ferrodesign archive size ${bytes.length} bytes is outside 1..=${MAX_FERRODESIGN_BYTES}`,
    )
  }

  return {
    manifest,
    designs: prepared,
    entries: { ...entries, ...mediaEntries },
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
