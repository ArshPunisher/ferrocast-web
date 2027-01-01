import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { connect, pairRemote } from './boot'

const repoRoot = resolve(process.cwd(), '../..')

function parseHeadersBlocks(raw: string): Map<string, string[]> {
  const blocks = new Map<string, string[]>()
  let cur: string | null = null
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      cur = line.trim()
      blocks.set(cur, [])
    } else if (cur) {
      blocks.get(cur)!.push(line.trim())
    }
  }
  return blocks
}

describe('hosted web dashboard sandbox (/app/alert-sandbox)', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    delete window.__FERROCAST__
    delete document.documentElement.dataset.fcSandbox
    localStorage.clear()
    sessionStorage.clear()
    while (tempDirs.length > 0) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true })
    }
  })

  it('sets dataset.fcSandbox to /app/alert-sandbox in remoteConnect for remote and cloud modes', async () => {
    const api = 'https://api.clearcraftlabs.com/r'
    window.__FERROCAST__ = { api, remote: true }
    localStorage.setItem('fc-remote', JSON.stringify({ api, token: 'dev-tok' }))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/v1/account')) {
          return new Response(JSON.stringify({ state: 'signed_in', account: { id: 'a1' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        if (url.endsWith('/c/v1/cloud')) {
          return new Response(JSON.stringify({ ok: false }), { status: 404 })
        }
        if (url.endsWith('/r/v1/me')) {
          return new Response(
            JSON.stringify({
              role: 'owner',
              name: 'Phone',
              pc_online: true,
              cloud: false,
              cloud_paused: false,
              cloud_moderation: {},
              history: true,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/r/v1/ticket')) {
          return new Response(JSON.stringify({ ticket: 't1', expires_in: 300 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
      }),
    )

    const remoteConn = await connect()
    expect(remoteConn).toMatchObject({ mode: 'remote' })
    expect(document.documentElement.dataset.fcSandbox).toBe('/app/alert-sandbox')

    delete document.documentElement.dataset.fcSandbox
    localStorage.setItem('fc-web-choice', 'cloud')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/v1/account')) {
          return new Response(JSON.stringify({ state: 'signed_in', account: { id: 'a1' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        if (url.endsWith('/c/v1/cloud')) {
          return new Response(
            JSON.stringify({ enabled: true, state: 'online', channels: [], limits: {} }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
      }),
    )

    const cloudConn = await connect()
    expect(cloudConn).toMatchObject({ mode: 'cloud' })
    expect(document.documentElement.dataset.fcSandbox).toBe('/app/alert-sandbox')
  })

  it('opens the PC after pairing even when cloud mode was picked before', async () => {
    // Seen 26 Dec 2026: a phone that once chose cloud mode paired a PC and still landed in cloud mode.
    const api = 'https://api.clearcraftlabs.com/r'
    window.__FERROCAST__ = { api, remote: true }
    localStorage.setItem('fc-web-choice', 'cloud')
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        const json = (body: unknown) =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        if (url.endsWith('/r/v1/pair'))
          return json({
            token: 'fcr_dv1.s',
            device_id: 'dv1',
            role: 'owner',
            name: 'Phone',
            expires_at: 1,
          })
        if (url.endsWith('/v1/account')) return json({ state: 'signed_in', account: { id: 'a1' } })
        if (url.endsWith('/c/v1/cloud'))
          return json({ enabled: true, state: 'online', channels: [], limits: {} })
        if (url.endsWith('/r/v1/me'))
          return json({
            role: 'owner',
            name: 'Phone',
            pc_online: true,
            cloud: false,
            cloud_paused: false,
            cloud_moderation: {},
            history: true,
          })
        if (url.endsWith('/r/v1/ticket')) return json({ ticket: 't1', expires_in: 300 })
        return json({})
      }),
    )

    await pairRemote(api, 'ABCD1234')
    expect(await connect()).toMatchObject({ mode: 'remote' })
  })

  it('configures _headers and embed-dashboard.mjs for a strict static /app/alert-sandbox', async () => {
    const headersText = readFileSync(join(repoRoot, 'apps/site/public/_headers'), 'utf8')
    const blocks = parseHeadersBlocks(headersText)
    const appRules = blocks.get('/app/*') ?? []
    const appCsp = appRules.find((l) => l.startsWith('Content-Security-Policy:')) ?? ''
    expect(appCsp).toContain("frame-src 'self'")
    expect(appCsp).not.toContain("frame-src 'none'")

    for (const route of ['/app/alert-sandbox', '/app/alert-sandbox.html']) {
      const rules = blocks.get(route) ?? []
      expect(rules, route).toContain('! X-Frame-Options')
      expect(rules, route).toContain('! Content-Security-Policy')
      const csp = rules.find((l) => l.startsWith('Content-Security-Policy:')) ?? ''
      expect(csp, route).toContain("default-src 'none'")
      expect(csp, route).toContain("script-src 'self'")
      expect(csp, route).toContain("style-src 'unsafe-inline'")
      expect(csp, route).toContain("connect-src 'none'")
      expect(csp, route).toContain("form-action 'none'")
      expect(csp, route).toContain("base-uri 'none'")
      expect(csp, route).toContain("frame-ancestors 'self'")
      expect(csp, route).toContain('sandbox allow-scripts')
      expect(csp, route).toContain('https://static-cdn.jtvnw.net')
      expect(csp, route).toContain('https://fonts.gstatic.com')
    }

    const dir = mkdtempSync(join(tmpdir(), 'ferrocast-hosted-sandbox-'))
    tempDirs.push(dir)
    const { writeHostedAlertSandbox } = await import(
      /* @vite-ignore */ join(repoRoot, 'apps/site/scripts/embed-dashboard.mjs')
    )
    writeHostedAlertSandbox(dir, repoRoot)

    const htmlPath = join(dir, 'alert-sandbox.html')
    const jsPath = join(dir, 'alert-sandbox-bootstrap.js')
    expect(existsSync(htmlPath)).toBe(true)
    expect(existsSync(jsPath)).toBe(true)

    const html = readFileSync(htmlPath, 'utf8')
    expect(html).toContain('id="fc-custom-style"')
    expect(html).toContain('id="fc-custom-root"')
    expect(html).toContain('<script src="/app/alert-sandbox-bootstrap.js"></script>')
    expect(html.match(/<script\b/gi)).toHaveLength(1)

    const expectedJs = readFileSync(
      join(repoRoot, 'apps/overlays/src/widgets/alert-sandbox-bootstrap.js'),
      'utf8',
    )
    expect(readFileSync(jsPath, 'utf8')).toBe(expectedJs)

    // Producer page must also get ferrocast-remote.js injected so Join posts to api.clearcraftlabs.com/r.
    const { injectRemoteConfig } = await import(
      /* @vite-ignore */ join(repoRoot, 'apps/site/scripts/embed-dashboard.mjs')
    )
    const prodPath = join(dir, 'producer.html')
    writeFileSync(
      prodPath,
      '<!doctype html><html><head><title>Run</title></head><body></body></html>',
    )
    const tag = '<script src="/app/ferrocast-remote.js"></script>'
    injectRemoteConfig(prodPath, tag)
    expect(readFileSync(prodPath, 'utf8')).toContain(`<head>${tag}<title>Run</title>`)

    // Negative: missing <head> throws instead of silently shipping an unconfigured page.
    const brokenPath = join(dir, 'broken.html')
    writeFileSync(brokenPath, '<!doctype html><body>no head</body>')
    expect(() => injectRemoteConfig(brokenPath, tag)).toThrow(/no <head>/)
  })
})
