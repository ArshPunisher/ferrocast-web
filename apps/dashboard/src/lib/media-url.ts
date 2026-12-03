import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { isMediaRef, type Media, type Widget } from '@ferrocast/api'
import { useLive } from './store'

/**
 * The URL a dashboard `<img>`/`<audio>` can load for a library file. The engine's
 * `Media.url` (`/api/v1/media/<id>`) needs the session, which an element can't send as a
 * header, so it goes through `mediaUrl` (session or phone ticket in the query). Only the
 * demo's inline `data:`/`blob:` files are used as they are.
 */
export function previewMediaUrl(
  client: { mediaUrl: (id: string) => string },
  media: readonly Media[] | null | undefined,
  id: string | null | undefined,
): string | null {
  if (!id) return null
  const url = media?.find((m) => m.id === id)?.url
  if (url && (url.startsWith('data:') || url.startsWith('blob:'))) return url
  return client.mediaUrl(id)
}

/** A library id the engine serves (not a bundled `asset:` file). */
const isLibraryId = (v: unknown): v is string =>
  typeof v === 'string' && !v.startsWith('asset:') && isMediaRef(v)

/** Library ids the layers draw, each once, in order. */
export function libraryMediaIds(widgets: readonly Widget[]): string[] {
  const out = new Set<string>()
  for (const w of widgets) {
    if (w.kind !== 'layer') continue
    const c = w.config as { media?: unknown; alt_media?: unknown; poster?: unknown }
    for (const v of [c.media, c.alt_media, c.poster]) if (isLibraryId(v)) out.add(v)
  }
  return [...out]
}

/** Whether any layer draws a file from the streamer's library. */
export function usesLibraryMedia(widgets: readonly Widget[]): boolean {
  return libraryMediaIds(widgets).length > 0
}

export interface PreviewMedia {
  /** Library id to a URL an element can load (the same one the pickers use). */
  resolve: (id: string) => string | null
  /** Changes when the URL of a file a layer draws changes, so the view redraws (and only then). */
  key: string
}

interface LibraryEntry {
  list: readonly Media[] | null
  /** IDs present in `list` or already absent in a completed fetch started after they were asked for. */
  checked: Set<string>
  pending: Promise<readonly Media[]> | null
  pendingIds: Set<string> | null
  pendingSent: boolean
  /** Monotonic counter incremented when a fetch starts or an upload is recorded. */
  seq: number
  /** Highest `seq` whose fetch response has been published into `list`. */
  publishedSeq: number
  /** Uploads recorded while an older fetch may still resolve with a pre-upload snapshot. */
  uploads: Map<string, { seq: number; media: Media }>
  /** Bumped when `list` changes, so a mounted preview reads the new list. */
  version: number
  listeners: Set<() => void>
}
const libraries = new WeakMap<object, LibraryEntry>()

function getEntry(client: object): LibraryEntry {
  let entry = libraries.get(client)
  if (!entry) {
    entry = {
      list: null,
      checked: new Set(),
      pending: null,
      pendingIds: null,
      pendingSent: false,
      seq: 0,
      publishedSeq: 0,
      uploads: new Map(),
      version: 0,
      listeners: new Set(),
    }
    libraries.set(client, entry)
  }
  return entry
}

/** Tells the previews that read this entry that its list changed. */
function publish(entry: LibraryEntry): void {
  entry.version += 1
  for (const fn of [...entry.listeners]) fn()
}

function upsertMedia(list: readonly Media[], media: Media): readonly Media[] {
  return list.some((x) => x.id === media.id)
    ? list.map((x) => (x.id === media.id ? media : x))
    : [...list, media]
}

function mergeUploads(
  list: readonly Media[],
  uploads: ReadonlyMap<string, { seq: number; media: Media }>,
  afterSeq: number,
): readonly Media[] {
  let next = list
  for (const { seq, media } of uploads.values()) {
    if (seq > afterSeq) next = upsertMedia(next, media)
  }
  return next
}

function startLibraryRequest(
  client: { media?: () => Promise<Media[]> },
  entry: LibraryEntry,
  initialIds: readonly string[],
): Promise<readonly Media[]> {
  const requested = new Set(initialIds)
  const reqSeq = ++entry.seq
  entry.pendingIds = requested
  entry.pendingSent = false
  const request = Promise.resolve()
    .then(() => {
      entry.pendingSent = true
      if (typeof client.media !== 'function') {
        throw new TypeError('client.media is not a function')
      }
      return client.media()
    })
    .then(
      (m) => {
        if (entry.pending === request) {
          entry.pending = null
          entry.pendingIds = null
          entry.pendingSent = false
        }
        if (reqSeq < entry.publishedSeq) {
          return entry.list ?? m
        }
        entry.publishedSeq = reqSeq
        const merged = mergeUploads(m, entry.uploads, reqSeq)
        for (const [id, u] of entry.uploads) {
          if (u.seq <= reqSeq) entry.uploads.delete(id)
        }
        entry.list = merged
        for (const id of requested) entry.checked.add(id)
        for (const item of merged) entry.checked.add(item.id)
        publish(entry)
        return merged
      },
      (err) => {
        if (entry.pending === request) {
          entry.pending = null
          entry.pendingIds = null
          entry.pendingSent = false
        }
        throw err
      },
    )
  entry.pending = request
  return request
}

/**
 * The library for one client, fetched once and shared by every preview on the page: a grid of
 * cards asks for it all at the same moment. Newly requested IDs missing from an already-dispatched
 * request wait and re-fetch once; IDs confirmed missing in the latest completed response are not
 * re-fetched repeatedly.
 */
function loadLibrary(
  client: { media?: () => Promise<Media[]> },
  ids: readonly string[],
): Promise<readonly Media[]> {
  const entry = getEntry(client)
  const have = entry.list
  if (have && ids.every((id) => entry.checked.has(id) || have.some((m) => m.id === id))) {
    return Promise.resolve(have)
  }
  if (entry.pending && entry.pendingIds) {
    const covered =
      !entry.pendingSent ||
      ids.every(
        (id) =>
          entry.pendingIds!.has(id) ||
          Boolean(have?.some((m) => m.id === id)) ||
          entry.checked.has(id),
      )
    if (covered) {
      for (const id of ids) entry.pendingIds.add(id)
      return entry.pending
    }
    return entry.pending.then(
      () => loadLibrary(client, ids),
      () => loadLibrary(client, ids),
    )
  }
  return startLibraryRequest(client, entry, ids)
}

/**
 * Loads a fresh copy of the media library for editor screens while sharing the in-flight request
 * with any concurrent `usePreviewMedia` hooks in the same commit.
 */
export function refreshClientMedia(client: { media?: () => Promise<Media[]> }): Promise<Media[]> {
  const entry = getEntry(client)
  if (entry.pending && !entry.pendingSent) {
    return entry.pending.then((list) => [...list])
  }
  return startLibraryRequest(client, entry, []).then((list) => [...list])
}

/** Updates the shared cache immediately when the user uploads a new media file in an editor. */
export function recordUploadedMedia(client: object, media: Media): void {
  const entry = libraries.get(client)
  if (!entry) return
  const uploadSeq = ++entry.seq
  entry.uploads.set(media.id, { seq: uploadSeq, media })
  entry.checked.add(media.id)
  if (entry.list) {
    entry.list = upsertMedia(entry.list, media)
    publish(entry)
  }
}

function hashStr(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** Keeps `blob:`/`data:` keys verbatim while hashing auth params (`session`/`ticket`) out of props. */
function previewKeyPart(url: string, authGen: number): string {
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  try {
    const u = new URL(url, 'http://127.0.0.1')
    const hasSecret = u.searchParams.has('session') || u.searchParams.has('ticket')
    if (!hasSecret) return `${url}@${authGen}`
    u.searchParams.delete('session')
    u.searchParams.delete('ticket')
    return `${u.pathname}${u.search}#${hashStr(url)}@${authGen}`
  } catch {
    return `#${hashStr(url)}@${authGen}`
  }
}

/**
 * What a live view of an overlay needs to show the streamer's own pictures and videos. The
 * overlay page loads `media/<id>` relative to itself, but the dashboard lives at `/app/`, so a
 * view inside it needs the URL with the session, like `previewMediaUrl`. Pass the library when
 * the screen already has it; otherwise it is fetched, and only when a layer uses a file.
 */
export function usePreviewMedia(
  widgets: readonly Widget[],
  known?: readonly Media[] | null,
): PreviewMedia | undefined {
  // Not `useClient`: a preview can be drawn before the connection exists (and in tests).
  const client = useLive((s) => s.conn?.client) ?? null
  const mediaAuthClient = client as {
    subscribeMediaAuth?: (fn: () => void) => () => void
    mediaAuthVersion?: number
  } | null
  const subscribeAuth = useCallback(
    (onStoreChange: () => void) =>
      typeof mediaAuthClient?.subscribeMediaAuth === 'function'
        ? mediaAuthClient.subscribeMediaAuth(onStoreChange)
        : () => {},
    [mediaAuthClient],
  )
  const getAuthSnapshot = useCallback(
    () => mediaAuthClient?.mediaAuthVersion ?? 0,
    [mediaAuthClient],
  )
  const authGen = useSyncExternalStore(subscribeAuth, getAuthSnapshot, () => 0)
  // The shared list can change under a mounted preview (a refresh, an upload): follow it.
  const sharedEntry = !known && client ? getEntry(client) : null
  const subscribeLibrary = useCallback(
    (onStoreChange: () => void) => {
      if (!sharedEntry) return () => {}
      sharedEntry.listeners.add(onStoreChange)
      return () => {
        sharedEntry.listeners.delete(onStoreChange)
      }
    },
    [sharedEntry],
  )
  useSyncExternalStore(
    subscribeLibrary,
    () => sharedEntry?.version ?? 0,
    () => 0,
  )
  const idsKey = libraryMediaIds(widgets).join(',')
  const ids = useMemo(() => (idsKey ? idsKey.split(',') : []), [idsKey])
  const needed = !known && ids.length > 0
  // The list belongs to the client that returned it: a new connection never reuses it.
  const [loaded, setLoaded] = useState<{
    client: object
    idsKey: string
    list: readonly Media[] | null
    failed: boolean
  } | null>(null)
  const fresh = loaded && loaded.client === client && loaded.idsKey === idsKey ? loaded : null
  useEffect(() => {
    if (!needed || !client || fresh) return
    let alive = true
    loadLibrary(client, ids)
      .then((list) => {
        if (alive) setLoaded({ client, idsKey, list, failed: false })
      })
      .catch(() => {
        if (alive) setLoaded({ client, idsKey, list: null, failed: true })
      })
    return () => {
      alive = false
    }
  }, [needed, client, fresh, ids, idsKey])
  const cached = !known && client ? (libraries.get(client)?.list ?? null) : null
  // The shared list is the newest: what this hook loaded earlier is only a fallback.
  const list = known ?? cached ?? (loaded && loaded.client === client ? loaded.list : null)
  const canFetch = typeof (client as { media?: unknown } | null)?.media === 'function'
  const waitingForList = needed && list === null && canFetch && !fresh?.failed
  const listRef = useRef(list)
  const waitingRef = useRef(waitingForList)
  useLayoutEffect(() => {
    listRef.current = list
    waitingRef.current = waitingForList
  })
  const resolve = useCallback(
    (id: string) =>
      !client || waitingRef.current ? null : previewMediaUrl(client, listRef.current, id),
    [client],
  )
  // The URLs of the files the layers draw: another file added to the library, or a list that
  // arrives with the same URLs, must not redraw (and restart) a playing video.
  const key = useMemo(() => {
    if (!client) return ''
    if (waitingForList) return 'loading'
    return ids
      .map((id) => {
        const u = previewMediaUrl(client, list, id)
        return u ? `${id}=${previewKeyPart(u, authGen)}` : `${id}=`
      })
      .join('|')
  }, [client, waitingForList, ids, list, authGen])
  const wanted = !!client && (!!known || needed || !!list)
  return useMemo(() => (wanted ? { resolve, key } : undefined), [wanted, resolve, key])
}
