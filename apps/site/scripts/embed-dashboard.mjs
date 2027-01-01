// Puts the web dashboard at /app on the website (one Cloudflare Pages project, plan §9).
// Runs after `astro build`: builds the dashboard if the root build hasn't, copies it into
// dist/app, and adds the config script that tells it where Ferrocast's server is (the API
// host, through the server's Cloudflare Tunnel). FC_API_ORIGIN overrides it for testing.
import { execSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(site, '../..')

const SANDBOX_HTML =
  '<!doctype html><meta charset="utf-8">' +
  '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;display:flex;align-items:center;justify-content:center}#fc-custom-root{width:100%;height:100%;display:flex;align-items:center;justify-content:center;position:relative}</style>' +
  '<style id="fc-custom-style"></style><div id="fc-custom-root" role="status" aria-live="polite"></div>' +
  '<script src="/app/alert-sandbox-bootstrap.js"></script>\n'

export function writeHostedAlertSandbox(outDir, repoRoot = root) {
  const bootstrapSrc = join(repoRoot, 'apps/overlays/src/widgets/alert-sandbox-bootstrap.js')
  writeFileSync(join(outDir, 'alert-sandbox-bootstrap.js'), readFileSync(bootstrapSrc, 'utf8'))
  writeFileSync(join(outDir, 'alert-sandbox.html'), SANDBOX_HTML)
}

export function injectRemoteConfig(htmlPath, tag) {
  const html = readFileSync(htmlPath, 'utf8')
  const at = html.search(/<head[^>]*>/i)
  if (at < 0) throw new Error(`embed-dashboard: ${htmlPath} has no <head>`)
  const end = html.indexOf('>', at) + 1
  writeFileSync(htmlPath, html.slice(0, end) + tag + html.slice(end))
}

export function embedDashboard() {
  const built = join(root, 'dist/dashboard')
  const out = join(site, 'dist/app')
  const api = (process.env.FC_API_ORIGIN ?? 'https://api.clearcraftlabs.com').replace(/\/+$/, '')

  if (!/^https:\/\/[a-z0-9.-]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api)) {
    throw new Error(`FC_API_ORIGIN must be an https origin, got "${api}"`)
  }
  if (!existsSync(join(built, 'index.html'))) {
    console.log('embed-dashboard: building the dashboard first')
    execSync('pnpm --filter @ferrocast/dashboard build', { cwd: root, stdio: 'inherit' })
  }

  rmSync(out, { recursive: true, force: true })
  cpSync(built, out, { recursive: true })

  // The same config the server used to add: the dashboard and standalone producer page read it
  // before starting, so calls go to the relay API host instead of the static Pages origin.
  const config = 'ferrocast-remote.js'
  writeFileSync(
    join(out, config),
    `window.__FERROCAST__ = Object.freeze({ api: ${JSON.stringify(`${api}/r`)}, remote: true });\n`,
  )
  const tag = `<script src="/app/${config}"></script>`
  injectRemoteConfig(join(out, 'index.html'), tag)
  const producer = join(out, 'producer.html')
  if (existsSync(producer)) injectRemoteConfig(producer, tag)
  writeHostedAlertSandbox(out, root)
  console.log(`embed-dashboard: /app ready, server ${api}`)
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  embedDashboard()
}
