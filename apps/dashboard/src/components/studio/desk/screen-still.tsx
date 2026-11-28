import { useEffect, useMemo, useRef, useState } from 'react'
import { WarningCircle } from '@phosphor-icons/react'
import { isAbortError, studioEngineApi } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { useLive } from '../../../lib/store'
import {
  STILL_REFRESH_MS,
  STILL_WIDTH,
  fetchSourceStill,
  getCachedStill,
  isStillCapable,
  peekStill,
  stillCacheKey,
} from './thumb-cache'

/** `stale`: a picture from an earlier visit, dimmed, until this visit's first frame arrives. */
export type StillState = 'idle' | 'loading' | 'loaded' | 'stale' | 'error' | 'unsupported'

/**
 * Lazily fetches ONE low-resolution still frame for a capture tile (display, window, camera, or
 * capture card) once visible, caches it across reopens, shows a skeleton while loading, renders
 * a clear error badge on failure, and aborts the HTTP request immediately on hide or close.
 *
 * `live` (the Add dialog's device tiles): a picture kept from an earlier visit is only a dimmed
 * placeholder, never shown as current; a frame taken now (`fresh`, past the engine's own cache
 * too) is asked for once at once. With `repeat` (the device is already open on the stage, so
 * its frames cost nothing) the next one is asked for a moment after each arrives for as long as
 * the tile is showing; without it the one frame stays, since every ask for a device that is not
 * open switches it on (a camera's light blinks).
 */
export function ScreenStill({
  id,
  label,
  window: win = false,
  kind = 'screen_capture',
  optionKey,
  refreshKey = 0,
  live = false,
  repeat = false,
  onStatusChange,
  compact = false,
}: {
  id: unknown
  label: string
  window?: boolean
  kind?: string
  optionKey?: string
  refreshKey?: number
  live?: boolean
  repeat?: boolean
  onStatusChange?: (status: StillState, retry: () => void) => void
  compact?: boolean
}) {
  const client = useLive((st) => st.conn?.client ?? null)
  const api = useMemo(() => (client ? studioEngineApi(client) : null), [client])
  const resolvedKey = optionKey ?? (win ? 'window' : 'display')
  const capable = isStillCapable(kind, resolvedKey)
  const cacheKey = stillCacheKey(kind, resolvedKey, id)

  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')
  const [retryCount, setRetryCount] = useState(0)
  const [result, setResult] = useState<{
    key: string
    status: StillState
    image: string | null
    error: string | null
  }>(() => {
    if (live) {
      const old = capable ? peekStill(cacheKey) : null
      return old
        ? { key: cacheKey, status: 'stale', image: old, error: null }
        : { key: cacheKey, status: capable ? 'idle' : 'unsupported', image: null, error: null }
    }
    const cached = capable ? getCachedStill(cacheKey) : null
    return cached
      ? { key: cacheKey, status: 'loaded', image: cached, error: null }
      : { key: cacheKey, status: capable ? 'idle' : 'unsupported', image: null, error: null }
  })

  const spot = useRef<HTMLSpanElement>(null)
  // The picture on show now, for the live loop to read without restarting.
  const shown = useRef<string | null>(null)
  // This visit's frame is in (for a tile that does not repeat, it is the only one asked for).
  const gotFresh = useRef('')
  const repeatRef = useRef(repeat)
  repeatRef.current = repeat
  const loadedForCurrentKey = result.key === cacheKey && result.status === 'loaded'

  useEffect(() => {
    if (!capable || !api) return
    const cached = !live && refreshKey === 0 && retryCount === 0 ? getCachedStill(cacheKey) : null
    if (cached) {
      setResult({ key: cacheKey, status: 'loaded', image: cached, error: null })
      return
    }
    const el = spot.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((entry) => entry.isIntersecting)
        setInView((prev) => {
          if (intersecting) return true
          // A tile already loaded stays in view for one that is only scrolled past, but a live
          // tile asks for frames only while it is really showing.
          return !live && prev && loadedForCurrentKey
        })
      },
      { rootMargin: '64px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [api, cacheKey, capable, live, loadedForCurrentKey, refreshKey, retryCount])

  // Live tiles: a frame taken now, then the next one a moment after each arrives. The old
  // picture stays (dimmed) until the first one is in, and a frame that fails to come keeps the
  // last good one rather than a badge; with nothing to show yet, an error is said and it stops.
  useEffect(() => {
    if (!live || !api || !capable || !inView) return
    // The one frame is in: scrolling away and back, or the page refreshing, asks for no more.
    const visit = `${cacheKey}:${refreshKey}:${retryCount}`
    let alive = true
    let timer: number | undefined
    let ac: AbortController | null = null
    // Looks again after a moment, but asks only for a device that is open on the stage (read
    // at that moment: this does not restart when the stage's devices are found).
    const next = (ms: number) => {
      if (alive) timer = window.setTimeout(tick, ms)
    }
    const tick = () => {
      if (!alive) return
      if (repeatRef.current) void run()
      else next(STILL_REFRESH_MS)
    }
    const run = async () => {
      // A tab nobody is looking at asks for nothing.
      if (typeof document !== 'undefined' && document.hidden) return next(STILL_REFRESH_MS)
      ac = new AbortController()
      try {
        const outcome = await fetchSourceStill({
          api,
          kind,
          optionKey: resolvedKey,
          value: id,
          width: STILL_WIDTH,
          signal: ac.signal,
          bypassCache: true,
          fresh: true,
        })
        if (!alive) return
        if (outcome.status === 'ok') {
          gotFresh.current = visit
          setResult({ key: cacheKey, status: 'loaded', image: outcome.image, error: null })
          next(STILL_REFRESH_MS)
          return
        }
        if (outcome.status === 'unsupported') {
          setResult({ key: cacheKey, status: 'unsupported', image: null, error: null })
          return
        }
        // Waiting (the camera is waking) or failed: keep what is showing, ask again.
        const kept = shown.current !== null
        if (!kept) {
          setResult(
            outcome.status === 'waiting'
              ? { key: cacheKey, status: 'loading', image: null, error: null }
              : { key: cacheKey, status: 'error', image: null, error: outcome.message },
          )
        }
        // Waiting is the camera still waking: ask again. A failure is asked again only when
        // the device is open anyway; otherwise the person has Retry.
        if (outcome.status === 'waiting')
          timer = window.setTimeout(() => void run(), STILL_REFRESH_MS * 2)
        else if (kept) next(STILL_REFRESH_MS * 2)
      } catch (err: unknown) {
        if (!alive || isAbortError(err)) return
        if (shown.current === null) {
          setResult({ key: cacheKey, status: 'error', image: null, error: 'Preview unavailable' })
        }
        next(STILL_REFRESH_MS * 2)
      }
    }
    // This visit's frame already in (scrolled away and back): it stays, and only a device open
    // on the stage is asked for again.
    const have = gotFresh.current === visit
    if (!have) {
      // Whatever is showing is old until this visit's first frame is in.
      setResult((prev) =>
        prev.key === cacheKey && prev.image
          ? { ...prev, status: 'stale' }
          : { key: cacheKey, status: 'loading', image: null, error: null },
      )
    }
    if (have && !repeatRef.current) next(STILL_REFRESH_MS)
    else void run()
    return () => {
      alive = false
      window.clearTimeout(timer)
      ac?.abort()
    }
  }, [api, cacheKey, capable, id, inView, kind, live, refreshKey, resolvedKey, retryCount])

  useEffect(() => {
    if (live || !api || !capable || !inView) return
    const bypass = refreshKey > 0 || retryCount > 0
    if (!bypass) {
      const cached = getCachedStill(cacheKey)
      if (cached) {
        setResult({ key: cacheKey, status: 'loaded', image: cached, error: null })
        return
      }
    }
    const ac = new AbortController()
    setResult((prev) =>
      prev.key === cacheKey && prev.status === 'loaded' && !bypass
        ? prev
        : { key: cacheKey, status: 'loading', image: null, error: null },
    )
    fetchSourceStill({
      api,
      kind,
      optionKey: resolvedKey,
      value: id,
      width: STILL_WIDTH,
      signal: ac.signal,
      bypassCache: bypass,
    })
      .then((outcome) => {
        if (ac.signal.aborted) return
        if (outcome.status === 'ok') {
          setResult({ key: cacheKey, status: 'loaded', image: outcome.image, error: null })
        } else if (outcome.status === 'unsupported') {
          setResult({ key: cacheKey, status: 'unsupported', image: null, error: null })
        } else {
          const message = outcome.status === 'error' ? outcome.message : 'No frame returned'
          setResult({ key: cacheKey, status: 'error', image: null, error: message })
        }
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted || isAbortError(err)) return
        setResult({ key: cacheKey, status: 'error', image: null, error: 'Preview unavailable' })
      })
    return () => {
      ac.abort()
    }
  }, [api, cacheKey, capable, id, inView, kind, live, refreshKey, resolvedKey, retryCount])

  const status: StillState = result.key === cacheKey ? result.status : 'idle'
  const src = result.key === cacheKey ? result.image : null
  const errorMsg = result.key === cacheKey ? result.error : null
  shown.current = src

  useEffect(() => {
    onStatusChange?.(status, () => setRetryCount((n) => n + 1))
  }, [onStatusChange, status])

  return (
    <span
      ref={spot}
      data-still-state={status}
      aria-busy={status === 'loading' || status === 'stale' || undefined}
      className="pointer-events-none absolute inset-0"
    >
      {status === 'loading' && !src && (
        <span
          aria-hidden
          className="fc-skeleton pointer-events-none absolute inset-0 bg-surface-3/65 motion-reduce:animate-none"
        />
      )}
      {src && (
        <img
          src={src}
          alt=""
          aria-label={undefined}
          decoding="async"
          title={label}
          className={cx(
            'pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-150 motion-reduce:transition-none',
            // An old picture is never shown as if it were current.
            status === 'stale' ? 'opacity-40 saturate-50' : 'opacity-100',
          )}
        />
      )}
      {status === 'error' && !src && (
        <span
          title={errorMsg ?? 'Preview unavailable'}
          className={cx(
            'pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-inset/90 text-danger',
            compact ? 'p-0.5' : 'px-2 text-center',
          )}
        >
          <WarningCircle size={compact ? 14 : 20} weight="fill" aria-hidden />
          {!compact && (
            <span className="rounded-full bg-surface-1/95 px-2 py-0.5 text-[12px] font-semibold text-danger shadow-xs">
              Unavailable
            </span>
          )}
        </span>
      )}
    </span>
  )
}
