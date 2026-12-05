// Hash routing: the dashboard is a static bundle served at /app/ by the engine and loaded
// as a file in the desktop window, so the hash is the only route that always works.

import { useEffect, useSyncExternalStore } from 'react'
import { isChipId, type ChipId } from './store-catalog'

export type Route =
  | { name: 'home' }
  | { name: 'chat' }
  | { name: 'alerts'; rule?: string }
  | { name: 'overlays' }
  | { name: 'overlay'; id: string }
  | { name: 'moderation' }
  | { name: 'bot' }
  | { name: 'community'; section?: string }
  | { name: 'recap' }
  | { name: 'tips' }
  | { name: 'settings'; section?: string }
  | { name: 'import'; source?: 'streamelements' | 'streamlabs' }
  | { name: 'designer'; id: string }
  /**
   * The Store and the designs, one screen. `#/store` is "All designs" (`kind`: the chip it opens
   * on; `orientation=vertical`: only themes with a vertical layout), `#/store/mine` is "My designs",
   * `#/store/<id>` is one item's page, `#/store/creator/<id>` a creator's, `?link=` a ferrocast://
   * link to confirm.
   */
  | {
      name: 'store'
      view?: 'mine'
      kind?: ChipId
      orientation?: 'vertical'
      creator?: string
      item?: string
      install?: string
    }
  | { name: 'studio'; section?: StudioSection }
  /** Pro stream history (`#/history`). */
  | { name: 'history' }
  /** Ferrocast Pro's plans (`#/plans`), opened from Get Pro. */
  | { name: 'plans' }
  /** The Ferrocast account (`#/account`). */
  | { name: 'account' }
  /** Cloud mode (`#/cloud`, `?connected=twitch` after a connect on the web). */
  | { name: 'cloud'; connected?: string }

/** The words after `#/store/` that are not an item's id. */
const STORE_WORDS = ['creator', 'item', 'mine']

/** The old Designs gallery's tabs, and where each one lives in the Store now. */
const LEGACY_TAB_ROUTE: Record<string, Extract<Route, { name: 'store' }>> = {
  themes: { name: 'store', kind: 'theme' },
  alerts: { name: 'store', kind: 'alert' },
  widgets: { name: 'store', kind: 'widget' },
  mine: { name: 'store', view: 'mine' },
}

export type StudioSection =
  'golive' | 'vertical' | 'show' | 'info' | 'obs' | 'moments' | 'clips' | 'schedule' | 'engine'
const STUDIO_SECTIONS: StudioSection[] = [
  'golive',
  'vertical',
  'show',
  'info',
  'obs',
  'moments',
  'clips',
  'schedule',
  'engine',
]

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?')
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  const [a, b] = parts
  switch (a) {
    case 'cloud': {
      const connected = new URLSearchParams(query).get('connected')
      return connected ? { name: 'cloud', connected } : { name: 'cloud' }
    }
    case 'chat':
      return { name: 'chat' }
    case 'alerts':
      return b ? { name: 'alerts', rule: b } : { name: 'alerts' }
    case 'overlays':
      return b ? { name: 'overlay', id: b } : { name: 'overlays' }
    case 'moderation':
      return { name: 'moderation' }
    case 'bot':
      return { name: 'bot' }
    case 'community':
      return b ? { name: 'community', section: b } : { name: 'community' }
    case 'recap':
      return { name: 'recap' }
    case 'tips':
      return { name: 'tips' }
    case 'settings':
      return b ? { name: 'settings', section: b } : { name: 'settings' }
    // The Designs screen was merged into the Store: its old links open the matching Store view.
    case 'designs': {
      const qs = new URLSearchParams(query)
      const base = LEGACY_TAB_ROUTE[b ?? qs.get('tab') ?? 'themes'] ?? LEGACY_TAB_ROUTE.themes!
      return qs.get('orientation') === 'vertical' && !base.view
        ? { ...base, orientation: 'vertical' }
        : { ...base }
    }
    case 'designer':
      return b ? { name: 'designer', id: b } : { name: 'store' }
    case 'store': {
      const qs = new URLSearchParams(query)
      const link = qs.get('link')
      if (link) return { name: 'store', install: link }
      const direct = qs.get('install')
      // An item id only: anything else (a `?v=` or `#` smuggled in) is no link at all.
      if (direct && /^[a-z0-9][a-z0-9._-]{2,79}$/.test(direct) && !direct.includes('..'))
        return { name: 'store', install: `ferrocast://store/install/${direct}` }
      if (b === 'creator' && parts[2]) return { name: 'store', creator: parts[2] }
      if (b === 'item' && parts[2]) return { name: 'store', item: parts[2] }
      if (b === 'mine') return { name: 'store', view: 'mine' }
      if (b && !STORE_WORDS.includes(b)) return { name: 'store', item: b }
      const kind = qs.get('kind')
      return {
        name: 'store',
        ...(isChipId(kind) && kind !== 'all' ? { kind } : {}),
        ...(qs.get('orientation') === 'vertical' ? { orientation: 'vertical' as const } : {}),
      }
    }
    case 'studio':
      return STUDIO_SECTIONS.includes(b as StudioSection)
        ? { name: 'studio', section: b as StudioSection }
        : { name: 'studio' }
    case 'history':
      return { name: 'history' }
    case 'plans':
      return { name: 'plans' }
    case 'account':
      return { name: 'account' }
    case 'import':
      return b === 'streamelements' || b === 'streamlabs'
        ? { name: 'import', source: b }
        : { name: 'import' }
    default:
      return { name: 'home' }
  }
}

export function href(r: Route): string {
  switch (r.name) {
    case 'alerts':
      return r.rule ? `#/alerts/${encodeURIComponent(r.rule)}` : '#/alerts'
    case 'overlay':
      return `#/overlays/${encodeURIComponent(r.id)}`
    case 'settings':
      return r.section ? `#/settings/${r.section}` : '#/settings'
    case 'community':
      return r.section ? `#/community/${r.section}` : '#/community'
    case 'import':
      return r.source ? `#/import/${r.source}` : '#/import'
    case 'designer':
      return `#/designer/${encodeURIComponent(r.id)}`
    case 'store': {
      if (r.install) return `#/store?link=${encodeURIComponent(r.install)}`
      if (r.creator) return `#/store/creator/${encodeURIComponent(r.creator)}`
      if (r.item)
        return STORE_WORDS.includes(r.item)
          ? `#/store/item/${encodeURIComponent(r.item)}`
          : `#/store/${encodeURIComponent(r.item)}`
      if (r.view === 'mine') return '#/store/mine'
      const q = new URLSearchParams()
      if (r.kind && r.kind !== 'all') q.set('kind', r.kind)
      if (r.orientation === 'vertical') q.set('orientation', 'vertical')
      const qs = q.toString()
      return qs ? `#/store?${qs}` : '#/store'
    }
    case 'studio':
      return r.section ? `#/studio/${r.section}` : '#/studio'
    default:
      return `#/${r.name}`
  }
}

export function go(r: Route): void {
  const h = href(r)
  if (location.hash !== h) location.hash = h
}

/**
 * The address a link from before the merge should become: `#/designs...` (and the old
 * `#/store/item/<id>`) read fine through `parseRoute`, this is the one the address bar shows
 * after. Null for an address that is already the one.
 */
export function canonicalHash(hash: string): string | null {
  const [path = ''] = hash.replace(/^#\/?/, '').split('?')
  const first = path.split('/').filter(Boolean)[0]
  const isOld =
    first === 'designs' || (first === 'designer' && path.split('/').filter(Boolean).length < 2)
  const isItemAlias = first === 'store' && path.split('/').filter(Boolean)[1] === 'item'
  if (!isOld && !isItemAlias) return null
  const next = href(parseRoute(hash))
  return next === hash ? null : next
}

/** Rewrites an old address in the address bar (replacing the history entry, so Back skips it). */
export function useLegacyRedirect(): void {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash,
    () => '',
  )
  useEffect(() => {
    const next = canonicalHash(hash)
    if (next) location.replace(next)
  }, [hash])
}

// ------------------------------------------------------------------ leave guard
// An editor with unsaved changes can stop in-app navigation (links, go(), Back): the hash
// is put back before any screen sees it, and the editor asks what to do. This listener is
// added when the module loads, so it runs before the route subscribers below.

/** Returns true to keep the reader here; `to` is the hash they tried to open. */
type LeaveGuard = (to: string) => boolean
let guard: LeaveGuard | null = null
let current = typeof location === 'undefined' ? '' : location.hash
let passing = false

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const next = location.hash
    if (!passing && guard && next !== current && guard(next)) {
      history.replaceState(history.state, '', `${location.pathname}${location.search}${current}`)
      return
    }
    passing = false
    current = next
  })
}

/** Sets (or with null, clears) the one leave guard. Returns a function that clears it. */
export function setLeaveGuard(g: LeaveGuard | null): () => void {
  guard = g
  current = location.hash
  return () => {
    if (guard === g) guard = null
  }
}

/** Opens `hash` past the guard (the reader chose to leave). */
export function leaveTo(hash: string): void {
  if (location.hash === hash) return
  passing = true
  location.hash = hash
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb)
  return () => window.removeEventListener('hashchange', cb)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    subscribe,
    () => location.hash,
    () => '',
  )
  return parseRoute(hash)
}
