// A user told to write to us must reach a real mailbox. Only hello@ is one; support@ and
// privacy@ are not known mailboxes, so a message there would be lost. Checked in the built
// site (both builds) and in the source of the site, the dashboard and the demo engine.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test } from './test'

const WRONG = /\b(support|privacy|billing|legal|grievance|contact)@clearcraftlabs\.com/i
const OK = new Set(['hello@clearcraftlabs.com'])

function walk(dir: string, ok: (f: string) => boolean, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e === 'dist' || e === 'dist-intl' || e === '.astro') continue
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p, ok, out)
    else if (ok(p)) out.push(p)
  }
  return out
}

test('no source file tells a user to write to support@, privacy@ or another unknown box', () => {
  const root = resolve(process.cwd(), '..', '..')
  const files = [
    ...walk(join(process.cwd(), 'src'), (f) => /\.(astro|ts|tsx|json|md)$/.test(f)),
    ...walk(join(root, 'apps', 'dashboard', 'src'), (f) => /\.(ts|tsx)$/.test(f)),
    ...walk(join(root, 'packages'), (f) => /\.(ts|tsx)$/.test(f)),
  ]
  const hits = files.filter((f) => {
    const m = readFileSync(f, 'utf8').match(new RegExp(WRONG, 'gi'))
    return m?.some((x) => !OK.has(x.toLowerCase()))
  })
  expect(hits).toEqual([])
})

test('the built pages name only hello@ as a clearcraftlabs.com address', () => {
  const bad: string[] = []
  for (const d of ['dist', 'dist-intl']) {
    const dir = join(process.cwd(), d)
    for (const f of walk(dir, (p) => p.endsWith('.html') || p.endsWith('.js'))) {
      const found = readFileSync(f, 'utf8').match(/[\w.+-]+@clearcraftlabs\.com/gi) ?? []
      for (const a of found) if (!OK.has(a.toLowerCase())) bad.push(`${f}: ${a}`)
    }
  }
  expect(bad).toEqual([])
})
