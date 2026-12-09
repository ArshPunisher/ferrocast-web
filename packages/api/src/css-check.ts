export const MAX_CSS = 20_000

export function isColor(s: unknown): boolean {
  if (typeof s !== 'string') return false
  if (s === 'transparent') return true
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)
}

export function checkCss(path: string, css: string): string | null {
  if (Array.from(css).length > MAX_CSS)
    return `${path}: custom CSS can be up to ${MAX_CSS} characters.`
  if (css.includes('/*') || css.includes('\\'))
    return `${path}: Custom CSS can't contain comments (/* */) or backslashes. Remove them and try again.`
  const lower = css.toLowerCase()
  if (lower.includes('@import')) return `${path}: @import isn't allowed; paste the CSS itself.`
  for (const bad of [
    'expression(',
    'javascript:',
    '-moz-binding',
    'behavior:',
    'image-set(',
    'src(',
  ])
    if (lower.includes(bad)) return `${path}: "${bad}" isn't allowed in custom CSS.`
  let rest = lower
  let at = rest.indexOf('url(')
  while (at >= 0) {
    const afterOpen = rest.slice(at + 4)
    const inner = afterOpen.replace(/^[ \t\n\r\f]+/, '').replace(/^["']+/, '')
    if (!inner.startsWith('data:image/'))
      return `${path}: url() can only use data:image/… pictures; files from the internet aren't allowed.`
    rest = afterOpen
    at = rest.indexOf('url(')
  }
  return null
}
