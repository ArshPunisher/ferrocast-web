// Test helper: the names a person can see and use on a settings page (labels, headings,
// switches, buttons), so a redesign can prove nothing was lost.

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()

/** Names that depend on the data of the day (a backup's date, a version) are not inventory. */
const variable = (s: string) => /\d/.test(s) || s.length > 80 || s.length < 2

export function collectNames(source: HTMLElement): string[] {
  // The menu and page title are the frame, not settings.
  const host = source.cloneNode(true) as HTMLElement
  host.querySelectorAll('nav,[data-settings-frame]').forEach((e) => e.remove())
  const out = new Set<string>()
  const add = (s: string | null | undefined) => {
    const t = clean(s)
    if (t && !variable(t)) out.add(t)
  }
  host.querySelectorAll('h1,h2,h3,h4,legend').forEach((e) => add(e.textContent))
  host.querySelectorAll('label').forEach((e) => add(e.textContent))
  host.querySelectorAll('button,[role="switch"],[role="radio"],a').forEach((e) => {
    add(e.getAttribute('aria-label'))
    add(e.textContent)
  })
  host.querySelectorAll('input,select,textarea').forEach((e) => add(e.getAttribute('aria-label')))
  return [...out].sort()
}
