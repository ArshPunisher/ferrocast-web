import { createHash } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  FERRODESIGN_EXT,
  FERRODESIGN_FORMAT,
  buildFerrodesignArchive,
  isColor,
  isGraphicId,
  readableStoreVersion,
  requiredDesignSchema,
  safeCreatorLinkUrl,
  validateDesign,
  type BuiltFerrodesignArchive,
  type Design,
  type DesignKind,
  type DesignSchema,
  type EventKey,
  type LayerConfig,
  type MotionTag,
  type Scene,
  type StoreCategory,
  type StoreCreator,
  type StorePackageFormat,
  type StyleTag,
} from '@ferrocast/api'
import { BUILTINS, DEFAULT_ALERT_ID } from './index'

export const CORE_TAG = 'core' as const
export const BUILTIN_PACK_VERSION = '1.0.0' as const
export const BUILTIN_PACK_LICENSE = 'GPL-3.0-only' as const
export const MAX_CATALOG_BYTES = 2 * 1024 * 1024
export const MAX_STORE_VERSION_LEN = 32
export const MAX_STORE_TAGS = 8
export const MAX_STORE_TITLE_LEN = 60
export const MAX_STORE_SUMMARY_LEN = 200
export const MAX_STORE_HEADLINE_LEN = 80
export const MAX_STORE_SUBLINE_LEN = 120

const STORE_ID_RE = /^[a-z0-9][a-z0-9._-]{2,79}$/
const STORE_TAG_RE = /^[a-z0-9-]{1,24}$/
const PACKAGE_REL_PATH_RE = /^[A-Za-z0-9._/-]+$/
const DEFAULT_PALETTE: readonly [string, string, string] = ['#101216', '#ffa424', '#33d4ff']

/**
 * First Ferrocast release that reads each `Design.schema` (`../ferrocast/crates/core/src/design.rs`
 * `MAX_SCHEMA` history and `CHANGELOG.md`):
 * - `1`: `1.0.0` (`SCHEMA = 1`, compatible with 1.x–3.x engines)
 * - `2`: `4.0.0` (`MAX_SCHEMA = 2`, 4.0-only alert/layer features)
 * - `3`: `4.1.0` (`MAX_SCHEMA = 3`, 4.1 text entrances & `text_loop`)
 * - `4`: `4.1.2` (`MAX_SCHEMA = 4`, streamer alerts keeping built-in characters)
 * - `5`: `4.2.0` (`MAX_SCHEMA = 5`, alert `text_width` & `text_lines`)
 * - `6`: `4.3.0` (`MAX_SCHEMA = 6`, alert `shadow_style`)
 */
const SCHEMA_MIN_APP_VERSION: Readonly<Record<DesignSchema, string>> = {
  1: '1.0.0',
  2: '4.0.0',
  3: '4.1.0',
  4: '4.1.2',
  5: '4.2.0',
  6: '4.3.0',
}

export const OFFICIAL_CREATOR: StoreCreator = {
  id: 'ferrocast',
  name: 'Ferrocast',
  handle: '@ferrocast',
  bio: 'Official Ferrocast overlay themes, alerts and widgets.',
  verified: true,
  links: {
    website: 'https://ferrocast.clearcraftlabs.com/',
    github: 'https://github.com/ArshPunisher',
  },
}

const DESIGN_KIND_TO_STORE_CATEGORY: Readonly<
  Record<DesignKind, Exclude<StoreCategory, 'plugin'>>
> = {
  alert: 'alert',
  theme: 'theme',
  widget: 'widget',
  scene: 'overlay',
}

export interface BuiltinCatalogItem {
  readonly id: string
  readonly kind: Exclude<StoreCategory, 'plugin'>
  readonly title: string
  readonly summary: string
  readonly version: string
  readonly creator_id: string
  readonly tags: readonly string[]
  readonly license: string
  readonly sandboxed: false
  readonly core: true
  readonly schema_version: number
  readonly abilities: readonly string[]
  readonly alert_events?: readonly EventKey[]
  readonly featured: false
  readonly min_app_version: string
  readonly created_at: number
  readonly updated_at: number
  readonly package: {
    readonly format: Extract<StorePackageFormat, 'ferrodesign'>
    readonly url: string
    readonly sha256: string
    readonly size: number
  }
  readonly assets: readonly []
  readonly stats: {
    readonly installs: 0
    readonly rating_avg: 0
    readonly rating_count: 0
  }
  readonly preview: {
    readonly palette: readonly [string, string, string]
    readonly style: StyleTag
    readonly motion: MotionTag
    readonly headline: string
    readonly subline: string
    readonly layers_hint?: number
    readonly design: Design
  }
}

export interface BuiltinsStoreCatalog {
  readonly version: 1
  readonly generated_at: number
  readonly creators: readonly StoreCreator[]
  readonly items: readonly BuiltinCatalogItem[]
}

export interface BuiltinPackExport {
  readonly id: string
  readonly packageFileName: string
  readonly packageRelPath: string
  readonly archiveBytes: Uint8Array
  readonly archive: BuiltFerrodesignArchive
  readonly sourceDesign: Design
  readonly exportedDesign: Design
  readonly item: BuiltinCatalogItem
}

export interface BuiltinsExportResult {
  readonly catalog: BuiltinsStoreCatalog
  readonly catalogJson: string
  readonly catalogBytes: number
  readonly prettyCatalogBytes: number
  readonly packs: readonly BuiltinPackExport[]
}

export interface WrittenBuiltinsExport extends BuiltinsExportResult {
  readonly outputDir: string
  readonly catalogPath: string
}

export interface BuiltinsExportOptions {
  readonly version?: string
  readonly license?: string
  readonly creator?: StoreCreator
  readonly creatorId?: string
  readonly generatedAt?: number
}

function validateStoreId(id: string): void {
  if (!STORE_ID_RE.test(id) || id.includes('..')) {
    throw new Error(`builtin store id "${id}": must match ${STORE_ID_RE.source} without ".."`)
  }
}

function hasDisallowedControlChars(value: string, allowNewline: boolean): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0
    const isControl = code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f)
    if (isControl && !(allowNewline && ch === '\n')) {
      return true
    }
  }
  return false
}

function validatePlainText(
  field: string,
  value: string,
  maxChars: number,
  options: { allowEmpty?: boolean } = {},
): string {
  if (typeof value !== 'string') {
    throw new Error(`${field}: must be text`)
  }
  if (!options.allowEmpty && value.trim().length === 0) {
    throw new Error(`${field}: cannot be empty`)
  }
  if (Array.from(value).length > maxChars) {
    throw new Error(`${field}: exceeds ${maxChars} characters`)
  }
  if (value.includes('<') || value.includes('>') || hasDisallowedControlChars(value, true)) {
    throw new Error(`${field}: contains disallowed control or angle-bracket characters`)
  }
  return value
}

function validateCatalogVersion(field: string, version: string): string {
  if (
    typeof version !== 'string' ||
    version.length === 0 ||
    version.length > MAX_STORE_VERSION_LEN ||
    version.includes('+') ||
    !readableStoreVersion(version)
  ) {
    throw new Error(
      `${field} "${version}": must be <= ${MAX_STORE_VERSION_LEN} chars without "+" and a readable store version`,
    )
  }
  return version
}

/** Validates a catalog-relative file path to match `store_catalog.rs` and `store-add.py`. */
export function validatePackageRelPath(relPath: string): string {
  if (
    typeof relPath !== 'string' ||
    relPath.length === 0 ||
    relPath.startsWith('/') ||
    !PACKAGE_REL_PATH_RE.test(relPath) ||
    relPath.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')
  ) {
    throw new Error(
      `package path "${relPath}": must match ${PACKAGE_REL_PATH_RE.source} without leading "/" or empty/"."/".." segments`,
    )
  }
  return relPath
}

function truncatePlainText(value: string, maxChars: number): string {
  const chars = Array.from(value.trim())
  if (chars.length <= maxChars) return chars.join('')
  return `${chars
    .slice(0, maxChars - 1)
    .join('')
    .trimEnd()}…`
}

/** True when an alert design uses any character drawing (`media.kind: "graphic"`). */
export function usesCharacterGraphic(design: Design): boolean {
  if (design.kind !== 'alert') return false
  const groups = [
    ...Object.values(design.content.events),
    ...Object.values(design.content.platform_events ?? {}).flatMap((m) =>
      m ? Object.values(m) : [],
    ),
  ]
  return groups.some((group) =>
    group?.variations.some(
      (v) => v.look.media.kind === 'graphic' && isGraphicId(v.look.media.graphic),
    ),
  )
}

/** Lowest Ferrocast version that supports this exported built-in's required schema. */
export function minAppVersionForBuiltin(design: Design): string {
  const exportedLike = design.built_in ? { ...design, built_in: false } : design
  const schema = requiredDesignSchema(exportedLike)
  return SCHEMA_MIN_APP_VERSION[schema]
}

const ABILITY_SLUG_RE = /^[a-z0-9_.-]{1,40}$/

/** Capability slugs required to load this exported built-in in Ferrocast. */
export function abilitiesForBuiltin(
  design: Design,
  schemaVersion: DesignSchema,
): readonly string[] {
  const abilities = [`design.v${schemaVersion}`]
  if (usesCharacterGraphic(design)) {
    abilities.push('character.builtin.v1')
  }
  for (const slug of abilities) {
    if (!ABILITY_SLUG_RE.test(slug)) {
      throw new Error(`builtin "${design.id}": invalid ability slug "${slug}"`)
    }
  }
  return abilities
}

function sceneHasFx(scenes: readonly Scene[]): boolean {
  return scenes.some((s) =>
    s.layers.some((l) => l.kind === 'layer' && (l.config as LayerConfig).type === 'fx'),
  )
}

/** Store tags for a built-in item, always starting with `"core"`. */
export function buildBuiltinTags(design: Design): readonly string[] {
  const candidates: string[] = [CORE_TAG, design.tags.style, design.tags.motion]
  switch (design.kind) {
    case 'theme':
      candidates.push('theme')
      if (sceneHasFx(design.content.scenes)) candidates.push('fx')
      break
    case 'alert':
      candidates.push('alerts')
      if (usesCharacterGraphic(design)) candidates.push('character')
      if (design.id === DEFAULT_ALERT_ID) candidates.push('default')
      break
    case 'widget':
      candidates.push('widget', design.content.widget.replace(/_/g, '-'))
      break
    case 'scene':
      candidates.push('overlay')
      break
  }

  const deduped: string[] = []
  const seen = new Set<string>()
  for (const raw of candidates) {
    const tag = raw.trim().toLowerCase()
    if (!tag || seen.has(tag)) continue
    if (!STORE_TAG_RE.test(tag)) {
      throw new Error(`builtin "${design.id}": invalid store tag "${raw}"`)
    }
    seen.add(tag)
    deduped.push(tag)
  }

  if (deduped.length > MAX_STORE_TAGS) {
    throw new Error(
      `builtin "${design.id}": generated ${deduped.length} tags (max ${MAX_STORE_TAGS})`,
    )
  }
  return deduped
}

function isOpaqueHex(color: string): boolean {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
}

function addPaletteColor(
  out: string[],
  seen: Set<string>,
  raw: unknown,
  opaqueOnly: boolean,
): void {
  if (typeof raw !== 'string' || raw === 'transparent' || !isColor(raw)) return
  if (opaqueOnly && !isOpaqueHex(raw)) return
  const key = raw.toLowerCase()
  if (seen.has(key)) return
  seen.add(key)
  out.push(raw)
}

function collectLayerPaletteColors(
  out: string[],
  seen: Set<string>,
  cfg: LayerConfig,
  opaqueOnly: boolean,
): void {
  let candidates: readonly (string | null | undefined)[] = []
  switch (cfg.type) {
    case 'fx':
      candidates = [cfg.background, cfg.color, cfg.color2]
      break
    case 'shape':
      candidates = [cfg.fill, cfg.fill2, cfg.stroke]
      break
    case 'frame':
    case 'webcam':
      candidates = [cfg.color, cfg.accent]
      break
    case 'music':
      candidates = [cfg.background, cfg.color, cfg.color2]
      break
    case 'text':
      candidates = [cfg.color, cfg.color2]
      break
    default:
      break
  }
  for (const val of candidates) {
    addPaletteColor(out, seen, val, opaqueOnly)
  }
}

function collectSceneColors(scenes: readonly Scene[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const preferredOrder = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending']
  const ordered = [...scenes].sort((a, b) => {
    const ai = preferredOrder.indexOf(a.key)
    const bi = preferredOrder.indexOf(b.key)
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi)
  })

  for (const opaqueOnly of [true, false]) {
    for (const s of ordered) {
      addPaletteColor(out, seen, s.background, opaqueOnly)
      for (const layer of s.layers) {
        if (layer.kind === 'layer') {
          collectLayerPaletteColors(out, seen, layer.config, opaqueOnly)
        } else if (layer.config.style) {
          const { background, accent, text } = layer.config.style
          addPaletteColor(out, seen, background, opaqueOnly)
          addPaletteColor(out, seen, accent, opaqueOnly)
          addPaletteColor(out, seen, text, opaqueOnly)
        }
      }
      if (out.length >= 3) return out.slice(0, 3)
    }
  }
  return out
}

function collectAlertEventKeys(design: Extract<Design, { kind: 'alert' }>): readonly EventKey[] {
  const keys: EventKey[] = []
  const seen = new Set<EventKey>()
  const pushKeys = (map: Partial<Record<EventKey, unknown>> | undefined) => {
    if (!map) return
    for (const key of Object.keys(map) as EventKey[]) {
      if (!seen.has(key)) {
        seen.add(key)
        keys.push(key)
      }
    }
  }
  pushKeys(design.content.events)
  for (const platMap of Object.values(design.content.platform_events ?? {})) {
    pushKeys(platMap)
  }
  return keys
}

/** Derives a valid 3-colour store preview palette from any built-in design. */
export function extractDesignPalette(design: Design): readonly [string, string, string] {
  const out: string[] = []
  const seen = new Set<string>()

  if (design.kind === 'alert') {
    const platMaps = Object.values(design.content.platform_events ?? {}).filter(
      (m): m is NonNullable<typeof m> => Boolean(m),
    )
    const groups = [
      design.content.events.follow,
      ...Object.values(design.content.events),
      ...platMaps.map((m) => m.follow),
      ...platMaps.flatMap((m) => Object.values(m)),
    ]
    for (const group of groups) {
      const look = group?.variations[0]?.look
      if (!look) continue
      addPaletteColor(out, seen, look.colors.plate, false)
      addPaletteColor(out, seen, look.colors.highlight, false)
      addPaletteColor(out, seen, look.colors.accent, false)
      addPaletteColor(out, seen, look.colors.text, false)
      if (out.length >= 3) break
    }
  } else if (design.kind === 'widget') {
    const s = design.content.style
    addPaletteColor(out, seen, s.background ?? s.track, false)
    addPaletteColor(out, seen, s.accent, false)
    addPaletteColor(out, seen, s.text ?? s.muted, false)
  } else {
    const scenes = design.kind === 'theme' ? design.content.scenes : [design.content]
    for (const col of collectSceneColors(scenes)) {
      addPaletteColor(out, seen, col, false)
    }
  }

  for (const fallback of DEFAULT_PALETTE) {
    if (out.length >= 3) break
    addPaletteColor(out, seen, fallback, false)
  }
  return [out[0] ?? '#101216', out[1] ?? '#ffa424', out[2] ?? '#33d4ff']
}

function layersHintForDesign(design: Design): number | undefined {
  if (design.kind === 'theme') {
    return design.content.scenes.reduce((sum, s) => sum + s.layers.length, 0)
  }
  if (design.kind === 'scene') {
    return design.content.layers.length
  }
  if (design.kind === 'widget') {
    return 1
  }
  return undefined
}

function resolveCreator(options: BuiltinsExportOptions): StoreCreator {
  const creator = options.creator ?? OFFICIAL_CREATOR
  validateStoreId(creator.id)
  validatePlainText('creator.name', creator.name, 60)
  validatePlainText('creator.handle', creator.handle, 44)
  if (!creator.handle.startsWith('@') || /\s/.test(creator.handle.slice(1))) {
    throw new Error(`creator.handle "${creator.handle}": must start with @ without spaces`)
  }
  validatePlainText('creator.bio', creator.bio, 280, { allowEmpty: true })
  if (!creator.links || typeof creator.links !== 'object' || Array.isArray(creator.links)) {
    throw new Error('creator.links: must be an object')
  }
  for (const key of ['website', 'twitch', 'youtube', 'github'] as const) {
    const url = creator.links[key]
    if (url === undefined || url === null) continue
    if (
      typeof url !== 'string' ||
      hasDisallowedControlChars(url, false) ||
      safeCreatorLinkUrl(url) === null
    ) {
      throw new Error(
        `creator.links.${key}: must be a safe https:// URL (non-private host, <=240 chars)`,
      )
    }
  }
  if (options.creatorId !== undefined && options.creatorId !== creator.id) {
    throw new Error(`creator_id "${options.creatorId}": must match catalog creator "${creator.id}"`)
  }
  return creator
}

/** Exports one built-in `Design` into a `.ferrodesign` archive and `store-catalog.json` item. */
export function exportBuiltinPack(
  design: Design,
  options: BuiltinsExportOptions = {},
): BuiltinPackExport {
  const version = validateCatalogVersion('version', options.version ?? BUILTIN_PACK_VERSION)
  const license = options.license ?? BUILTIN_PACK_LICENSE
  const creator = resolveCreator(options)
  const creatorId = creator.id

  validateStoreId(design.id)
  validatePlainText(`builtin "${design.id}" license`, license, 40)

  const title = validatePlainText(`builtin "${design.id}" name`, design.name, MAX_STORE_TITLE_LEN)
  const summary = validatePlainText(
    `builtin "${design.id}" description`,
    design.description,
    MAX_STORE_SUMMARY_LEN,
  )
  const headline = validatePlainText(
    `builtin "${design.id}" headline`,
    design.name,
    MAX_STORE_HEADLINE_LEN,
  )
  const subline = validatePlainText(
    `builtin "${design.id}" subline`,
    truncatePlainText(design.description, MAX_STORE_SUBLINE_LEN),
    MAX_STORE_SUBLINE_LEN,
  )

  const schemaVersion = requiredDesignSchema(
    design.built_in ? { ...design, built_in: false } : design,
  )
  const minAppVersion = validateCatalogVersion(
    'min_app_version',
    SCHEMA_MIN_APP_VERSION[schemaVersion],
  )
  const abilities = abilitiesForBuiltin(design, schemaVersion)

  const archive = buildFerrodesignArchive({
    name: title,
    kind: design.kind,
    designs: [design],
    appVersion: minAppVersion,
    createdAt: 0,
    preserveIds: true,
    schemaVersion,
    abilities,
    media: [],
  })

  const exportedDesign = archive.designs[0]
  if (!exportedDesign) {
    throw new Error(`builtin "${design.id}": archive produced zero designs`)
  }
  const problem = validateDesign(exportedDesign)
  if (problem !== null) {
    throw new Error(`builtin "${design.id}": exported design failed validation: ${problem}`)
  }

  // Core catalog items serve `GET /designs` directly via `preview.design`, so keep them as real
  // built-in `Design` records (`built_in: true`, `branded` & brand layer intact, `origin: built_in`).
  // Existing 4.1.x engines also reject `built_in || branded` on `preview.design`, preventing 100
  // duplicate cards in pre-4.2 releases while `.ferrodesign` stays unbranded.
  const previewDesign: Design = {
    ...structuredClone(design),
    built_in: true,
    pro: false,
    origin: { type: 'built_in', from: null },
  }
  previewDesign.schema = requiredDesignSchema(previewDesign)
  const previewProblem = validateDesign(previewDesign)
  if (previewProblem !== null) {
    throw new Error(`builtin "${design.id}": preview design failed validation: ${previewProblem}`)
  }

  const sha256 = createHash('sha256').update(archive.bytes).digest('hex')
  const packageFileName = `${design.id}-${version}${FERRODESIGN_EXT}`
  const packageRelPath = validatePackageRelPath(`packages/${packageFileName}`)
  const kind = DESIGN_KIND_TO_STORE_CATEGORY[design.kind]
  const layersHint = layersHintForDesign(exportedDesign)
  const alertEvents =
    exportedDesign.kind === 'alert' ? collectAlertEventKeys(exportedDesign) : undefined

  const item: BuiltinCatalogItem = {
    id: design.id,
    kind,
    title,
    summary,
    version,
    creator_id: creatorId,
    tags: buildBuiltinTags(design),
    license,
    sandboxed: false,
    core: true,
    schema_version: exportedDesign.schema,
    abilities,
    ...(alertEvents ? { alert_events: alertEvents } : {}),
    featured: false,
    min_app_version: minAppVersion,
    created_at: 0,
    updated_at: 0,
    package: {
      format: FERRODESIGN_FORMAT,
      url: packageRelPath,
      sha256,
      size: archive.bytes.length,
    },
    assets: [],
    stats: {
      installs: 0,
      rating_avg: 0,
      rating_count: 0,
    },
    preview: {
      palette: extractDesignPalette(exportedDesign),
      style: exportedDesign.tags.style,
      motion: exportedDesign.tags.motion,
      headline,
      subline,
      ...(layersHint !== undefined ? { layers_hint: layersHint } : {}),
      design: previewDesign,
    },
  }

  return {
    id: design.id,
    packageFileName,
    packageRelPath,
    archiveBytes: archive.bytes,
    archive,
    sourceDesign: design,
    exportedDesign,
    item,
  }
}

/** Builds store packs and a `store-catalog.json` payload for every built-in in `designs`. */
export function buildBuiltinsCatalogExport(
  designs: readonly Design[] = BUILTINS,
  options: BuiltinsExportOptions = {},
): BuiltinsExportResult {
  const generatedAt = options.generatedAt ?? Date.now()
  if (!Number.isSafeInteger(generatedAt) || generatedAt < 0) {
    throw new Error(`generated_at "${generatedAt}": must be a non-negative integer timestamp`)
  }

  const creator = resolveCreator(options)
  const packs: BuiltinPackExport[] = []
  const seenIds = new Set<string>()
  for (const design of designs) {
    if (seenIds.has(design.id)) {
      throw new Error(`duplicate built-in design id "${design.id}"`)
    }
    seenIds.add(design.id)
    packs.push(exportBuiltinPack(design, options))
  }

  const catalog: BuiltinsStoreCatalog = {
    version: 1,
    generated_at: generatedAt,
    creators: [creator],
    items: packs.map((p) => p.item),
  }

  // Compact JSON keeps all 97 items + preview.design well under MAX_CATALOG_BYTES (2 MB).
  const catalogJson = `${JSON.stringify(catalog)}\n`
  const catalogBytes = Buffer.byteLength(catalogJson, 'utf8')
  const prettyCatalogBytes = Buffer.byteLength(`${JSON.stringify(catalog, null, 2)}\n`, 'utf8')
  if (catalogBytes > MAX_CATALOG_BYTES) {
    throw new Error(
      `store-catalog.json is ${catalogBytes} bytes, exceeding ${MAX_CATALOG_BYTES} byte limit`,
    )
  }

  return {
    catalog,
    catalogJson,
    catalogBytes,
    prettyCatalogBytes,
    packs,
  }
}

function writeAtomic(targetPath: string, data: Uint8Array | string): void {
  const tempPath = `${targetPath}.tmp-${process.pid}`
  try {
    writeFileSync(tempPath, data)
    renameSync(tempPath, targetPath)
  } catch (err) {
    rmSync(tempPath, { force: true })
    throw err
  }
}

/** Writes `store-catalog.json` and `packages/<id>-<version>.ferrodesign` into `outputDir`. */
export function writeBuiltinsExport(
  outputDir: string,
  designs: readonly Design[] = BUILTINS,
  options: BuiltinsExportOptions = {},
): WrittenBuiltinsExport {
  if (outputDir.trim().length === 0) {
    throw new Error('output directory path cannot be empty')
  }
  const built = buildBuiltinsCatalogExport(designs, options)
  const resolvedOut = resolve(outputDir)
  mkdirSync(join(resolvedOut, 'packages'), { recursive: true })
  mkdirSync(join(resolvedOut, 'assets'), { recursive: true })

  for (const pack of built.packs) {
    const dest = join(resolvedOut, pack.packageRelPath)
    mkdirSync(dirname(dest), { recursive: true })
    writeAtomic(dest, pack.archiveBytes)
  }

  const catalogPath = join(resolvedOut, 'store-catalog.json')
  writeAtomic(catalogPath, built.catalogJson)

  return {
    ...built,
    outputDir: resolvedOut,
    catalogPath,
  }
}
