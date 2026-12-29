// The player plays small copies of just the parts a reel uses (REELS.md D16). This makes sure
// they exist before a reel is shown.

import { useCallback, useEffect, useRef, useState } from 'react'
import { describeError, type ProxyView, type ReelDoc, type ReelsApi } from '@ferrocast/api'
import type { Jobs } from './use-jobs'

export type Preview =
  | { kind: 'making'; job: string | null }
  | { kind: 'ready' }
  | { kind: 'failed'; message: string; hint: string | null }

/** Whether the copies hold every part of the recordings the reel shows. */
export function covered(doc: ReelDoc, view: ProxyView): boolean {
  return doc.main.every((s) => {
    const parts = [{ media: s.media, from: s.in, to: s.out }]
    if (s.cam)
      parts.push({
        media: s.cam.media,
        from: Math.max(0, s.in - s.cam.offset),
        to: s.out - s.cam.offset,
      })
    return parts.every((p) => {
      if (doc.media[p.media]?.kind !== 'clip' || p.to <= 0) return true
      const copy = view.media[p.media]
      // A keyframe's worth of slack at each end, as the player allows.
      return !!copy && p.from >= copy.from - 500 && p.to <= copy.to + 500
    })
  })
}

function coverageKey(doc: ReelDoc): string {
  return doc.main
    .map(
      (s) =>
        `${doc.media[s.media]?.kind ?? 'none'}:${s.media}:${s.in}:${s.out}:${
          s.cam ? `${doc.media[s.cam.media]?.kind ?? 'none'}:${s.cam.media}:${s.cam.offset}` : ''
        }`,
    )
    .join('|')
}

export function useProxies(api: ReelsApi, jobs: Jobs) {
  const [all, setAll] = useState<Record<string, Preview>>({})
  const asked = useRef(new Map<string, string>())
  const epoch = useRef(0)

  useEffect(() => {
    epoch.current += 1
    asked.current.clear()
    setAll({})
    return () => {
      epoch.current += 1
    }
  }, [api])

  const put = useCallback((id: string, p: Preview) => setAll((a) => ({ ...a, [id]: p })), [])
  const fail = useCallback(
    (id: string, e: unknown) => put(id, { kind: 'failed', ...describeError(e) }),
    [put],
  )
  const add = jobs.add

  const ensure = useCallback(
    (id: string, doc: ReelDoc) => {
      const key = coverageKey(doc)
      if (asked.current.get(id) === key) return
      asked.current.set(id, key)
      const myEpoch = epoch.current
      api
        .proxy(id)
        .then(async (view) => {
          if (epoch.current !== myEpoch) return
          if (covered(doc, view)) return put(id, { kind: 'ready' })
          const job = await api.makeProxy(id)
          if (epoch.current !== myEpoch) return
          add(job)
          put(id, { kind: 'making', job: job.id })
        })
        .catch((e: unknown) => {
          if (epoch.current === myEpoch) fail(id, e)
        })
    },
    [api, add, put, fail],
  )

  useEffect(() => {
    for (const [id, p] of Object.entries(all)) {
      if (p.kind !== 'making') continue
      const job = jobs.jobs.find((j) => j.id === p.job)
      if (job?.state === 'done') put(id, { kind: 'ready' })
      else if (job?.state === 'failed' || job?.state === 'cancelled')
        put(id, {
          kind: 'failed',
          message: job.error?.message ?? "The preview couldn't be made.",
          hint: job.error?.hint ?? null,
        })
    }
  }, [all, jobs.jobs, put])

  const retry = useCallback(
    (id: string, doc: ReelDoc) => {
      asked.current.delete(id)
      setAll(({ [id]: _old, ...rest }) => rest)
      ensure(id, doc)
    },
    [ensure],
  )

  return { state: (id: string): Preview | undefined => all[id], ensure, retry }
}
