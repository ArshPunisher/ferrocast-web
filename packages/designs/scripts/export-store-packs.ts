import { realpathSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ALL_STORE_PACKS,
  RELEASE_STORE_PACKS,
  PREVIEW_SCENES,
  STORE_PACK_VERSION,
  storePackVersion,
  buildAllStorePackExports,
  buildStorePackExport,
  getPackPreviewScenes,
  writeStorePackExports,
  type PreviewSceneKey,
  type PreviewSceneTarget,
  type StorePackDesignSummary,
  type StorePackExport,
  type StorePackKind,
  type StorePackMetadata,
  type StorePackSource,
  type WrittenStoreExport,
} from '../src/store-packs/export'

export {
  ALL_STORE_PACKS,
  RELEASE_STORE_PACKS,
  PREVIEW_SCENES,
  STORE_PACK_VERSION,
  storePackVersion,
  buildAllStorePackExports,
  buildStorePackExport,
  getPackPreviewScenes,
  writeStorePackExports,
  type PreviewSceneKey,
  type PreviewSceneTarget,
  type StorePackDesignSummary,
  type StorePackExport,
  type StorePackKind,
  type StorePackMetadata,
  type StorePackSource,
  type WrittenStoreExport,
}

function parseOutputDirArg(argv: readonly string[]): string {
  const args = argv[0] === '--' ? argv.slice(1) : [...argv]
  if (args.includes('--help') || args.includes('-h')) {
    console.log(
      [
        'Usage: pnpm --filter @ferrocast/designs export:store <output-dir>',
        '',
        'Writes every Community Store pack into:',
        '  <output-dir>/packages/<id>-<version>.ferrodesign',
        '  <output-dir>/metadata/<id>.json',
        '  <output-dir>/preview-scenes.json',
      ].join('\n'),
    )
    process.exit(0)
  }

  const positionals = args.filter((arg) => !arg.startsWith('-'))
  const unknownFlags = args.filter((arg) => arg.startsWith('-'))
  if (unknownFlags.length > 0) {
    throw new Error(`Unknown flag(s): ${unknownFlags.join(', ')}`)
  }
  if (positionals.length !== 1 || !positionals[0]) {
    throw new Error(
      'Expected exactly one <output-dir> argument. Usage: pnpm --filter @ferrocast/designs export:store <output-dir>',
    )
  }

  const rawDir = positionals[0]
  const baseCwd = process.env['INIT_CWD'] || process.cwd()
  return isAbsolute(rawDir) ? rawDir : resolve(baseCwd, rawDir)
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9._:/-]+$/.test(value)) return value
  return `'${value.replace(/'/g, "'\\''")}'`
}

function formatStoreAddCommand(item: StorePackExport, outputDir: string): string {
  const { metadata } = item
  const args = [
    'python3',
    'tools/store-add.py',
    'add',
    shellQuote(`${outputDir}/${item.packageRelPath}`),
    '--id',
    shellQuote(metadata.id),
    '--title',
    shellQuote(metadata.name),
    '--summary',
    shellQuote(metadata.description),
    '--version',
    shellQuote(metadata.version),
    ...(metadata.min_app_version
      ? ['--min-app-version', shellQuote(metadata.min_app_version)]
      : []),
    '--kind',
    shellQuote(metadata.kind),
    '--tags',
    ...metadata.tags.map(shellQuote),
    '--style',
    shellQuote(metadata.preview.style),
    '--motion',
    shellQuote(metadata.preview.motion),
    '--palette',
    ...metadata.preview.palette.map(shellQuote),
  ]
  return args.join(' ')
}

export function runCli(argv: readonly string[] = process.argv.slice(2)): WrittenStoreExport {
  const outputDir = parseOutputDirArg(argv)
  const result = writeStorePackExports(outputDir, RELEASE_STORE_PACKS)

  console.log(`Exported ${result.packs.length} store pack(s) to ${result.outputDir}:`)
  for (const item of result.packs) {
    const { metadata } = item
    console.log(
      `  - ${metadata.id} (${metadata.kind}, ${metadata.designs.length} design(s), ${metadata.package.size} B, sha256=${metadata.package.sha256.slice(0, 12)}…)`,
    )
    console.log(`      package:  ${item.packageRelPath}`)
    console.log(`      metadata: ${item.metadataRelPath}`)
    console.log(`      add cmd:  ${formatStoreAddCommand(item, result.outputDir)}`)
  }
  const totalPreviews = result.packs.reduce((sum, item) => sum + item.previewScenes.length, 0)
  console.log(
    `Preview targets (${totalPreviews} scene(s) across ${result.packs.length} pack(s)): ${result.previewScenesPath}`,
  )
  return result
}

function isMainEntry(): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(entry))
  } catch {
    return false
  }
}

if (isMainEntry()) {
  try {
    runCli(process.argv.slice(2))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`export:store failed: ${message}`)
    process.exitCode = 1
  }
}
