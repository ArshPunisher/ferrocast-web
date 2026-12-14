import { execFile, execFileSync, type ExecFileOptions } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_READABLE_SHADOW,
  FERRODESIGN_FORMAT,
  FERRODESIGN_VERSION,
  FerroClient,
  MAX_FERRODESIGN_BYTES,
  MAX_FERRODESIGN_JSON_BYTES,
  isBrandLayer,
  isColor,
  isGraphicId,
  parseFerrodesignEntries,
  readableStoreVersion,
  requiredDesignSchema,
  stripBrand,
  validateDesign,
  type Design,
  type GraphicId,
} from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine, importEntries } from '@ferrocast/api/demo'
import { describe, expect, it } from 'vitest'
import { BUILTINS, DEFAULT_ALERT_ID } from '../src'
import {
  BUILTIN_PACK_LICENSE,
  BUILTIN_PACK_VERSION,
  CORE_TAG,
  MAX_CATALOG_BYTES,
  OFFICIAL_CREATOR,
  abilitiesForBuiltin,
  buildBuiltinsCatalogExport,
  exportBuiltinPack,
  extractDesignPalette,
  minAppVersionForBuiltin,
  usesCharacterGraphic,
  validatePackageRelPath,
  writeBuiltinsExport,
  type BuiltinPackExport,
  type BuiltinsStoreCatalog,
} from '../src/builtins-export'

const STORE_ID_RE = /^[a-z0-9][a-z0-9._-]{2,79}$/
const STORE_TAG_RE = /^[a-z0-9-]{1,24}$/
const PACKAGE_REL_PATH_RE = /^[A-Za-z0-9._/-]+$/
const textDecoder = new TextDecoder()
const CLI_PATH = resolve(
  fileURLToPath(new URL('../../../tools/export-builtins.mjs', import.meta.url)),
)

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function expectedCleanedDesign(source: Design): Design {
  const cleaned: Design = {
    ...stripBrand(structuredClone(source)),
    built_in: false,
    branded: false,
    pro: false,
  }
  return {
    ...cleaned,
    schema: requiredDesignSchema(cleaned),
  }
}

function normalizeImportedToExported(imported: Design, exported: Design): Design {
  return {
    ...structuredClone(imported),
    id: exported.id,
    origin: structuredClone(exported.origin),
    created_at: exported.created_at,
    updated_at: exported.updated_at,
  }
}

async function runImport(pack: BuiltinPackExport) {
  const entries = parseFerrodesignEntries(pack.archiveBytes)
  let seq = 0
  const saved: Design[] = []
  const report = await importEntries(entries, {
    newId: () => `imp-${pack.id}-${++seq}`,
    now: () => 1_700_000_000_000,
    addMedia: () => {
      throw new Error(`core built-in "${pack.id}" must not require external media uploads`)
    },
    save: (design) => {
      saved.push(design)
    },
  })
  return { report, saved }
}

async function runNodeCli(
  args: readonly string[],
  options: ExecFileOptions = {},
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile(
      process.execPath,
      [CLI_PATH, ...args],
      { encoding: 'utf8', ...options },
      (err, stdout, stderr) => {
        if (!err) {
          resolvePromise({ status: 0, stdout: String(stdout), stderr: String(stderr) })
          return
        }
        const execErr = err as NodeJS.ErrnoException & { status?: number | null }
        if (typeof execErr.code === 'number') {
          resolvePromise({
            status: execErr.code,
            stdout: String(stdout),
            stderr: String(stderr),
          })
          return
        }
        rejectPromise(err)
      },
    )
  })
}

describe('built-in designs cloud store export', () => {
  const built = buildBuiltinsCatalogExport(BUILTINS, { generatedAt: 1_796_700_000_000 })

  it('exports every built-in exactly once with unchanged ids and core marker', () => {
    expect(built.packs).toHaveLength(BUILTINS.length)
    expect(built.catalog.items).toHaveLength(BUILTINS.length)
    expect(built.catalog.version).toBe(1)
    expect(built.catalog.generated_at).toBe(1_796_700_000_000)
    expect(built.catalog.creators).toEqual([OFFICIAL_CREATOR])
    expect(built.catalogBytes).toBeLessThanOrEqual(MAX_CATALOG_BYTES)
    // Compact single-line JSON keeps all 100 core built-ins well under the 2 MiB catalog cap.
    expect(built.catalogJson.trimEnd().includes('\n')).toBe(false)
    expect(built.catalogBytes).toBeLessThan(built.prettyCatalogBytes)
    expect(built.prettyCatalogBytes).toBeGreaterThan(MAX_CATALOG_BYTES)

    const exportedIds = built.packs.map((p) => p.id)
    expect(new Set(exportedIds).size).toBe(BUILTINS.length)
    expect(exportedIds).toEqual(BUILTINS.map((d) => d.id))

    const counts: Record<string, number> = {}
    for (const item of built.catalog.items) {
      counts[item.kind] = (counts[item.kind] ?? 0) + 1
    }
    expect(counts).toEqual({ theme: 42, widget: 42, overlay: 8, alert: 8 })

    const kindMap = { alert: 'alert', theme: 'theme', widget: 'widget', scene: 'overlay' } as const
    for (const [i, pack] of built.packs.entries()) {
      const source = BUILTINS[i]!
      const { item } = pack
      expect(item.id).toBe(source.id)
      expect(item.id).toMatch(STORE_ID_RE)
      expect(item.id.includes('..')).toBe(false)
      expect(item.kind).toBe(kindMap[source.kind])
      expect(item.title).toBe(source.name)
      expect(item.summary).toBe(source.description)
      expect(item.version).toBe(BUILTIN_PACK_VERSION)
      expect(item.creator_id).toBe(OFFICIAL_CREATOR.id)
      expect(item.license).toBe(BUILTIN_PACK_LICENSE)
      expect(item.sandboxed).toBe(false)
      expect(item.core).toBe(true)
      expect(item.schema_version).toBe(pack.exportedDesign.schema)
      expect(item.abilities).toEqual(
        usesCharacterGraphic(source)
          ? [`design.v${pack.exportedDesign.schema}`, 'character.builtin.v1']
          : [`design.v${pack.exportedDesign.schema}`],
      )
      expect(item.featured).toBe(false)
      expect(item.assets).toEqual([])
      expect(readableStoreVersion(item.min_app_version)).toBe(true)
      expect(item.min_app_version).toBe(minAppVersionForBuiltin(source))
      expect(item.min_app_version).toBe(usesCharacterGraphic(source) ? '4.1.2' : '1.0.0')
      expect(pack.exportedDesign.schema).toBe(usesCharacterGraphic(source) ? 4 : 1)
      expect(pack.packageRelPath).toMatch(PACKAGE_REL_PATH_RE)

      expect(item.tags).toContain(CORE_TAG)
      expect(item.tags.length).toBeLessThanOrEqual(8)
      expect(new Set(item.tags).size).toBe(item.tags.length)
      for (const tag of item.tags) {
        expect(tag).toMatch(STORE_TAG_RE)
      }
      if (source.id === DEFAULT_ALERT_ID) {
        expect(item.tags).toContain('default')
      } else {
        expect(item.tags).not.toContain('default')
      }

      expect(item.preview.palette).toHaveLength(3)
      for (const color of item.preview.palette) {
        expect(isColor(color)).toBe(true)
      }
      expect(item.preview.style).toBe(source.tags.style)
      expect(item.preview.motion).toBe(source.tags.motion)
      expect(item.preview.headline).toBe(source.name)
      expect(Array.from(item.preview.subline).length).toBeLessThanOrEqual(120)
    }
  })

  it('produces valid .ferrodesign archives whose sha256, size, and JSON round-trip accurately', () => {
    for (const pack of built.packs) {
      const { item, archiveBytes, sourceDesign } = pack
      expect(archiveBytes.length).toBeGreaterThan(0)
      expect(archiveBytes.length).toBeLessThanOrEqual(MAX_FERRODESIGN_BYTES)

      expect(item.package.format).toBe(FERRODESIGN_FORMAT)
      expect(item.package.url).toBe(
        `packages/${sourceDesign.id}-${BUILTIN_PACK_VERSION}.ferrodesign`,
      )
      expect(item.package.size).toBe(archiveBytes.length)
      expect(item.package.sha256).toBe(sha256Hex(archiveBytes))

      const entries = parseFerrodesignEntries(archiveBytes)
      expect(Object.keys(entries).sort()).toEqual(['designs/1.json', 'manifest.json'])

      const rawManifest = entries['manifest.json']!
      expect(rawManifest.length).toBeLessThanOrEqual(MAX_FERRODESIGN_JSON_BYTES)
      const manifest = JSON.parse(textDecoder.decode(rawManifest)) as Record<string, unknown>
      expect(manifest['format']).toBe(FERRODESIGN_FORMAT)
      expect(manifest['version']).toBe(FERRODESIGN_VERSION)
      expect(manifest['kind']).toBe(sourceDesign.kind)
      expect(manifest['name']).toBe(sourceDesign.name)
      expect(manifest['designs']).toBe(1)
      expect(manifest['schema_version']).toBe(pack.exportedDesign.schema)
      expect(manifest['abilities']).toEqual(item.abilities)
      expect(manifest['files']).toEqual({})

      const rawDesign = entries['designs/1.json']!
      expect(rawDesign.length).toBeLessThanOrEqual(MAX_FERRODESIGN_JSON_BYTES)
      const parsed = JSON.parse(textDecoder.decode(rawDesign)) as Design

      expect(parsed.id).toBe(sourceDesign.id)
      expect(parsed.built_in).toBe(false)
      expect(parsed.branded).toBe(false)
      expect(parsed.pro).toBe(false)
      expect(parsed.schema).toBe(usesCharacterGraphic(sourceDesign) ? 4 : 1)

      // Passes @ferrocast/api design validator (including isGraphicId checks on the 8 character alerts).
      expect(validateDesign(parsed), sourceDesign.id).toBeNull()
      expect(validateDesign(item.preview.design), `${sourceDesign.id} preview`).toBeNull()

      if (parsed.kind === 'theme') {
        expect(parsed.content.scenes.flatMap((s) => s.layers).some(isBrandLayer)).toBe(false)
        expect(parsed.content.alert_design).toBe(
          sourceDesign.kind === 'theme' ? sourceDesign.content.alert_design : null,
        )
        // preview.design keeps the real built-in brand layer intact for core: true items.
        if (item.preview.design.kind === 'theme' && sourceDesign.kind === 'theme') {
          expect(
            item.preview.design.content.scenes.flatMap((s) => s.layers).some(isBrandLayer),
          ).toBe(sourceDesign.content.scenes.flatMap((s) => s.layers).some(isBrandLayer))
        }
      } else if (parsed.kind === 'scene') {
        expect(parsed.content.layers.some(isBrandLayer)).toBe(false)
      } else if (parsed.kind === 'widget') {
        expect(parsed.content.style.brand).toBeUndefined()
      } else if (parsed.kind === 'alert') {
        for (const group of Object.values(parsed.content.events)) {
          for (const v of group?.variations ?? []) {
            expect(v.look.media.kind).toBe('graphic')
            expect(isGraphicId(v.look.media.graphic)).toBe(true)
          }
        }
      }

      // .ferrodesign stays unbranded for user export; preview.design stays the real built-in.
      const expected = expectedCleanedDesign(sourceDesign)
      expect(parsed).toEqual(expected)
      expect(item.preview.design.built_in).toBe(true)
      expect(item.preview.design.branded).toBe(sourceDesign.branded)
      expect(item.preview.design.origin).toEqual({ type: 'built_in', from: null })
      expect(item.preview.design).toEqual(sourceDesign)
      expect(JSON.parse(JSON.stringify(parsed)) as Design).toEqual(parsed)
    }
  })

  it('round-trips every exported .ferrodesign pack through @ferrocast/api importEntries', async () => {
    for (const pack of built.packs) {
      const { report, saved } = await runImport(pack)
      expect(report.media_files).toBe(0)
      expect(report.designs).toHaveLength(1)
      expect(saved).toHaveLength(1)

      const imported = report.designs[0]!
      expect(validateDesign(imported), pack.id).toBeNull()
      expect(saved[0]).toEqual(imported)
      expect(imported.schema).toBe(pack.exportedDesign.schema)
      if (imported.kind === 'theme') {
        expect(imported.content.alert_design).toBe(DEFAULT_ALERT_ID)
      }
      expect(normalizeImportedToExported(imported, pack.exportedDesign)).toEqual(
        pack.exportedDesign,
      )
      expect(normalizeImportedToExported(imported, pack.exportedDesign)).toEqual(
        expectedCleanedDesign(pack.sourceDesign),
      )
    }
  })

  it('imports every exported .ferrodesign pack end-to-end via DemoEngine and FerroClient.importDesign', async () => {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0, designs: [] })
    const client = new FerroClient({
      base: engine.base,
      token: DEMO_TOKEN,
      fetch: engine.fetch,
      sleep: async () => {},
    })

    try {
      for (const pack of built.packs) {
        const archiveBlob = new Blob([pack.archiveBytes as unknown as BlobPart], {
          type: 'application/zip',
        })
        const report = await client.importDesign(archiveBlob, pack.packageFileName)
        expect(report.media_files).toBe(0)
        expect(report.designs).toHaveLength(1)

        const imported = report.designs[0]!
        expect(validateDesign(imported), pack.id).toBeNull()
        expect(imported.schema).toBe(pack.exportedDesign.schema)
        expect(imported.kind).toBe(pack.sourceDesign.kind)
        expect(imported.name).toBe(pack.sourceDesign.name)
        if (imported.kind === 'theme') {
          expect(imported.content.alert_design).toBe(DEFAULT_ALERT_ID)
        }
        expect(normalizeImportedToExported(imported, pack.exportedDesign)).toEqual(
          pack.exportedDesign,
        )
        expect(normalizeImportedToExported(imported, pack.exportedDesign)).toEqual(
          expectedCleanedDesign(pack.sourceDesign),
        )
      }

      const stored = await client.designs()
      expect(stored).toHaveLength(BUILTINS.length)
    } finally {
      engine.dispose()
    }
  })

  it('writes store-catalog.json and .ferrodesign files via writeBuiltinsExport and CLI', async () => {
    expect(() => writeBuiltinsExport('   ')).toThrow()

    const outDir = mkdtempSync(join(tmpdir(), 'ferrocast-builtins-export-'))
    const cliDir = mkdtempSync(join(tmpdir(), 'ferrocast-builtins-cli-'))
    try {
      const cliPromise = runNodeCli(['--out', cliDir, '--generated-at', '1796700000000'])
      const written = writeBuiltinsExport(outDir, BUILTINS, { generatedAt: 1_796_700_000_000 })
      expect(statSync(join(outDir, 'assets')).isDirectory()).toBe(true)

      const diskCatalog = JSON.parse(
        readFileSync(written.catalogPath, 'utf8'),
      ) as BuiltinsStoreCatalog
      expect(diskCatalog).toEqual(written.catalog)
      expect(diskCatalog.items).toHaveLength(BUILTINS.length)

      for (const pack of written.packs) {
        const diskBytes = new Uint8Array(readFileSync(join(outDir, pack.packageRelPath)))
        expect(diskBytes).toEqual(pack.archiveBytes)
        expect(sha256Hex(diskBytes)).toBe(pack.item.package.sha256)
        expect(diskBytes.length).toBe(pack.item.package.size)
      }

      const cliRun = await cliPromise
      expect(cliRun.status).toBe(0)
      expect(cliRun.stderr).toMatch(/warning/i)
      expect(cliRun.stderr).toContain(String(written.prettyCatalogBytes))
      expect(cliRun.stderr).toContain(String(MAX_CATALOG_BYTES))

      const cliCatalog = JSON.parse(
        readFileSync(join(cliDir, 'store-catalog.json'), 'utf8'),
      ) as BuiltinsStoreCatalog
      expect(cliCatalog).toEqual(written.catalog)
      for (const item of cliCatalog.items) {
        const cliBytes = new Uint8Array(readFileSync(join(cliDir, item.package.url)))
        expect(sha256Hex(cliBytes)).toBe(item.package.sha256)
        expect(cliBytes.length).toBe(item.package.size)
      }
    } finally {
      rmSync(outDir, { recursive: true, force: true })
      rmSync(cliDir, { recursive: true, force: true })
    }
  }, 30_000)

  it('resolves relative --out against cwd unless npm_lifecycle_event is export:builtins', async () => {
    const cwdDir = mkdtempSync(join(tmpdir(), 'ferrocast-cli-cwd-'))
    const initCwdDir = mkdtempSync(join(tmpdir(), 'ferrocast-cli-init-'))
    try {
      const [directRun, npmRun] = await Promise.all([
        runNodeCli(['--out', 'rel-direct', '--generated-at', '1796700000000'], {
          cwd: cwdDir,
          env: { ...process.env, INIT_CWD: initCwdDir, npm_lifecycle_event: 'test' },
        }),
        runNodeCli(['--out', 'rel-lifecycle', '--generated-at', '1796700000000'], {
          cwd: cwdDir,
          env: { ...process.env, INIT_CWD: initCwdDir, npm_lifecycle_event: 'export:builtins' },
        }),
      ])
      expect(directRun.status).toBe(0)
      expect(existsSync(join(cwdDir, 'rel-direct', 'store-catalog.json'))).toBe(true)
      expect(existsSync(join(initCwdDir, 'rel-direct'))).toBe(false)

      expect(npmRun.status).toBe(0)
      expect(existsSync(join(initCwdDir, 'rel-lifecycle', 'store-catalog.json'))).toBe(true)
      expect(existsSync(join(cwdDir, 'rel-lifecycle'))).toBe(false)
    } finally {
      rmSync(cwdDir, { recursive: true, force: true })
      rmSync(initCwdDir, { recursive: true, force: true })
    }
  }, 30_000)

  it('reads alert_events and preview palette from content.platform_events', () => {
    const baseAlert = structuredClone(BUILTINS.find((d) => d.kind === 'alert')!)
    if (baseAlert.kind !== 'alert') throw new Error('expected alert')

    const memberGroup = structuredClone(baseAlert.content.events.member!)
    memberGroup.variations[0]!.look.colors = {
      plate: '#112233',
      highlight: '#445566',
      accent: '#778899',
      text: '#fefefe',
      outline: '#000000',
    }
    const platOnlyAlert: Design = {
      ...baseAlert,
      id: 'builtin.platform-only-alert',
      content: {
        events: {},
        platform_events: {
          youtube: { member: memberGroup },
        },
      },
    }

    expect(extractDesignPalette(platOnlyAlert)).toEqual(['#112233', '#445566', '#778899'])
    const platPack = exportBuiltinPack(platOnlyAlert)
    expect(platPack.item.alert_events).toEqual(['member'])
    expect(platPack.item.preview.palette).toEqual(['#112233', '#445566', '#778899'])

    const mixedAlert: Design = {
      ...baseAlert,
      id: 'builtin.mixed-platform-alert',
      content: {
        events: { follow: structuredClone(baseAlert.content.events.follow!) },
        platform_events: {
          twitch: { follow: structuredClone(baseAlert.content.events.follow!) },
          youtube: { superchat: structuredClone(baseAlert.content.events.superchat!) },
        },
      },
    }
    const mixedPack = exportBuiltinPack(mixedAlert)
    expect(mixedPack.item.alert_events).toEqual(['follow', 'superchat'])
  })

  it('derives min_app_version from requiredDesignSchema (1..5) and rejects invalid inputs', () => {
    const sample = BUILTINS[0]!
    expect(minAppVersionForBuiltin(sample)).toBe('1.0.0')

    const v2Alert = structuredClone(BUILTINS.find((d) => d.kind === 'alert')!)
    if (v2Alert.kind === 'alert') {
      for (const group of Object.values(v2Alert.content.events)) {
        for (const v of group?.variations ?? []) {
          v.look.media = { kind: 'emblem', ref: null }
        }
      }
      v2Alert.content.platform_events = {
        youtube: { member: structuredClone(v2Alert.content.events.member!) },
      }
      expect(minAppVersionForBuiltin(v2Alert)).toBe('4.0.0')
    }

    const v3Label = structuredClone(
      BUILTINS.find((d) => d.kind === 'widget' && d.content.widget === 'label')!,
    )
    if (v3Label.kind === 'widget') {
      v3Label.content.config['text_loop'] = 'float'
      expect(minAppVersionForBuiltin(v3Label)).toBe('4.1.0')
    }

    const charAlert = BUILTINS.find((d) => d.id === DEFAULT_ALERT_ID)!
    expect(minAppVersionForBuiltin(charAlert)).toBe('4.1.2')

    const v5Alert = structuredClone(BUILTINS.find((d) => d.kind === 'alert')!)
    if (v5Alert.kind === 'alert') {
      v5Alert.content.events.follow!.variations[0]!.look.text_width = 'wide'
      expect(minAppVersionForBuiltin(v5Alert)).toBe('4.2.0')
      const v5Exported = exportBuiltinPack(v5Alert)
      expect(v5Exported.item.schema_version).toBe(5)
      expect(v5Exported.item.abilities).toEqual(['design.v5', 'character.builtin.v1'])

      v5Alert.content.events.follow!.variations[0]!.look.shadow_style = {
        ...DEFAULT_READABLE_SHADOW,
      }
      expect(minAppVersionForBuiltin(v5Alert)).toBe('4.3.0')
      const v6Exported = exportBuiltinPack(v5Alert)
      expect(v6Exported.item.schema_version).toBe(6)
      expect(v6Exported.item.abilities).toEqual(['design.v6', 'character.builtin.v1'])
    }
    expect(abilitiesForBuiltin(sample, 1)).toEqual(['design.v1'])

    const badGraphicAlert = structuredClone(BUILTINS.find((d) => d.kind === 'alert')!)
    if (badGraphicAlert.kind === 'alert') {
      const follow = badGraphicAlert.content.events.follow!
      follow.variations[0]!.look.media.graphic = 'not-a-character' as GraphicId
      expect(() => exportBuiltinPack(badGraphicAlert)).toThrow(/character/i)
    }

    expect(() => buildBuiltinsCatalogExport([sample, sample])).toThrow(/duplicate/)
    expect(() => buildBuiltinsCatalogExport([sample], { generatedAt: -1 })).toThrow(/generated_at/)
    expect(() => buildBuiltinsCatalogExport([sample], { creatorId: 'another-creator' })).toThrow(
      /creator/,
    )

    const emptyBioCreator = {
      ...OFFICIAL_CREATOR,
      id: 'custom-studio',
      handle: '@customstudio',
      bio: '',
    }
    const customCatalog = buildBuiltinsCatalogExport([sample], {
      creator: emptyBioCreator,
      generatedAt: 1_796_700_000_000,
    })
    expect(customCatalog.catalog.creators).toEqual([emptyBioCreator])
    expect(customCatalog.catalog.items[0]?.creator_id).toBe('custom-studio')

    expect(() =>
      buildBuiltinsCatalogExport([sample], {
        creator: { ...OFFICIAL_CREATOR, bio: 'a'.repeat(281) },
      }),
    ).toThrow(/creator\.bio/)
    expect(() =>
      buildBuiltinsCatalogExport([sample], {
        creator: { ...OFFICIAL_CREATOR, bio: '<b>bad</b>' },
      }),
    ).toThrow(/creator\.bio/)
    for (const badLink of [
      'http://example.com',
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://user:pass@github.com/x',
      '',
      `https://example.com/${'a'.repeat(230)}`,
      'https://example.com/\u0085',
    ]) {
      expect(
        () =>
          buildBuiltinsCatalogExport([sample], {
            creator: { ...OFFICIAL_CREATOR, links: { website: badLink } },
          }),
        badLink,
      ).toThrow(/links\.website/)
    }

    expect(exportBuiltinPack(sample, { version: '1.0.0-rc.1' }).item.version).toBe('1.0.0-rc.1')
    expect(() => exportBuiltinPack(sample, { version: 'not-a-version' })).toThrow(/version/)
    expect(() => exportBuiltinPack(sample, { version: '1.0.0+build1' })).toThrow(/version/)
    expect(() => exportBuiltinPack(sample, { version: `1.0.${'0'.repeat(29)}` })).toThrow(/version/)
    expect(validatePackageRelPath('packages/builtin.forge-1.0.0.ferrodesign')).toBe(
      'packages/builtin.forge-1.0.0.ferrodesign',
    )
    for (const badPath of [
      '',
      '/packages/a.ferrodesign',
      '../escape.ferrodesign',
      'packages/./a.ferrodesign',
      'packages//a.ferrodesign',
      'packages/a+b.ferrodesign',
      'packages/a b.ferrodesign',
      'packages\\a.ferrodesign',
    ]) {
      expect(() => validatePackageRelPath(badPath), badPath).toThrow(/package path/)
    }
    expect(() => exportBuiltinPack({ ...sample, id: 'bad..id' })).toThrow(/id/)
    expect(() => exportBuiltinPack({ ...sample, name: '<script>evil</script>' })).toThrow(
      /disallowed/,
    )
    expect(() => exportBuiltinPack({ ...sample, name: 'Bad\u0085Name' })).toThrow(/disallowed/)
    expect(() => exportBuiltinPack({ ...sample, description: 'Bad\u009fDesc' })).toThrow(
      /disallowed/,
    )

    const missingOutDir = join(tmpdir(), `ferrocast-no-mkdir-${process.pid}-${Date.now()}`)
    try {
      expect(() => writeBuiltinsExport(missingOutDir, [{ ...sample, id: 'bad..id' }])).toThrow()
      expect(existsSync(missingOutDir)).toBe(false)
    } finally {
      rmSync(missingOutDir, { recursive: true, force: true })
    }

    const helpOut = execFileSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' })
    expect(helpOut).toContain('Usage: node tools/export-builtins.mjs')
    expect(() => execFileSync(process.execPath, [CLI_PATH, '   '], { stdio: 'pipe' })).toThrow()
    expect(() =>
      execFileSync(process.execPath, [CLI_PATH, '--unknown-flag'], { stdio: 'pipe' }),
    ).toThrow()
    expect(() =>
      execFileSync(process.execPath, [CLI_PATH, '--generated-at', 'abc'], { stdio: 'pipe' }),
    ).toThrow()
  })
})
