import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALERT_CANVAS,
  FERRODESIGN_EXT,
  FERRODESIGN_FORMAT,
  buildFerrodesignArchive,
  isColor,
  type BuiltFerrodesignArchive,
  type BundledMedia,
  type Design,
  type DesignKind,
  type MotionTag,
  type Scene,
  type StyleTag,
} from '@ferrocast/api'
import { FLOW_ALERT_PACKS, FLOW_STORE_PACKS, type FlowAlertPack, type FlowStorePack } from './flow'
import { STORE_PACKS, THEME_STORE_PACKS, type AlertStorePack, type ThemeStorePack } from './index'

/** Where the pictures and clips of packs with media live (`<pack id>/<sha256>.<ext>`). */
export const STORE_MEDIA_DIR = fileURLToPath(new URL('../../store-media/', import.meta.url))

/** The version a pack ships at unless it names its own (`pack.version`). */
export const STORE_PACK_VERSION = '1.0.0' as const

/** A pack's own version (alert packs name one), else the store default. */
export function storePackVersion(pack: StorePackSource): string {
  return 'version' in pack ? pack.version : STORE_PACK_VERSION
}
export const MAX_STORE_TAGS = 8
export const MAX_STORE_TITLE_LEN = 60
export const MAX_STORE_SUMMARY_LEN = 200

const STORE_ID_RE = /^[a-z0-9][a-z0-9._-]{2,79}$/
const STORE_TAG_RE = /^[a-z0-9-]{1,24}$/

export type StorePackSource = AlertStorePack | ThemeStorePack | FlowStorePack | FlowAlertPack
export type StorePackKind = 'alert' | 'theme'
export type PreviewSceneKey = Scene['key'] | 'alert'

export interface PreviewSceneTarget {
  readonly packId: string
  readonly scene: PreviewSceneKey
  readonly designId: string
  readonly designKind: DesignKind
  readonly layout: 'landscape' | 'vertical'
  readonly sceneName: string
  readonly width: number
  readonly height: number
  readonly fileName: string
  readonly storeAssetPath: string
}

export interface StorePackDesignSummary {
  readonly id: string
  readonly kind: DesignKind
  readonly name: string
}

export interface StorePackMetadata {
  readonly id: string
  readonly name: string
  readonly kind: StorePackKind
  readonly description: string
  readonly tags: readonly string[]
  readonly version: string
  /** The oldest Ferrocast the pack runs right on (a pack with a newer font or feature names it). */
  readonly min_app_version?: string
  readonly format: typeof FERRODESIGN_FORMAT
  readonly package: {
    readonly format: typeof FERRODESIGN_FORMAT
    readonly url: string
    readonly sha256: string
    readonly size: number
  }
  readonly preview: {
    readonly style: StyleTag
    readonly motion: MotionTag
    readonly palette: readonly [string, string, string]
    readonly assetsDir: 'assets'
  }
  readonly hasVerticalLayout: boolean
  readonly designs: readonly StorePackDesignSummary[]
  readonly previewScenes: readonly PreviewSceneTarget[]
}

export interface StorePackExport {
  readonly id: string
  readonly packageFileName: string
  readonly packageRelPath: string
  readonly metadataFileName: string
  readonly metadataRelPath: string
  readonly archiveBytes: Uint8Array
  readonly archive: BuiltFerrodesignArchive
  readonly sourceDesigns: readonly Design[]
  readonly metadata: StorePackMetadata
  readonly previewScenes: readonly PreviewSceneTarget[]
}

export interface WrittenStoreExport {
  readonly outputDir: string
  readonly packs: readonly StorePackExport[]
  readonly previewScenesPath: string
}

export const ALL_STORE_PACKS: readonly StorePackSource[] = [...STORE_PACKS, ...THEME_STORE_PACKS]

/** Every pack the store ships: the classic packs plus the Flow packs that bundle video. */
export const RELEASE_STORE_PACKS: readonly StorePackSource[] = [
  ...ALL_STORE_PACKS,
  ...FLOW_STORE_PACKS,
  ...FLOW_ALERT_PACKS,
]

/** The files a pack bundles, read from `store-media/` and checked against their digests. */
export function readPackMedia(pack: StorePackSource): BundledMedia[] {
  if (!('media' in pack)) return []
  return pack.media.map((m) => {
    const bytes = new Uint8Array(readFileSync(join(STORE_MEDIA_DIR, m.file)))
    const sha = createHash('sha256').update(bytes).digest('hex')
    if (sha !== m.sha256 || bytes.length !== m.bytes) {
      throw new Error(
        `store pack "${pack.id}": ${m.file} doesn't match its digest (run prepare-flow-media again)`,
      )
    }
    return { sha256: m.sha256, mime: m.mime, bytes }
  })
}

function validateStoreId(id: string): void {
  if (!STORE_ID_RE.test(id) || id.includes('..')) {
    throw new Error(`store pack id "${id}": must match ${STORE_ID_RE.source} without ".."`)
  }
}

function validateStorePlainText(field: string, value: string, maxChars: number): string {
  if (value.trim().length === 0) {
    throw new Error(`${field}: cannot be empty`)
  }
  if (value.length > maxChars) {
    throw new Error(`${field}: length ${value.length} exceeds ${maxChars} characters`)
  }
  for (let i = 0; i < value.length; i++) {
    const ch = value[i] ?? ''
    const code = value.charCodeAt(i)
    if (ch === '<' || ch === '>' || ((code < 0x20 || code === 0x7f) && ch !== '\n')) {
      throw new Error(`${field}: contains disallowed control or angle-bracket characters`)
    }
  }
  return value
}

function hasVerticalDesignGeometry(design: Design): boolean {
  if (design.kind === 'theme') {
    return (
      design.content.scenes.length > 0 && design.content.scenes.every((s) => s.height > s.width)
    )
  }
  if (design.kind === 'scene') {
    return design.content.height > design.content.width
  }
  if (design.kind === 'alert') {
    return design.id.includes('vertical')
  }
  return false
}

function resolvePackDesigns(pack: StorePackSource): Design[] {
  const ordered: Design[] = [pack.layouts.landscape]
  const seen = new Set<string>([pack.layouts.landscape.id])

  const append = (design: Design | undefined): void => {
    if (!design || seen.has(design.id)) return
    seen.add(design.id)
    ordered.push(design)
  }

  append(pack.layouts.vertical)
  if ('alert' in pack) append(pack.alert)
  if ('widgets' in pack) {
    for (const widget of pack.widgets) append(widget)
  }
  if ('designs' in pack) {
    for (const design of pack.designs) append(design)
  }

  for (const design of ordered) {
    if (design.kind === 'theme' && design.content.alert_design) {
      const ref = design.content.alert_design
      if (!ref.startsWith('builtin.') && !seen.has(ref)) {
        throw new Error(
          `store pack "${pack.id}": theme "${design.id}" references missing alert design "${ref}"`,
        )
      }
    }
  }

  return ordered
}

function resolvePackKind(pack: StorePackSource, primary: Design): StorePackKind {
  const rawKind = 'kind' in pack ? pack.kind : primary.kind
  if (rawKind === 'alert' || rawKind === 'theme') return rawKind
  throw new Error(`store pack "${pack.id}": unsupported pack kind "${rawKind}"`)
}

function extractPackPalette(pack: StorePackSource): readonly [string, string, string] {
  const tokens: unknown = pack.tokens
  if (tokens === null || typeof tokens !== 'object') {
    throw new Error(`store pack "${pack.id}": missing token palette object`)
  }
  const obj = tokens as Record<string, unknown>
  // A pack that names its three preview colours says so.
  if (Array.isArray(obj['palette']) && obj['palette'].length === 3) {
    const named = obj['palette'] as unknown[]
    if (named.every((v): v is string => typeof v === 'string' && isColor(v))) {
      return [named[0], named[1], named[2]] as unknown as readonly [string, string, string]
    }
  }

  const tryColors = (values: readonly unknown[]): readonly [string, string, string] | null => {
    const valid = values.filter((v): v is string => typeof v === 'string' && isColor(v))
    if (valid.length < 3) return null
    return [valid[0] as string, valid[1] as string, valid[2] as string]
  }

  if (obj['highlights'] && typeof obj['highlights'] === 'object') {
    const hl = obj['highlights'] as Record<string, unknown>
    const hlValues = Object.values(hl)
    const picked = tryColors([
      obj['plate'],
      hl['cyan'] ?? hlValues[0],
      hl['gold'] ?? hl['silver'] ?? hlValues[1],
    ])
    if (picked) return picked
  }

  if (
    obj['ink'] &&
    typeof obj['ink'] === 'object' &&
    obj['paper'] &&
    typeof obj['paper'] === 'object'
  ) {
    const ink = obj['ink'] as Record<string, unknown>
    const paper = obj['paper'] as Record<string, unknown>
    const picked = tryColors([ink['plate'], paper['plate'], ink['highlight']])
    if (picked) return picked
  }

  const themePalette = tryColors([
    obj['bg'] ?? obj['paper'],
    obj['cyan'] ?? obj['berryText'],
    obj['magenta'] ?? obj['forestText'],
  ])
  if (themePalette) return themePalette

  throw new Error(`store pack "${pack.id}": failed to derive 3-color preview palette from tokens`)
}

function buildPackTags(
  pack: StorePackSource,
  kind: StorePackKind,
  hasVerticalLayout: boolean,
): readonly string[] {
  const rawCategories =
    'categories' in pack.tags && Array.isArray(pack.tags.categories) ? pack.tags.categories : []
  const kindDefaults = kind === 'theme' ? ['theme', 'alerts', 'widgets'] : []
  const candidates = [
    pack.tags.style,
    pack.tags.motion,
    ...rawCategories,
    ...kindDefaults,
    ...(hasVerticalLayout ? ['vertical'] : []),
  ]

  const deduped: string[] = []
  const seen = new Set<string>()
  for (const raw of candidates) {
    const tag = raw.trim().toLowerCase()
    if (!tag || seen.has(tag)) continue
    if (!STORE_TAG_RE.test(tag)) {
      throw new Error(`store pack "${pack.id}": invalid tag "${raw}"`)
    }
    seen.add(tag)
    deduped.push(tag)
  }

  if (deduped.length > MAX_STORE_TAGS) {
    throw new Error(
      `store pack "${pack.id}": generated ${deduped.length} tags (max ${MAX_STORE_TAGS})`,
    )
  }
  return deduped
}

function createScenePreviewTarget(
  packId: string,
  design: Design,
  layout: 'landscape' | 'vertical',
  scene: PreviewSceneKey,
  sceneName: string,
  width: number,
  height: number,
): PreviewSceneTarget {
  const fileName = `${layout}-${scene}.png`
  return {
    packId,
    scene,
    designId: design.id,
    designKind: design.kind,
    layout,
    sceneName,
    width,
    height,
    fileName,
    storeAssetPath: `assets/${packId}-${fileName}`,
  }
}

/**
 * Lists every `(packId, scene)` screenshot target a preview renderer should capture before
 * running `store-add.py add --preview ...`.
 */
export function getPackPreviewScenes(pack: StorePackSource): readonly PreviewSceneTarget[] {
  const targets: PreviewSceneTarget[] = []

  const appendLayoutTargets = (design: Design, layout: 'landscape' | 'vertical'): void => {
    if (design.kind === 'theme') {
      for (const scene of design.content.scenes) {
        targets.push(
          createScenePreviewTarget(
            pack.id,
            design,
            layout,
            scene.key,
            scene.name,
            scene.width,
            scene.height,
          ),
        )
      }
      return
    }
    if (design.kind === 'scene') {
      targets.push(
        createScenePreviewTarget(
          pack.id,
          design,
          layout,
          design.content.key,
          design.content.name,
          design.content.width,
          design.content.height,
        ),
      )
      return
    }
    if (design.kind === 'alert') {
      const width = layout === 'vertical' ? 1080 : ALERT_CANVAS.w
      const height = layout === 'vertical' ? 1920 : ALERT_CANVAS.h
      targets.push(
        createScenePreviewTarget(
          pack.id,
          design,
          layout,
          'alert',
          layout === 'vertical' ? 'Vertical Alert' : 'Landscape Alert',
          width,
          height,
        ),
      )
    }
  }

  appendLayoutTargets(pack.layouts.landscape, 'landscape')
  if (pack.layouts.vertical) {
    appendLayoutTargets(pack.layouts.vertical, 'vertical')
  }
  if ('alert' in pack) {
    appendLayoutTargets(pack.alert, 'landscape')
  }

  return targets
}

/** Ordered list of all `(packId, scene)` preview targets across every store pack. */
export const PREVIEW_SCENES: readonly PreviewSceneTarget[] = ALL_STORE_PACKS.flatMap((pack) =>
  getPackPreviewScenes(pack),
)

/** Builds the `.ferrodesign` archive, cloud store metadata, and preview target list for one pack. */
export function buildStorePackExport(pack: StorePackSource): StorePackExport {
  validateStoreId(pack.id)
  const name = validateStorePlainText(
    `store pack "${pack.id}" name`,
    pack.name,
    MAX_STORE_TITLE_LEN,
  )
  const description = validateStorePlainText(
    `store pack "${pack.id}" description`,
    pack.description,
    MAX_STORE_SUMMARY_LEN,
  )

  const designs = resolvePackDesigns(pack)
  const primary = designs[0]
  if (!primary) {
    throw new Error(`store pack "${pack.id}": resolved zero designs`)
  }
  const kind = resolvePackKind(pack, primary)
  const hasVerticalLayout =
    Boolean(pack.layouts.vertical) || designs.some((design) => hasVerticalDesignGeometry(design))
  const tags = buildPackTags(pack, kind, hasVerticalLayout)
  const palette = extractPackPalette(pack)
  const previewScenes = getPackPreviewScenes(pack)

  const archive = buildFerrodesignArchive({
    name,
    kind,
    designs,
    appVersion: '4.0.0',
    createdAt: 0,
    preserveIds: true,
    media: readPackMedia(pack),
  })

  const sha256 = createHash('sha256').update(archive.bytes).digest('hex')
  const version = storePackVersion(pack)
  const packageFileName = `${pack.id}-${version}${FERRODESIGN_EXT}`
  const packageRelPath = `packages/${packageFileName}`
  const metadataFileName = `${pack.id}.json`
  const metadataRelPath = `metadata/${metadataFileName}`

  const metadata: StorePackMetadata = {
    id: pack.id,
    name,
    kind,
    description,
    tags,
    version,
    ...('minAppVersion' in pack ? { min_app_version: pack.minAppVersion } : {}),
    format: FERRODESIGN_FORMAT,
    package: {
      format: FERRODESIGN_FORMAT,
      url: packageRelPath,
      sha256,
      size: archive.bytes.length,
    },
    preview: {
      style: pack.tags.style,
      motion: pack.tags.motion,
      palette,
      assetsDir: 'assets',
    },
    hasVerticalLayout,
    designs: archive.designs.map((design) => ({
      id: design.id,
      kind: design.kind,
      name: design.name,
    })),
    previewScenes,
  }

  return {
    id: pack.id,
    packageFileName,
    packageRelPath,
    metadataFileName,
    metadataRelPath,
    archiveBytes: archive.bytes,
    archive,
    sourceDesigns: designs,
    metadata,
    previewScenes,
  }
}

/** Builds store exports for all packs in `ALL_STORE_PACKS`. */
export function buildAllStorePackExports(
  packs: readonly StorePackSource[] = ALL_STORE_PACKS,
): readonly StorePackExport[] {
  const exports = packs.map((pack) => buildStorePackExport(pack))
  const seenIds = new Set<string>()
  for (const item of exports) {
    if (seenIds.has(item.id)) {
      throw new Error(`duplicate store pack id "${item.id}"`)
    }
    seenIds.add(item.id)
  }
  return exports
}

function writeAtomic(targetPath: string, data: Uint8Array | string): void {
  const tempPath = `${targetPath}.tmp-${process.pid}`
  writeFileSync(tempPath, data)
  renameSync(tempPath, targetPath)
}

/**
 * Exports every store pack into `<outputDir>` using the cloud store's `packages/<id>-<version>.ferrodesign`
 * paths alongside companion `metadata/<id>.json` descriptors and `preview-scenes.json`.
 */
export function writeStorePackExports(
  outputDir: string,
  packs: readonly StorePackSource[] = ALL_STORE_PACKS,
): WrittenStoreExport {
  if (outputDir.trim().length === 0) {
    throw new Error('output directory path cannot be empty')
  }
  const resolvedOut = resolve(outputDir)
  mkdirSync(join(resolvedOut, 'packages'), { recursive: true })
  mkdirSync(join(resolvedOut, 'metadata'), { recursive: true })
  mkdirSync(join(resolvedOut, 'assets'), { recursive: true })

  const exported = buildAllStorePackExports(packs)
  const previewTargets: PreviewSceneTarget[] = []

  for (const item of exported) {
    writeAtomic(join(resolvedOut, item.packageRelPath), item.archiveBytes)
    writeAtomic(
      join(resolvedOut, item.metadataRelPath),
      `${JSON.stringify(item.metadata, null, 2)}\n`,
    )
    previewTargets.push(...item.previewScenes)
  }

  const previewScenesPath = join(resolvedOut, 'preview-scenes.json')
  writeAtomic(previewScenesPath, `${JSON.stringify(previewTargets, null, 2)}\n`)

  return {
    outputDir: resolvedOut,
    packs: exported,
    previewScenesPath,
  }
}
