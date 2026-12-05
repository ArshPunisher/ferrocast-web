// What Cloudflare Pages would send for a path, worked out from public/_headers. Pages joins the
// values of every matching rule, in file order, into one header with commas; a line that starts
// with "! Name" first removes what earlier rules set for that header. The local preview server
// (`astro preview`) ignores this file, so the tests work the answer out here instead.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

interface Rule {
  pattern: string
  lines: { remove: boolean; name: string; value: string }[]
}

export function parseHeaders(text: string): Rule[] {
  const rules: Rule[] = []
  for (const raw of text.split('\n')) {
    if (!raw.trim() || raw.trimStart().startsWith('#')) continue
    if (!/^\s/.test(raw)) {
      rules.push({ pattern: raw.trim(), lines: [] })
      continue
    }
    const rule = rules[rules.length - 1]
    if (!rule) continue
    const line = raw.trim()
    if (line.startsWith('!')) {
      rule.lines.push({ remove: true, name: line.slice(1).trim().toLowerCase(), value: '' })
      continue
    }
    const at = line.indexOf(':')
    rule.lines.push({
      remove: false,
      name: line.slice(0, at).trim().toLowerCase(),
      value: line.slice(at + 1).trim(),
    })
  }
  return rules
}

const matches = (pattern: string, path: string): boolean =>
  new RegExp(
    '^' +
      pattern
        .split('*')
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      '$',
  ).test(path)

/** The values sent for each header on `path`: one entry per rule that set it (not yet joined). */
export function sentHeaders(rules: Rule[], path: string): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue
    for (const l of rule.lines) {
      if (l.remove) delete out[l.name]
      else (out[l.name] ??= []).push(l.value)
    }
  }
  return out
}

export function siteHeaders(path: string): Record<string, string[]> {
  const text = readFileSync(join(process.cwd(), 'public', '_headers'), 'utf8')
  return sentHeaders(parseHeaders(text), path)
}

/** The headers as a browser gets them: values of one header joined with ", ". */
export function joinedHeaders(path: string): Record<string, string> {
  return Object.fromEntries(Object.entries(siteHeaders(path)).map(([k, v]) => [k, v.join(', ')]))
}
