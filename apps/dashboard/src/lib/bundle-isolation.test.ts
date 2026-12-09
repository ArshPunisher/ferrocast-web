// @vitest-environment node
// Verifies the dashboard Vite build keeps @ferrocast/designs (`BUILTINS`) and DemoEngine strictly
// inside lazy dynamic chunks imported only by `demo()` in `boot.ts`, never bundled or preloaded
// into non-demo client chunks.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const dashboardRoot = fileURLToPath(new URL('../..', import.meta.url))
const tempDirs: string[] = []

function makeOutDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function collectStaticHtmlRefs(html: string): Set<string> {
  const refs = new Set<string>()
  for (const m of html.matchAll(/(?:src|href)="\/app\/assets\/([^"]+\.js)"/g)) {
    if (m[1]) refs.add(m[1])
  }
  return refs
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('dashboard Vite build bundle isolation', () => {
  it('keeps BUILTINS only in the lazy demo() chunk and out of all non-demo bundles', () => {
    const outDir = makeOutDir('ferrocast-dashboard-build-')
    execFileSync('pnpm', ['exec', 'vite', 'build', '--outDir', outDir, '--logLevel', 'silent'], {
      cwd: dashboardRoot,
      stdio: 'pipe',
    })

    const indexHtml = readFileSync(join(outDir, 'index.html'), 'utf8')
    const guestHtml = readFileSync(join(outDir, 'guest.html'), 'utf8')
    const preloaded = new Set([
      ...collectStaticHtmlRefs(indexHtml),
      ...collectStaticHtmlRefs(guestHtml),
    ])

    const assetsDir = join(outDir, 'assets')
    const jsFiles = readdirSync(assetsDir).filter((f) => f.endsWith('.js'))

    // Demo mode keeps the bundled BUILTINS chunk (`import('@ferrocast/designs')` inside demo()).
    const demoDesignsChunks = jsFiles.filter((f) => {
      const text = readFileSync(join(assetsDir, f), 'utf8')
      return (
        text.includes('Lo-fi loft') &&
        text.includes('Diwali lights') &&
        text.includes('Sparky cheers')
      )
    })
    expect(demoDesignsChunks).toHaveLength(1)
    const builtinsChunk = demoDesignsChunks[0]!
    expect(preloaded.has(builtinsChunk)).toBe(false)

    // No non-demo chunk statically imports or preloads the BUILTINS chunk or demo engine chunk.
    const demoEngineChunks = jsFiles.filter((f) => f.startsWith('demo-'))
    expect(demoEngineChunks.length).toBeGreaterThanOrEqual(1)
    for (const demoChunk of demoEngineChunks) {
      expect(preloaded.has(demoChunk)).toBe(false)
    }

    const nonDemoJs = jsFiles.filter((f) => f !== builtinsChunk && !demoEngineChunks.includes(f))
    expect(nonDemoJs.length).toBeGreaterThan(10)

    for (const f of nonDemoJs) {
      const text = readFileSync(join(assetsDir, f), 'utf8')
      // Static imports (`from"./<builtinsChunk>"`) would drag BUILTINS into production load.
      expect(text, `${f} must not statically import ${builtinsChunk}`).not.toMatch(
        new RegExp(`from\\s*["']\\./${builtinsChunk.replace(/\./g, '\\.')}["']`),
      )
      for (const marker of [
        'Lo-fi loft',
        'Obsidian plates',
        'Diwali lights',
        'Sakura bloom',
        'Synthwave drive',
        'Sparky cheers',
        'Spark buddy',
      ]) {
        expect(text, `${f} must not bundle built-in design "${marker}"`).not.toContain(marker)
      }
      // Only the small themes-library pill/featured lookup chunk holds built-in ID strings;
      // stage/editor/onboarding/overlay chunks contain neither built-in theme IDs nor designs.
      const isThemesLibraryMetadata = text.includes('Most used') && text.includes('Just chatting')
      if (!isThemesLibraryMetadata) {
        expect(text, `${f} must not reference builtin.forge`).not.toContain('builtin.forge')
        expect(text, `${f} must not reference builtin.lofi-loft`).not.toContain('builtin.lofi-loft')
      }
    }
  }, 45_000)
})
