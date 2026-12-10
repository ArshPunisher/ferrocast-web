// Paddle.js may load on /checkout/ and nowhere else. Cloudflare Pages sends every matching rule
// of public/_headers, and a browser enforces all the Content-Security-Policy headers it gets, so
// a scoped rule that is added beside a global one would still block Paddle. These tests work
// out what each path really gets.
import { expect, test } from './test'
import { RELAY_ORIGIN } from '../src/data/api'
import { siteHeaders } from './headers'

const OTHER = [
  '/',
  '/pricing/',
  '/terms/',
  '/refunds/',
  '/privacy/',
  '/download/',
  '/app/',
  '/app/index.html',
  '/app/assets/x.js',
]
const CHECKOUT = ['/checkout', '/checkout/', '/checkout/index.html']

for (const path of OTHER) {
  test(`${path} never names Paddle in any header`, () => {
    const h = siteHeaders(path)
    expect(JSON.stringify(h).toLowerCase()).not.toContain('paddle')
    // The global policy keeps the payment API off everywhere else.
    expect(h['permissions-policy']).toHaveLength(1)
    expect(h['permissions-policy']?.[0]).toContain('payment=()')
  })
}

test('the web dashboard keeps its strict policy, with no third-party script', () => {
  const csp = siteHeaders('/app/')['content-security-policy']
  expect(csp).toHaveLength(1)
  expect(csp?.[0]).toContain("script-src 'self';")
  // Only our own frames: the custom-alert sandbox (/app/alert-sandbox) is same-origin, so
  // frame-src is 'self'; no third-party frame may load.
  expect(csp?.[0]).toContain("frame-src 'self';")
  expect(csp?.[0]).not.toMatch(/frame-src[^;]*https?:/)
})

for (const path of CHECKOUT) {
  test(`${path} gets exactly one Paddle policy, not two that fight`, () => {
    const h = siteHeaders(path)
    // One Content-Security-Policy and one Permissions-Policy: the global one is detached.
    expect(h['content-security-policy']).toHaveLength(1)
    expect(h['permissions-policy']).toHaveLength(1)
    const csp = h['content-security-policy']?.[0] ?? ''
    const directive = (name: string) =>
      csp
        .split(';')
        .map((d) => d.trim())
        .find((d) => d.startsWith(`${name} `)) ?? ''
    expect(directive('script-src')).toBe(
      "script-src 'self' https://cdn.paddle.com https://sandbox-cdn.paddle.com",
    )
    expect(directive('script-src')).not.toContain('unsafe-inline')
    expect(directive('script-src')).not.toContain('unsafe-eval')
    expect(directive('frame-src')).toContain('https://*.paddle.com')
    expect(directive('connect-src')).toContain(RELAY_ORIGIN)
    expect(directive('connect-src')).toContain('https://*.paddle.com')
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'none'")
    expect(directive('object-src')).toBe("object-src 'none'")
    const pp = h['permissions-policy']?.[0] ?? ''
    expect(pp).not.toContain('payment=()')
    expect(pp).toContain('payment=(self "https://buy.paddle.com"')
    expect(pp).toContain('camera=()')
    expect(h['x-frame-options']).toEqual(['DENY'])
  })
}

test('only the checkout rule names Paddle in the whole file', async () => {
  const { readFileSync } = await import('node:fs')
  const lines = readFileSync('public/_headers', 'utf8')
    .split('\n')
    .filter((l) => !l.trim().startsWith('#') && /paddle/i.test(l))
  expect(lines.length).toBe(2)
})
