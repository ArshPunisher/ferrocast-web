import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from 'react'
import { describeError, type FerroClient } from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import { useLive } from './store'

export function useClient(): FerroClient {
  const conn = useLive((s) => s.conn)
  if (!conn) throw new Error('No connection yet')
  return conn.client
}

export interface Resource<T> {
  data: T | null
  error: unknown
  loading: boolean
  reload: () => void
  set: (v: T | ((prev: T | null) => T)) => void
}

/** Loads data once (and on `reload`), keeping the last good value while reloading. */
export function useResource<T>(
  load: (c: FerroClient) => Promise<T>,
  deps: unknown[] = [],
  opts: { enabled?: boolean; initialData?: T | null } = {},
): Resource<T> {
  const enabled = opts.enabled ?? true
  const initialData = opts.initialData ?? null
  const client = useClient()
  const [data, setData] = useState<T | null>(initialData)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(enabled && initialData === null)
  const [nonce, setNonce] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load
  const skipInitialRef = useRef(initialData !== null)
  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }
    if (skipInitialRef.current) {
      skipInitialRef.current = false
      return
    }
    let alive = true
    setLoading(true)
    loadRef
      .current(client)
      .then((v) => {
        if (!alive) return
        setData(v)
        setError(null)
      })
      .catch((e: unknown) => {
        if (alive) setError(e)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, nonce, enabled, ...deps])
  const reload = useCallback(() => setNonce((n) => n + 1), [])
  const set = useCallback((v: T | ((prev: T | null) => T)) => {
    setData((prev) => (typeof v === 'function' ? (v as (p: T | null) => T)(prev) : v))
  }, [])
  return { data, error, loading, reload, set }
}

/**
 * Runs an action, tracks busy state, and turns any failure into a toast with the engine's
 * own copy and hint. Resolves with the result, or undefined if it failed.
 *
 * `once`: a second call with the same key while the first is still running does nothing
 * (resolves undefined at once). For buttons that start or stop something: a double click
 * started it twice. Off by default: a slider saving on every step needs every call.
 */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const running = useRef(new Set<string>())
  const run = useCallback(
    async <T>(
      key: string,
      fn: () => Promise<T>,
      opts: {
        success?: string | ((v: T) => string | null)
        quiet?: boolean
        once?: boolean
        describe?: (e: unknown) => { message: string; hint: string | null }
      } = {},
    ): Promise<T | undefined> => {
      if (opts.once && running.current.has(key)) return undefined
      running.current.add(key)
      setBusy(key)
      try {
        const v = await fn()
        const msg = typeof opts.success === 'function' ? opts.success(v) : opts.success
        if (msg) toast({ tone: 'ok', message: msg })
        return v
      } catch (e) {
        if (!opts.quiet) {
          const d = (opts.describe ?? describeError)(e)
          toast({ tone: 'error', message: d.message, hint: d.hint })
        }
        return undefined
      } finally {
        running.current.delete(key)
        setBusy(null)
      }
    },
    [],
  )
  return { busy, run }
}

/** Wraps a call that returns nothing so `run` can report success as `true`. */
export async function done(p: Promise<unknown>): Promise<true> {
  await p
  return true
}

/** Re-renders every `ms` so relative times stay fresh. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() =>
    typeof matchMedia === 'function' ? matchMedia(q).matches : false,
  )
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    on()
    return () => mq.removeEventListener('change', on)
  }, [q])
  return m
}

/**
 * The newest `size` items, except while keyboard focus is inside the list: then the window
 * stops dropping its oldest rows, so the row holding focus never disappears under the
 * reader (focus would fall back to the page). New rows still arrive at the end.
 */
export function useFocusHeldTail<T extends { id: string }>(
  list: T[],
  size: number,
): {
  items: T[]
  hold: { onFocus: () => void; onBlur: (e: FocusEvent<HTMLElement>) => void }
} {
  const [from, setFrom] = useState<string | null>(null)
  const items = useMemo(() => {
    if (from !== null) {
      const i = list.findIndex((x) => x.id === from)
      if (i >= 0) return list.slice(i)
    }
    return list.slice(-size)
  }, [list, size, from])
  const first = items[0]?.id ?? null
  const hold = useMemo(
    () => ({
      onFocus: () => setFrom((f) => f ?? first),
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFrom(null)
      },
    }),
    [first],
  )
  return { items, hold }
}
