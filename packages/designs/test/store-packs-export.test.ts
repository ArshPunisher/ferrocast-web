import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  BUILTIN_PREFIX,
  FERRODESIGN_FORMAT,
  FERRODESIGN_VERSION,
  FerroClient,
  MAX_FERRODESIGN_BYTES,
  MAX_FERRODESIGN_DESIGNS,
  MAX_FERRODESIGN_JSON_BYTES,
  isColor,
  parseFerrodesignEntries,
  validateDesign,
  type Design,
} from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine, importEntries } from '@ferrocast/api/demo'
import { describe, expect, it } from 'vitest'
import {
  ALL_STORE_PACKS,
  PREVIEW_SCENES,
  storePackVersion,
  buildAllStorePackExports,
  buildStorePackExport,
  writeStorePackExports,
  type StorePackExport,
} from '../scripts/export-store-packs'

const EXPECTED_PACK_IDS = [
  'pixel-pop',
  'liquid-chrome',
  'minimal-ink',
  'neon-grid-night',
  'paper-cut-spring',
] as const

const STORE_ID_RE = /^[a-z0-9][a-z0-9._-]{2,79}$/
const STORE_TAG_RE = /^[a-z0-9-]{1,24}$/
const textDecoder = new TextDecoder()

function normalizeImportedToSourceShape(
  imported: Design,
  source: Design,
  inverseAlertMap: ReadonlyMap<string, string>,
): Design {
  const restored: Design = {
    ...structuredClone(imported),
    id: source.id,
    origin: structuredClone(source.origin),
    created_at: source.created_at,
    updated_at: source.updated_at,
  }
  if (restored.kind === 'theme' && restored.content.alert_design) {
    const mappedBack = inverseAlertMap.get(restored.content.alert_design)
    if (mappedBack !== undefined) {
      restored.content.alert_design = mappedBack
    }
  }
  return restored
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

async function runImportValidator(
  exported: StorePackExport,
  entries: Record<string, Uint8Array> = parseFerrodesignEntries(exported.archiveBytes),
) {
  let seq = 0
  const saved: Design[] = []
  const report = await importEntries(entries, {
    newId: () => `imp-${exported.id}-${++seq}`,
    now: () => 1_700_000_000_000,
    addMedia: () => {
      throw new Error(`store pack "${exported.id}" must not require external media uploads`)
    },
    save: (design) => {
      saved.push(design)
    },
  })
  return { report, saved }
}

describe('store pack export and @ferrocast/api validation', () => {
  it('builds every store pack in memory with cloud-store metadata and vertical tags', () => {
    const exports = buildAllStorePackExports()
    expect(exports.map((item) => item.id)).toEqual([...EXPECTED_PACK_IDS])
    expect(exports).toHaveLength(ALL_STORE_PACKS.length)

    for (const [index, item] of exports.entries()) {
      const pack = ALL_STORE_PACKS[index]
      expect(pack).toBeDefined()
      if (pack) {
        expect(buildStorePackExport(pack).archiveBytes).toEqual(item.archiveBytes)
      }

      const { metadata } = item
      expect(metadata.id).toMatch(STORE_ID_RE)
      expect(metadata.id.includes('..')).toBe(false)
      expect(metadata.name.trim().length).toBeGreaterThanOrEqual(1)
      expect(metadata.name.length).toBeLessThanOrEqual(60)
      expect(metadata.description.trim().length).toBeGreaterThanOrEqual(1)
      expect(metadata.description.length).toBeLessThanOrEqual(200)
      expect(metadata.version).toBe(storePackVersion(pack as NonNullable<typeof pack>))
      expect(['alert', 'theme']).toContain(metadata.kind)

      expect(metadata.tags).toContain('vertical')
      expect(metadata.tags.length).toBeLessThanOrEqual(8)
      expect(new Set(metadata.tags).size).toBe(metadata.tags.length)
      for (const tag of metadata.tags) {
        expect(tag).toMatch(STORE_TAG_RE)
      }

      expect(metadata.format).toBe(FERRODESIGN_FORMAT)
      expect(metadata.package.format).toBe(FERRODESIGN_FORMAT)
      expect(metadata.package.url).toBe(`packages/${item.id}-${metadata.version}.ferrodesign`)
      expect(metadata.package.size).toBe(item.archiveBytes.length)
      expect(metadata.package.sha256).toBe(sha256Hex(item.archiveBytes))

      expect(metadata.preview.palette).toHaveLength(3)
      for (const color of metadata.preview.palette) {
        expect(isColor(color)).toBe(true)
      }
      expect(metadata.hasVerticalLayout).toBe(true)
    }
  })

  it('produces compliant .ferrodesign archives matching engine bounds and source designs', () => {
    const exports = buildAllStorePackExports()

    for (const item of exports) {
      expect(item.archiveBytes.length).toBeGreaterThan(0)
      expect(item.archiveBytes.length).toBeLessThanOrEqual(MAX_FERRODESIGN_BYTES)

      const entries = parseFerrodesignEntries(item.archiveBytes)
      const entryNames = Object.keys(entries).sort()
      const expectedDesignNames = item.sourceDesigns.map((_, i) => `designs/${i + 1}.json`)
      expect(entryNames).toEqual(['manifest.json', ...expectedDesignNames].sort())

      const rawManifest = entries['manifest.json']
      expect(rawManifest).toBeDefined()
      expect(rawManifest?.length ?? 0).toBeLessThanOrEqual(MAX_FERRODESIGN_JSON_BYTES)
      const manifest = JSON.parse(textDecoder.decode(rawManifest)) as Record<string, unknown>
      expect(manifest['format']).toBe(FERRODESIGN_FORMAT)
      expect(manifest['version']).toBe(FERRODESIGN_VERSION)
      expect(manifest['kind']).toBe(item.metadata.kind)
      expect(manifest['name']).toBe(item.metadata.name)
      expect(manifest['designs']).toBe(item.sourceDesigns.length)
      expect(manifest['files']).toEqual({})

      expect(item.sourceDesigns.length).toBeGreaterThanOrEqual(1)
      expect(item.sourceDesigns.length).toBeLessThanOrEqual(MAX_FERRODESIGN_DESIGNS)

      const seenIds = new Set<string>()
      for (const [i, name] of expectedDesignNames.entries()) {
        const rawDesign = entries[name]
        expect(rawDesign).toBeDefined()
        expect(rawDesign?.length ?? 0).toBeLessThanOrEqual(MAX_FERRODESIGN_JSON_BYTES)

        const parsed = JSON.parse(textDecoder.decode(rawDesign)) as Design
        const source = item.sourceDesigns[i]
        expect(source).toBeDefined()
        if (!source) continue

        expect(parsed.built_in).toBe(false)
        expect(parsed.branded).toBe(false)
        expect(parsed.pro).toBe(false)
        expect(seenIds.has(parsed.id)).toBe(false)
        seenIds.add(parsed.id)
        expect(validateDesign(parsed)).toBeNull()
        expect(parsed).toEqual({
          ...structuredClone(source),
          built_in: false,
          branded: false,
          pro: false,
        })
      }
    }
  })

  it('validates every exported pack through @ferrocast/api importEntries and equals source designs', async () => {
    const exports = buildAllStorePackExports()

    for (const item of exports) {
      const { report, saved } = await runImportValidator(item)
      expect(report.media_files).toBe(0)
      expect(report.designs).toHaveLength(item.sourceDesigns.length)
      expect(saved).toHaveLength(item.sourceDesigns.length)

      const inverseIdMap = new Map<string, string>()
      for (const [i, imported] of report.designs.entries()) {
        const source = item.sourceDesigns[i]
        expect(source).toBeDefined()
        if (!source) continue
        inverseIdMap.set(imported.id, source.id)
      }

      for (const [i, imported] of report.designs.entries()) {
        const source = item.sourceDesigns[i]
        expect(source).toBeDefined()
        if (!source) continue

        expect(validateDesign(imported)).toBeNull()
        expect(imported.built_in).toBe(false)
        expect(imported.branded).toBe(false)
        expect(imported.pro).toBe(false)
        expect(imported.origin).toEqual({ type: 'import', from: item.metadata.name })
        expect(saved[i]).toEqual(imported)

        const roundTripped = normalizeImportedToSourceShape(imported, source, inverseIdMap)
        expect(roundTripped).toEqual(source)
      }
    }
  })

  it('validates every exported pack end-to-end via DemoEngine and FerroClient.importDesign', async () => {
    const exports = buildAllStorePackExports()
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: [] })
    const client = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      sleep: async () => {},
    })

    try {
      const expectedStoredThemeAlerts = new Map<string, string>()

      for (const item of exports) {
        const archiveBlob = new Blob([item.archiveBytes as unknown as BlobPart], {
          type: 'application/zip',
        })
        const report = await client.importDesign(archiveBlob, item.packageFileName)
        expect(report.media_files).toBe(0)
        expect(report.designs).toHaveLength(item.sourceDesigns.length)

        const importedById = new Map(report.designs.map((d) => [d.id, d]))
        const sourceToImported = new Map<string, Design>()
        for (const [i, imported] of report.designs.entries()) {
          const source = item.sourceDesigns[i]
          expect(source).toBeDefined()
          if (!source) continue
          expect(imported.kind).toBe(source.kind)
          expect(imported.name).toBe(source.name)
          sourceToImported.set(source.id, imported)
        }

        for (const [i, imported] of report.designs.entries()) {
          const source = item.sourceDesigns[i]
          expect(source).toBeDefined()
          if (!source) continue
          expect(validateDesign(imported)).toBeNull()
          if (source.kind === 'theme') {
            expect(imported.kind).toBe('theme')
            if (imported.kind !== 'theme') continue
            if (source.content.alert_design !== null) {
              expect(
                imported.content.alert_design,
                `${item.id} theme "${imported.name}" lost companion alert link`,
              ).not.toBeNull()
              if (source.content.alert_design.startsWith(BUILTIN_PREFIX)) {
                expect(imported.content.alert_design).toBe(source.content.alert_design)
              } else {
                const companionAlert = sourceToImported.get(source.content.alert_design)
                expect(
                  companionAlert,
                  `${item.id} companion alert "${source.content.alert_design}" missing from import report`,
                ).toBeDefined()
                expect(imported.content.alert_design).toBe(companionAlert?.id)
                expect(companionAlert?.kind).toBe('alert')
                expect(importedById.get(imported.content.alert_design ?? '')).toEqual(
                  companionAlert,
                )
                if (companionAlert) {
                  expectedStoredThemeAlerts.set(imported.id, companionAlert.id)
                }
              }
            } else {
              expect(imported.content.alert_design).toBeNull()
            }
          }
        }
      }

      const stored = await client.designs()
      const totalExpectedDesigns = exports.reduce((sum, item) => sum + item.sourceDesigns.length, 0)
      expect(stored).toHaveLength(totalExpectedDesigns)
      expect(expectedStoredThemeAlerts.size).toBeGreaterThan(0)

      const storedById = new Map(stored.map((d) => [d.id, d]))
      for (const [themeId, alertId] of expectedStoredThemeAlerts) {
        const theme = storedById.get(themeId)
        expect(theme?.kind).toBe('theme')
        if (theme?.kind === 'theme') {
          expect(theme.content.alert_design).toBe(alertId)
        }
        expect(storedById.get(alertId)?.kind).toBe('alert')
      }
    } finally {
      engine.dispose()
    }
  })

  it('rejects tampered archives via importEntries validator', async () => {
    const [firstPack] = buildAllStorePackExports()
    expect(firstPack).toBeDefined()
    if (!firstPack) return

    const noManifest = { ...parseFerrodesignEntries(firstPack.archiveBytes) }
    delete noManifest['manifest.json']
    await expect(runImportValidator(firstPack, noManifest)).rejects.toMatchObject({
      code: 'bad_design_file',
    })

    const unsafeEntry = {
      ...parseFerrodesignEntries(firstPack.archiveBytes),
      'inject.js': new TextEncoder().encode('alert(1)'),
    }
    await expect(runImportValidator(firstPack, unsafeEntry)).rejects.toMatchObject({
      code: 'unsafe_design_file',
    })

    const unsupportedManifest = {
      ...parseFerrodesignEntries(firstPack.archiveBytes),
      'manifest.json': new TextEncoder().encode(
        JSON.stringify({
          format: FERRODESIGN_FORMAT,
          version: 9,
          name: firstPack.metadata.name,
          kind: firstPack.metadata.kind,
          designs: firstPack.sourceDesigns.length,
          files: {},
        }),
      ),
    }
    await expect(runImportValidator(firstPack, unsupportedManifest)).rejects.toMatchObject({
      code: 'design_too_new',
    })

    const corruptDesign = {
      ...parseFerrodesignEntries(firstPack.archiveBytes),
      'designs/1.json': new TextEncoder().encode('{"schema":1}'),
    }
    await expect(runImportValidator(firstPack, corruptDesign)).rejects.toMatchObject({
      code: 'invalid_design',
    })
  })

  it('exports a clean preview screenshot hook of (packId, scene) targets', () => {
    expect(PREVIEW_SCENES.length).toBeGreaterThan(0)

    const seenAssets = new Set<string>()
    for (const packId of EXPECTED_PACK_IDS) {
      const targets = PREVIEW_SCENES.filter((entry) => entry.packId === packId)
      expect(targets.some((entry) => entry.layout === 'landscape')).toBe(true)
      expect(targets.some((entry) => entry.layout === 'vertical')).toBe(true)
    }

    for (const target of PREVIEW_SCENES) {
      expect(target.width).toBeGreaterThan(0)
      expect(target.height).toBeGreaterThan(0)
      expect(target.fileName.endsWith('.png')).toBe(true)
      expect(target.storeAssetPath).toBe(`assets/${target.packId}-${target.fileName}`)
      expect(seenAssets.has(target.storeAssetPath)).toBe(false)
      seenAssets.add(target.storeAssetPath)
    }

    expect(JSON.stringify(PREVIEW_SCENES).toUpperCase()).not.toContain('TODO')
  })

  it('writes .ferrodesign packages, metadata JSONs, and preview-scenes.json to an output directory', () => {
    expect(() => writeStorePackExports('   ')).toThrow()

    const outDir = mkdtempSync(join(tmpdir(), 'ferrocast-store-export-'))
    try {
      const written = writeStorePackExports(outDir)
      expect(written.packs).toHaveLength(EXPECTED_PACK_IDS.length)
      expect(statSync(join(outDir, 'assets')).isDirectory()).toBe(true)

      for (const item of written.packs) {
        const diskPack = new Uint8Array(readFileSync(join(outDir, item.packageRelPath)))
        expect(diskPack).toEqual(item.archiveBytes)
        expect(sha256Hex(diskPack)).toBe(item.metadata.package.sha256)
        expect(diskPack.length).toBe(item.metadata.package.size)

        const rawMeta = readFileSync(join(outDir, item.metadataRelPath), 'utf8')
        expect(rawMeta.toUpperCase()).not.toContain('TODO')
        const parsedMeta = JSON.parse(rawMeta) as Record<string, unknown>
        expect(parsedMeta).toEqual(item.metadata)
      }

      const diskPreviews = JSON.parse(readFileSync(written.previewScenesPath, 'utf8')) as unknown
      expect(diskPreviews).toEqual(PREVIEW_SCENES)
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  })
})
