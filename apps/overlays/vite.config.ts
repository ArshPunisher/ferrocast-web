import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { defaultAlertCatalog } from '@ferrocast/designs/default-alert'

// Load full catalog during top-level config evaluation while Vite's ModuleRunner is open.
const legacyCatalog =
  process.env.FERROCAST_LEGACY_CATALOG === '1' ? (await import('@ferrocast/designs')).catalog : null

/**
 * Writes the shipped fallback alert design (`designs/default-alert.json`) next to the overlay page
 * so the engine starts cleanly offline with Sparky peeks while full built-ins come from the cloud
 * store catalog.
 *
 * Set `FERROCAST_LEGACY_CATALOG=1` during rollout to also emit the legacy `designs/catalog.json`.
 */
function designCatalog(): Plugin {
  return {
    name: 'ferrocast-design-catalog',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'designs/default-alert.json',
        source: JSON.stringify(defaultAlertCatalog()),
      })
      if (legacyCatalog) {
        this.emitFile({
          type: 'asset',
          fileName: 'designs/catalog.json',
          source: JSON.stringify(legacyCatalog()),
        })
      }
    },
  }
}

/**
 * Development only: serves the media a store pack bundles (`packages/designs/store-media/
 * <pack>/<sha256>.<ext>`) at `/store-media/<sha256>`, with byte ranges so videos play.
 */
function storeMedia(): Plugin {
  const dir = fileURLToPath(new URL('../../packages/designs/store-media/', import.meta.url))
  const MIME: Record<string, string> = {
    webm: 'video/webm',
    mp4: 'video/mp4',
    jpg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  }
  const find = (sha: string): string | null => {
    if (!existsSync(dir)) return null
    for (const pack of readdirSync(dir)) {
      for (const f of readdirSync(join(dir, pack)))
        if (f.startsWith(`${sha}.`)) return join(dir, pack, f)
    }
    return null
  }
  return {
    name: 'ferrocast-store-media',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/store-media', (req, res, next) => {
        const sha = (req.url ?? '').replace(/^\//, '').split('?')[0] ?? ''
        const file = /^[0-9a-f]{64}$/.test(sha) ? find(sha) : null
        if (!file) return next()
        const size = statSync(file).size
        const type = MIME[file.split('.').pop() ?? ''] ?? 'application/octet-stream'
        const range = req.headers.range
        const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null
        if (m && (m[1] || m[2])) {
          // `bytes=-N` is the last N bytes; `bytes=A-` and `bytes=A-B` are from A.
          const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
          const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
          if (start >= size || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${size}` })
            res.end()
            return
          }
          res.writeHead(206, {
            'Content-Type': type,
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
          })
          createReadStream(file, { start, end }).pipe(res)
        } else {
          res.writeHead(200, {
            'Content-Type': type,
            'Content-Length': size,
            'Accept-Ranges': 'bytes',
          })
          createReadStream(file).pipe(res)
        }
      })
    },
  }
}

// The page is served by the engine under /o/<token>/, so every asset path is relative.
// OBS's browser source is Chromium (CEF); Linux builds can lag a few versions behind.
export default defineConfig({
  base: './',
  plugins: [designCatalog(), storeMedia()],
  clearScreen: false,
  server: { port: 5290, strictPort: true },
  preview: { port: 5291, strictPort: true },
  build: {
    outDir: '../../dist/overlays',
    emptyOutDir: true,
    target: ['safari15', 'chrome103'],
    sourcemap: false,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
})
