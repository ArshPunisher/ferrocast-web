// The moments of the recording, in a list (a strip on narrow windows).

import { useEffect, useRef, useState } from 'react'
import { CheckCircle, XCircle } from '@phosphor-icons/react'
import { clipLength, type ReelSummary, type ReelsApi } from '@ferrocast/api'
import { Skeleton } from '@ferrocast/ui'
import { noFocus } from './info-panel'

const thumbCache = new WeakMap<ReelsApi, Map<string, string>>()
const thumbPending = new WeakMap<ReelsApi, Map<string, Promise<string | null>>>()

export function cachedThumb(api: ReelsApi, id: string): string | null {
  return thumbCache.get(api)?.get(id) ?? null
}

export function loadThumb(api: ReelsApi, id: string): Promise<string | null> {
  const cached = cachedThumb(api, id)
  if (cached) return Promise.resolve(cached)
  let pending = thumbPending.get(api)
  if (!pending) {
    pending = new Map()
    thumbPending.set(api, pending)
  }
  const existing = pending.get(id)
  if (existing) return existing
  const req = api
    .thumbnail(id)
    .then((t) => {
      let map = thumbCache.get(api)
      if (!map) {
        map = new Map()
        thumbCache.set(api, map)
      }
      map.set(id, t.image)
      return t.image
    })
    .catch(() => null)
    .finally(() => {
      pending?.delete(id)
    })
  pending.set(id, req)
  return req
}

export function ReelThumb({ api, id }: { api: ReelsApi; id: string }) {
  const [image, setImage] = useState<string | null>(() => cachedThumb(api, id))
  useEffect(() => {
    setImage(cachedThumb(api, id))
    let alive = true
    void loadThumb(api, id).then((img) => {
      if (alive && img) setImage(img)
    })
    return () => {
      alive = false
    }
  }, [api, id])
  return <span className="rv-qt">{image && <img src={image} alt="" />}</span>
}

export function Queue({
  api,
  reels,
  current,
  failedIds,
  onPick,
}: {
  api: ReelsApi
  reels: ReelSummary[]
  current: string | null
  failedIds?: ReadonlySet<string> | undefined
  onPick: (id: string) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  // On narrow windows the list is a strip: keep the reel on screen in sight.
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [current])
  return (
    <ul ref={list} className="rv-queue" aria-label="Moments">
      {reels.map((r) => {
        const failed = !!failedIds?.has(r.id)
        const state = failed ? 'Keep failed' : r.keep === null ? '' : r.keep ? 'Kept' : 'Skipped'
        return (
          <li key={r.id}>
            <button
              type="button"
              className="rv-qi"
              data-reel={r.id}
              data-keep={String(r.keep)}
              data-failed={failed ? 'true' : undefined}
              aria-current={current === r.id || undefined}
              onMouseDown={noFocus}
              onClick={() => onPick(r.id)}
            >
              <ReelThumb api={api} id={r.id} />
              <span className="rv-qtext">
                <strong>{r.title}</strong>
                <small>{clipLength(r.dur)}</small>
              </span>
              {r.keep === true && (
                <CheckCircle size={20} weight="fill" className="rv-kept" aria-hidden="true" />
              )}
              {r.keep === false && <XCircle size={20} className="rv-skipped" aria-hidden="true" />}
              {failed && r.keep === null && (
                <XCircle size={20} className="rv-bad" aria-hidden="true" />
              )}
              {state && <span className="sr-only">{state}</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function QueueSkeleton() {
  return (
    <div className="rv-queue" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="rv-qi">
          <Skeleton className="rv-qt" />
          <span className="rv-qtext">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="mt-2 h-3 w-10" />
          </span>
        </div>
      ))}
    </div>
  )
}
