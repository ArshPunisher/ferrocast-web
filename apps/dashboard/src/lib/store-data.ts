// The Store's catalog for the Store screen: every item and what is installed, loaded without ever
// blocking the built-in designs, and the four actions (install, update, uninstall, undo) with their
// toasts. A catalog that can't be read is "offline" (said plainly, with a retry); one with nothing
// in it, or no catalog published yet, is "empty" (not a problem). Off (cloud mode, a phone): the
// Store's routes are the PC's own, so nothing is asked.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  catalogNotPublished,
  describeError,
  storeApi,
  type StoreCreator,
  type StoreInstalledItem,
  type StoreItem,
  type StoreMutationResult,
  type StoreUndoSummary,
} from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import { useClient } from './hooks'
import { latestOnly } from './store-state'

/** What an action needs of an item: the catalog's item, or a row of what is installed (an installed
 *  pack stays removable when the catalog can't be read). */
export type ItemRef = Pick<StoreItem, 'id' | 'title'> & { version?: string }

export type StoreDataStatus = 'loading' | 'ready' | 'empty' | 'offline' | 'off'

export interface StoreData {
  status: StoreDataStatus
  /** Why the catalog could not be read (null when it could, or when nothing is published yet). */
  error: unknown
  /** The catalog address answers "not found": nothing is published yet. */
  notPublished: boolean
  /** The catalog snapshot is older than a week. */
  stale: boolean
  /** Every item of the catalog, whatever its kind. */
  items: StoreItem[]
  creators: Map<string, StoreCreator>
  installed: StoreInstalledItem[]
  lastUndo: StoreUndoSummary | null
  /** The id of the item an action is running for. */
  busyId: string | null
  reload: (fresh?: boolean) => void
  install: (item: ItemRef) => Promise<StoreMutationResult | null>
  update: (item: ItemRef) => Promise<StoreMutationResult | null>
  uninstall: (item: ItemRef) => Promise<StoreMutationResult | null>
  undo: (undo: StoreUndoSummary) => Promise<boolean>
}

/** `onChanged` runs after an action changed what is installed (the designs list reloads). */
export function useStoreData(onChanged: () => void, enabled = true): StoreData {
  const client = useClient()
  const api = useMemo(() => storeApi(client), [client])
  const [status, setStatus] = useState<StoreDataStatus>(enabled ? 'loading' : 'off')
  const [error, setError] = useState<unknown>(null)
  const [stale, setStale] = useState(false)
  const [items, setItems] = useState<StoreItem[]>([])
  const [creators, setCreators] = useState<Map<string, StoreCreator>>(() => new Map())
  const [installed, setInstalled] = useState<StoreInstalledItem[]>([])
  const [lastUndo, setLastUndo] = useState<StoreUndoSummary | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  // Only the newest load may change the screen: an old one landing late must not bring back what
  // an install just changed.
  const loads = useRef(latestOnly())
  const changed = useRef(onChanged)
  changed.current = onChanged

  const load = useCallback(
    async (fresh: boolean) => {
      if (!enabled) {
        setStatus('off')
        return
      }
      const gen = loads.current.next()
      setStatus((s) => (s === 'ready' || s === 'empty' ? s : 'loading'))
      const [cat, inst] = await Promise.allSettled([api.catalog(fresh), api.installed()])
      if (!loads.current.isCurrent(gen)) return
      if (inst.status === 'fulfilled') {
        setInstalled(inst.value.installed)
        setLastUndo(inst.value.last_undo)
      }
      if (cat.status === 'fulfilled') {
        const c = cat.value
        setItems(c.items)
        setCreators(new Map(c.creators.map((x) => [x.id, x])))
        setInstalled(c.installed)
        setLastUndo(c.last_undo)
        setStale(!!c.stale)
        setError(null)
        setStatus(c.items.length === 0 ? 'empty' : 'ready')
        return
      }
      if (catalogNotPublished(cat.reason)) {
        // Nothing published at the Store's address yet: the internet is fine, there is just
        // nothing to show. Same as an empty catalog.
        setItems([])
        setError(null)
        setStale(false)
        setStatus('empty')
        return
      }
      // Offline or refused: keep what was last read (its flags follow the installed list that did
      // load), and say so.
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
      setError(cat.reason)
      setStatus('offline')
    },
    [api, enabled],
  )

  useEffect(() => {
    void load(false)
    const l = loads.current
    return () => l.invalidate()
  }, [load])

  const run = useCallback(
    async <T>(item: ItemRef, task: () => Promise<T>, done: (r: T) => void): Promise<T | null> => {
      setBusyId(item.id)
      try {
        const res = await task()
        done(res)
        await load(false)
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
    error,
    notPublished: status === 'empty' && error === null && items.length === 0,
    stale,
    items,
    creators,
    installed,
    lastUndo,
    busyId,
    reload: (fresh = false) => void load(fresh),
    install: (item) =>
      run(
        item,
        () => api.install(item.id),
        (r) =>
          toast({
            tone: 'ok',
            message: `${r.installed?.title ?? item.title} installed.`,
            hint: r.designs.length
              ? `${r.designs.length} design${r.designs.length === 1 ? '' : 's'} added. One-click Undo is ready.`
              : 'One-click Undo is ready.',
          }),
      ),
    update: (item) =>
      run(
        item,
        () => api.update(item.id),
        (r) =>
          toast({
            tone: 'ok',
            message: `Updated ${r.installed?.title ?? item.title} to v${r.installed?.version ?? item.version ?? ''}.`,
          }),
      ),
    uninstall: (item) =>
      run(
        item,
        () => api.uninstall(item.id),
        () => toast({ tone: 'info', message: `${item.title} removed. Undo brings it back.` }),
      ),
    undo: async (u) => {
      setBusyId(u.item_id)
      try {
        const res = await api.undo(u.token)
        toast({ tone: 'ok', message: `Undid ${res.reverted_action} for ${res.item_title}.` })
        await load(false)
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
