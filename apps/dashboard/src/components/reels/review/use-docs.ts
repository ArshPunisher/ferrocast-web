// The open reels and their saves. A change shows at once; saves of one reel go one after another
// so our own `rev` is never stale, and a reel changed elsewhere gets the change made on top of
// the newest copy.

import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, describeError, type Reel, type ReelDoc, type ReelsApi } from '@ferrocast/api'
import { toast } from '@ferrocast/ui'

type Change = (doc: ReelDoc) => ReelDoc

export function useDocs(api: ReelsApi, onSaved: (r: Reel) => void) {
  const [docs, setDocs] = useState<Record<string, ReelDoc>>({})
  const [failed, setFailed] = useState<Record<string, unknown>>({})
  const saved = useRef<Record<string, Reel>>({})
  const opening = useRef(new Set<string>())
  const chains = useRef<Record<string, Promise<void>>>({})
  const waiting = useRef<Record<string, number>>({})
  const saveFailed = useRef(new Set<string>())
  const epoch = useRef(0)

  useEffect(() => {
    epoch.current += 1
    saved.current = {}
    opening.current.clear()
    chains.current = {}
    waiting.current = {}
    saveFailed.current.clear()
    setDocs({})
    setFailed({})
    return () => {
      epoch.current += 1
    }
  }, [api])

  const show = useCallback((id: string, doc: ReelDoc) => setDocs((d) => ({ ...d, [id]: doc })), [])

  const open = useCallback(
    (id: string) => {
      if (saved.current[id] || opening.current.has(id)) return
      const myEpoch = epoch.current
      opening.current.add(id)
      setFailed((f) => ({ ...f, [id]: undefined }))
      api
        .open(id)
        .then((r) => {
          if (epoch.current !== myEpoch) return
          saved.current[id] = r
          show(id, r.doc)
        })
        .catch((e: unknown) => {
          if (epoch.current === myEpoch) setFailed((f) => ({ ...f, [id]: e }))
        })
        .finally(() => {
          if (epoch.current === myEpoch) opening.current.delete(id)
        })
    },
    [api, show],
  )

  const change = useCallback(
    (id: string, make: Change) => {
      const myEpoch = epoch.current
      setDocs((d) => (d[id] ? { ...d, [id]: make(d[id]) } : d))
      waiting.current[id] = (waiting.current[id] ?? 0) + 1
      const run = async () => {
        if (epoch.current !== myEpoch) return
        const base = saved.current[id]
        if (!base) return
        try {
          let r: Reel
          try {
            r = await api.save(id, make(base.doc), base.rev)
          } catch (e) {
            if (epoch.current !== myEpoch) return
            if (!(e instanceof ApiError && e.status === 409 && e.code === 'reel_changed')) throw e
            const fresh = await api.open(id)
            if (epoch.current !== myEpoch) return
            saved.current[id] = fresh
            r = await api.save(id, make(fresh.doc), fresh.rev)
            if (epoch.current !== myEpoch) return
            toast({
              tone: 'info',
              message: 'This reel was changed somewhere else.',
              hint: 'Your change was added to the newest version.',
            })
          }
          if (epoch.current !== myEpoch) return
          saveFailed.current.delete(id)
          saved.current[id] = r
          onSaved(r)
        } catch (e) {
          if (epoch.current !== myEpoch) return
          saveFailed.current.add(id)
          const d = describeError(e)
          toast({ tone: 'error', message: d.message, hint: d.hint })
        }
      }
      chains.current[id] = (chains.current[id] ?? Promise.resolve()).then(run).then(() => {
        if (epoch.current !== myEpoch) return
        waiting.current[id] = (waiting.current[id] ?? 1) - 1
        // The last one settles the screen on what is really saved.
        const now = saved.current[id]
        if (!waiting.current[id] && now) show(id, now.doc)
      })
    },
    [api, onSaved, show],
  )

  /** Every save asked for so far is done; `false` if any kept reel failed to save. */
  const flush = useCallback(async (ids?: readonly string[]): Promise<boolean> => {
    const pending = Object.values(chains.current)
    if (pending.length) await Promise.all(pending)
    if (!ids) return saveFailed.current.size === 0
    const failedIds = ids.filter((id) => saveFailed.current.has(id))
    for (const id of failedIds) saveFailed.current.delete(id)
    return failedIds.length === 0
  }, [])

  return { docs, failed, open, change, flush }
}
