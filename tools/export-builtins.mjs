import { realpathSync } from 'node:fs'
import { register } from 'node:module'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_OUT_DIR = resolve(REPO_ROOT, 'tools/out')

function printHelp() {
  console.log(
    [
      'Usage: node tools/export-builtins.mjs [output-dir] [--out <dir>] [--generated-at <ms>]',
      '',
      'Exports every built-in design from packages/designs/src/registry.ts into store packs:',
      '  <output-dir>/store-catalog.json',
      '  <output-dir>/packages/<id>-<version>.ferrodesign',
      '',
      `Defaults to ${DEFAULT_OUT_DIR} when <output-dir> is omitted.`,
    ].join('\n'),
  )
}

export function parseCliArgs(argv) {
  const args = argv[0] === '--' ? argv.slice(1) : [...argv]
  if (args.includes('--help') || args.includes('-h')) {
    return { help: true, outputDir: DEFAULT_OUT_DIR }
  }

  let outArg = null
  let generatedAt = undefined

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--out') {
      const next = args[++i]
      if (next === undefined || next.trim().length === 0 || next.startsWith('-')) {
        throw new Error('--out requires a directory path')
      }
      if (outArg !== null) {
        throw new Error('output directory given more than once')
      }
      outArg = next
    } else if (arg === '--generated-at') {
      const raw = args[++i]
      if (!raw || !/^\d+$/.test(raw)) {
        throw new Error('--generated-at requires a non-negative integer timestamp in ms')
      }
      const parsed = Number(raw)
      if (!Number.isSafeInteger(parsed)) {
        throw new Error(`--generated-at "${raw}" is not a safe integer`)
      }
      generatedAt = parsed
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown flag: ${arg}`)
    } else {
      if (arg.trim().length === 0) {
        throw new Error('output directory path cannot be empty')
      }
      if (outArg !== null) {
        throw new Error(`unexpected extra argument: ${arg}`)
      }
      outArg = arg
    }
  }

  const baseCwd =
    process.env['npm_lifecycle_event'] === 'export:builtins' && process.env['INIT_CWD']
      ? process.env['INIT_CWD']
      : process.cwd()
  const outputDir =
    outArg !== null ? (isAbsolute(outArg) ? outArg : resolve(baseCwd, outArg)) : DEFAULT_OUT_DIR

  return { help: false, outputDir, generatedAt }
}

let tsHookRegistered = false
function ensureTsLoader() {
  if (tsHookRegistered || '__vitest_worker__' in globalThis) return
  register(new URL('../packages/designs/scripts/ts-hooks.mjs', import.meta.url))
  tsHookRegistered = true
}

export async function runCli(argv = process.argv.slice(2)) {
  const parsed = parseCliArgs(argv)
  if (parsed.help) {
    printHelp()
    return null
  }

  ensureTsLoader()
  const { MAX_CATALOG_BYTES, writeBuiltinsExport } =
    await import('../packages/designs/src/builtins-export.ts')
  const result = writeBuiltinsExport(
    parsed.outputDir,
    undefined,
    parsed.generatedAt !== undefined ? { generatedAt: parsed.generatedAt } : {},
  )

  const counts = new Map()
  for (const item of result.catalog.items) {
    counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1)
  }
  const breakdown = [...counts.entries()].map(([k, n]) => `${n} ${k}`).join(', ')

  console.log(
    `Exported ${result.packs.length} core built-in pack(s) (${breakdown}) to ${result.outputDir}`,
  )
  console.log(`Catalog: ${result.catalogPath} (${result.catalogBytes} bytes)`)
  console.log(`Packages: ${resolve(result.outputDir, 'packages')}`)
  if (result.prettyCatalogBytes > MAX_CATALOG_BYTES) {
    const prettyMb = (result.prettyCatalogBytes / 1_000_000).toFixed(2)
    console.warn(
      `Warning: pretty-printed store-catalog.json (indent=2, as written by ferrocast-store/tools/store-add.py) is ${result.prettyCatalogBytes} bytes (~${prettyMb} MB), exceeding the ${MAX_CATALOG_BYTES}-byte (2 MiB) store catalog limit (compact JSON is ${result.catalogBytes} bytes).`,
    )
  }
  return result
}

function isMainEntry() {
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
    await runCli(process.argv.slice(2))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`export:builtins failed: ${message}`)
    process.exitCode = 1
  }
}
