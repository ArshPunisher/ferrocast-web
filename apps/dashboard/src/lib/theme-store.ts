// The Store's themes for the Themes library: the catalog and what is installed, loaded without
// ever blocking the built-ins, and the four actions (install, update, uninstall, undo) with their
// toasts. A catalog that can't be read is "offline" (quiet, with a retry); one with nothing in it,
// or no catalog published yet, is "empty" (not a problem).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ApiError,
  catalogNotPublished,
  describeError,
  isAbortError,
  isCatalogNotPublishedError,
  storeApi,
  storeInstalledPulledReason,
  type StoreCatalogSource,
  type StoreCreator,
  type StoreInstalledItem,
  type StoreItem,
  type StoreMutationResult,
  type StoreRefreshError,
  type StoreUndoSummary,
} from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import { useClient } from './hooks'
import { latestOnly } from './store-state'

export type ThemeStoreStatus = 'loading' | 'ready' | 'empty' | 'offline'

export interface ThemeStore {
  status: ThemeStoreStatus
  source: StoreCatalogSource | null
  refreshError: StoreRefreshError | null
  /** Store community themes only (`core: true` built-ins come from the designs list). */
  items: StoreItem[]
  creators: Map<string, StoreCreator>
  installed: StoreInstalledItem[]
  lastUndo: StoreUndoSummary | null
  /** The id of the item an action is running for. */
  busyId: string | null
  /** True while an explicit refresh (`reload(true)`) is in flight. */
  refreshing: boolean
  reload: (fresh?: boolean) => void
  install: (item: StoreItem) => Promise<StoreMutationResult | null>
  update: (item: StoreItem) => Promise<StoreMutationResult | null>
  uninstall: (item: Pick<StoreItem, 'id' | 'title'>) => Promise<StoreMutationResult | null>
  undo: (undo: StoreUndoSummary) => Promise<boolean>
}

/** `onChanged` runs after an action changed what is installed (the designs list reloads). */
export function useThemeStore(onChanged: () => void): ThemeStore {
  const client = useClient()
  const api = useMemo(() => storeApi(client), [client])
  const [status, setStatus] = useState<ThemeStoreStatus>('loading')
  const [source, setSource] = useState<StoreCatalogSource | null>(null)
  const [refreshError, setRefreshError] = useState<StoreRefreshError | null>(null)
  const [items, setItems] = useState<StoreItem[]>([])
  const [creators, setCreators] = useState<Map<string, StoreCreator>>(() => new Map())
  const [installed, setInstalled] = useState<StoreInstalledItem[]>([])
  const [lastUndo, setLastUndo] = useState<StoreUndoSummary | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // Only the newest load may change the screen: an old one landing late must not bring back what
  // an install just changed.
  const loads = useRef(latestOnly())
  const sourceRef = useRef<StoreCatalogSource | null>(null)
  const changed = useRef(onChanged)
  changed.current = onChanged

  const load = useCallback(
    async (fresh: boolean, notifyOnCloud = true) => {
      const gen = loads.current.next()
      if (fresh) setRefreshing(true)
      setStatus((s) => (s === 'ready' || s === 'empty' || s === 'offline' ? s : 'loading'))
      try {
        const [cat, inst] = await Promise.allSettled([api.catalog(fresh), api.installed()])
        if (!loads.current.isCurrent(gen)) return
        if (inst.status === 'fulfilled') {
          setInstalled(inst.value.installed)
          setLastUndo(inst.value.last_undo)
        }
        if (cat.status === 'fulfilled') {
          const c = cat.value
          const themes = c.items.filter((i) => !i.core && i.kind === 'theme')
          const src: StoreCatalogSource = c.source ?? 'cloud'
          const prevSource = sourceRef.current
          sourceRef.current = src
          const err = c.refresh_error ?? null
          setCreators(new Map(c.creators.map((x) => [x.id, x])))
          setInstalled(c.installed)
          setLastUndo(c.last_undo)
          setSource(src)
          setRefreshError(err)
          if (src === 'bundled' && isCatalogNotPublishedError(err)) {
            setItems([])
            setStatus('empty')
            return
          }
          setItems(themes)
          if (src !== 'cloud') {
            setStatus('offline')
            return
          }
          setStatus(themes.length === 0 ? 'empty' : 'ready')
          if (notifyOnCloud && (fresh || prevSource !== 'cloud')) {
            changed.current()
          }
          return
        }
        if (catalogNotPublished(cat.reason)) {
          // Nothing published at the Store's address yet: the internet is fine, there is just
          // nothing to show. Same as an empty catalog.
          setItems([])
          sourceRef.current = 'bundled'
          setSource('bundled')
          setRefreshError(null)
          setStatus('empty')
          return
        }
        // Offline or refused: keep what was last read (its flags follow the installed list that did
        // load), and say so quietly.
        sourceRef.current = sourceRef.current ?? 'bundled'
        setSource((prev) => prev ?? 'bundled')
        const d = describeError(cat.reason)
        setRefreshError(
          cat.reason instanceof ApiError
            ? { code: cat.reason.code, message: cat.reason.message }
            : { code: 'store_unreachable', message: d.message },
        )
        if (fresh && !isAbortError(cat.reason)) {
          toast({ tone: 'error', message: d.message, hint: d.hint })
        }
        if (inst.status === 'fulfilled') {
          const rows = inst.value
          setItems((prev) =>
            prev.map((it) => {
              const rec = rows.installed.find((r) => r.item_id === it.id)
              return {
                ...it,
                installed_version: rec?.version ?? null,
                update_available: rec ? (rec.update_available ?? false) : false,
              }
            }),
          )
        }
        setStatus('offline')
      } finally {
        if (loads.current.isCurrent(gen)) setRefreshing(false)
      }
    },
    [api],
  )

  useEffect(() => {
    void load(false)
    const l = loads.current
    return () => l.invalidate()
  }, [load])

  const run = useCallback(
    async <T>(
      item: Pick<StoreItem, 'id' | 'title'>,
      task: () => Promise<T>,
      done: (r: T) => void,
    ): Promise<T | null> => {
      setBusyId(item.id)
      try {
        const res = await task()
        done(res)
        await load(false, false)
        changed.current()
        return res
      } catch (e) {
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
        return null
      } finally {
        setBusyId(null)
      }
    },
    [load],
  )

  return {
    status,
    source,
    refreshError,
    items,
    creators,
    installed,
    lastUndo,
    busyId,
    refreshing,
    reload: (fresh = false) => void load(fresh),
    install: (item) =>
      run(
        item,
        () => api.install(item.id),
        (r) =>
          toast({
            tone: 'ok',
            message: `${r.installed?.title ?? item.title} installed.`,
            hint: 'It is in your themes now. Undo is one click away.',
          }),
      ),
    update: (item) =>
      run(
        item,
        () => api.update(item.id),
        (r) =>
          toast({
            tone: 'ok',
            message: `Updated ${r.installed?.title ?? item.title} to v${r.installed?.version ?? item.version}.`,
          }),
      ),
    uninstall: (item) => {
      const isPulled = installed.some(
        (r) => r.item_id === item.id && storeInstalledPulledReason(r) !== null,
      )
      return run(
        item,
        () => api.uninstall(item.id),
        () =>
          toast({
            tone: 'info',
            message: isPulled
              ? `${item.title} uninstalled.`
              : `${item.title} removed. Undo brings it back.`,
          }),
      )
    },
    undo: async (u) => {
      setBusyId(u.item_id)
      try {
        const res = await api.undo(u.token)
        toast({ tone: 'ok', message: `Undid ${res.reverted_action} for ${res.item_title}.` })
        await load(false, false)
        changed.current()
        return true
      } catch (e) {
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
        return false
      } finally {
        setBusyId(null)
      }
    },
  }
}
