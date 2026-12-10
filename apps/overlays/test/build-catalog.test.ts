// @vitest-environment node
// Verifies the overlays Vite build emits only `designs/default-alert.json` (~9.5 KB Sparky peeks)
// by default, supports `FERROCAST_LEGACY_CATALOG=1` for transition builds, and keeps the full
// `BUILTINS` catalog split out of non-demo bundles into the dynamic `?demo` chunk only.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { validateDesign } from '@ferrocast/api'
import { BUILTINS } from '@ferrocast/designs'

const overlaysRoot = fileURLToPath(new URL('..', import.meta.url))
const tempDirs: string[] = []

function makeOutDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function runOverlaysBuild(outDir: string, extraEnv?: Record<string, string | undefined>): void {
  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env.FERROCAST_LEGACY_CATALOG
  if (extraEnv) {
    for (const [k, v] of Object.entries(extraEnv)) {
      if (v === undefined) delete env[k]
      else env[k] = v
    }
  }
  execFileSync(
    'pnpm',
    [
      'exec',
      'vite',
      'build',
      '--configLoader',
      'runner',
      '--outDir',
      outDir,
      '--logLevel',
      'silent',
    ],
    { cwd: overlaysRoot, env, stdio: 'pipe' },
  )
}

function collectStaticEntryChunks(html: string, assetsDir: string): Set<string> {
  const visited = new Set<string>()
  const queue: string[] = []
  for (const m of html.matchAll(/(?:src|href)="\.\/assets\/([^"]+\.js)"/g)) {
    if (m[1]) queue.push(m[1])
  }
  while (queue.length > 0) {
    const file = queue.pop()!
    if (visited.has(file)) continue
    visited.add(file)
    const code = readFileSync(join(assetsDir, file), 'utf8')
    for (const m of code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) {
      if (m[1] && !visited.has(m[1])) queue.push(m[1])
    }
  }
  return visited
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('overlays Vite build catalog and bundle isolation', () => {
  it('emits only designs/default-alert.json (~10 KB) and excludes BUILTINS from non-demo JS bundles', () => {
    const outDir = makeOutDir('ferrocast-overlays-default-')
    runOverlaysBuild(outDir)

    const designsDir = join(outDir, 'designs')
    const designFiles = readdirSync(designsDir).sort()
    expect(designFiles).toEqual(['default-alert.json'])
    expect(existsSync(join(designsDir, 'catalog.json'))).toBe(false)

    const defaultAlertPath = join(designsDir, 'default-alert.json')
    const bytes = statSync(defaultAlertPath).size
    expect(bytes).toBeGreaterThan(2_000)
    expect(bytes).toBeLessThan(20_000)

    const parsed = JSON.parse(readFileSync(defaultAlertPath, 'utf8')) as {
      format: string
      version: number
      designs: { id: string }[]
    }
    expect(parsed.format).toBe('ferrocast-designs')
    expect(parsed.version).toBe(1)
    expect(parsed.designs).toHaveLength(1)
    expect(parsed.designs[0]?.id).toBe('builtin.sparky-peeks')
    expect(validateDesign(parsed.designs[0] as never)).toBeNull()

    const html = readFileSync(join(outDir, 'index.html'), 'utf8')
    const assetsDir = join(outDir, 'assets')
    const jsFiles = readdirSync(assetsDir).filter((f) => f.endsWith('.js'))
    const staticChunks = collectStaticEntryChunks(html, assetsDir)

    // Demo mode keeps BUILTINS and DemoEngine in lazy dynamic chunks not preloaded in index.html.
    const demoDesignsChunks = jsFiles.filter((f) => {
      const text = readFileSync(join(assetsDir, f), 'utf8')
      return text.includes('Lo-fi loft') && text.includes('Sparky cheers')
    })
    expect(demoDesignsChunks.length).toBeGreaterThanOrEqual(1)
    for (const chunk of demoDesignsChunks) {
      expect(staticChunks.has(chunk), `${chunk} must not be statically loaded`).toBe(false)
      expect(html).not.toContain(chunk)
    }

    const nonDemoJs = jsFiles.filter(
      (f) => !demoDesignsChunks.includes(f) && !f.startsWith('demo-'),
    )
    expect(nonDemoJs.length).toBeGreaterThanOrEqual(1)
    for (const f of nonDemoJs) {
      const text = readFileSync(resolve(assetsDir, f), 'utf8')
      expect(text, `${f} must not contain builtin.forge`).not.toContain('builtin.forge')
      expect(text, `${f} must not contain builtin.lofi-loft`).not.toContain('builtin.lofi-loft')
      expect(text, `${f} must not bundle Lo-fi loft`).not.toContain('Lo-fi loft')
      expect(text, `${f} must not bundle Obsidian plates`).not.toContain('Obsidian plates')
      expect(text, `${f} must not bundle Sparky cheers`).not.toContain('Sparky cheers')
    }
  }, 30_000)

  it('still emits designs/catalog.json alongside default-alert.json when FERROCAST_LEGACY_CATALOG=1', () => {
    const outDir = makeOutDir('ferrocast-overlays-legacy-')
    runOverlaysBuild(outDir, { FERROCAST_LEGACY_CATALOG: '1' })

    const designsDir = join(outDir, 'designs')
    expect(readdirSync(designsDir).sort()).toEqual(['catalog.json', 'default-alert.json'])

    const catalog = JSON.parse(readFileSync(join(designsDir, 'catalog.json'), 'utf8')) as {
      format: string
      version: number
      designs: { id: string }[]
    }
    expect(catalog.format).toBe('ferrocast-designs')
    expect(catalog.version).toBe(1)
    expect(catalog.designs).toHaveLength(BUILTINS.length)
  }, 30_000)
})
