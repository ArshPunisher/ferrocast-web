import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CaretDown, CaretRight } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  describeError,
  formatMoney,
  relativeTime,
  tameText,
  tipMenuApi,
  tipMenuRequestTitle,
  type TipRequest,
  type TipRequestRefundState,
  type TipRequestsPage,
} from '@ferrocast/api'
import { Badge, Button, Skeleton, toast } from '@ferrocast/ui'
import { LoadError } from '../Panel'
import { useClient } from '../../lib/hooks'
import { suppressTipRequestToast, useLive } from '../../lib/store'

const EASE = [0.22, 1, 0.36, 1] as const
const PAGE_LIMIT = 50
const MAX_FETCH_LIMIT = 200

function requestKey(r: Pick<TipRequest, 'provider' | 'payment_id'>): string {
  return `${r.provider}:${r.payment_id}`
}

function refundBadge(
  state: TipRequestRefundState,
): { label: string; tone: 'warn' | 'danger' } | null {
  if (state === 'refunded') return { label: 'Refunded', tone: 'danger' }
  if (state === 'partial') return { label: 'Partly refunded', tone: 'warn' }
  if (state === 'disputed') return { label: 'Disputed', tone: 'danger' }
  return null
}

function mergeRequests(prev: TipRequest[], next: TipRequest[]): TipRequest[] {
  const out = [...prev]
  const indexByKey = new Map<string, number>()
  for (let i = 0; i < out.length; i++) {
    indexByKey.set(requestKey(out[i]!), i)
  }
  for (const r of next) {
    const k = requestKey(r)
    const idx = indexByKey.get(k)
    if (idx !== undefined) {
      out[idx] = r
    } else {
      indexByKey.set(k, out.length)
      out.push(r)
    }
  }
  return out
}

/** A list answer with the changes still on their way laid over it, the open count too. */
function withChanges(page: TipRequestsPage, changing: Map<string, TipRequest>): TipRequestsPage {
  if (changing.size === 0) return page
  let open_count = page.open_count
  const requests = page.requests.map((r) => {
    const to = changing.get(requestKey(r))
    if (!to || to.state === r.state) return r
    open_count += to.state === 'open' ? 1 : -1
    return to
  })
  return { ...page, requests, open_count: Math.max(0, open_count) }
}

function mergeFreshOverLater(fresh: TipRequest[], existing: TipRequest[]): TipRequest[] {
  const freshKeys = new Set(fresh.map(requestKey))
  const tail = existing.filter((r) => !freshKeys.has(requestKey(r)))
  return [...fresh, ...tail]
}

interface RequestsListState {
  rows: TipRequest[]
  nextCursor: string | null
}

export function RequestsPage({ onHasAny }: { onHasAny?: (hasAny: boolean) => void }) {
  const client = useClient()
  const reduce = useReducedMotion() ?? false
  const tipRequestsFrames = useLive((s) => s.tipRequestsFrames)
  const resyncs = useLive((s) => s.resyncs)
  const socket = useLive((s) => s.socket)

  const [listState, setListState] = useState<RequestsListState>({ rows: [], nextCursor: null })
  const requests = listState.rows
  const nextCursor = listState.nextCursor

  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadMoreFailed, setLoadMoreFailed] = useState(false)
  const [doneOpen, setDoneOpen] = useState(false)
  const [retryNonce, setRetryNonce] = useState(0)

  const mountedRef = useRef(true)
  const doneBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const doneToggleRef = useRef<HTMLButtonElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const loadedCountRef = useRef(0)
  const openCountRef = useRef(0)
  /** The "Load more" under way: only the one that set it may clear it. */
  const loadingMoreRef = useRef<object | null>(null)
  /** Rows on their way to Done or back: laid over whatever a list answer says meanwhile. */
  const changingRef = useRef(new Map<string, TipRequest>())
  /** List calls under way. */
  const listReadsRef = useRef(0)
  const reqSeqRef = useRef(0)
  const listGenRef = useRef(0)
  const loadMoreVersionRef = useRef(0)
  const onHasAnyRef = useRef(onHasAny)
  onHasAnyRef.current = onHasAny
  const pendingFocusRef = useRef<{ kind: 'doneBtn'; key: string } | { kind: 'doneToggle' } | null>(
    null,
  )

  loadedCountRef.current = requests.length

  const prevSignalsRef = useRef({
    frames: tipRequestsFrames,
    resyncs,
    socket,
  })
  const signalsSnapshotRef = useRef({
    frames: tipRequestsFrames,
    resyncs,
    socket,
  })
  signalsSnapshotRef.current = {
    frames: tipRequestsFrames,
    resyncs,
    socket,
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const fetchInitial = useCallback(
    async (silent: boolean) => {
      const seq = ++reqSeqRef.current
      listGenRef.current += 1
      const startLoadMoreVer = loadMoreVersionRef.current
      const trFrames = useLive.getState().tipRequestsFrames
      const limit = silent
        ? Math.min(Math.max(loadedCountRef.current, PAGE_LIMIT), MAX_FETCH_LIMIT)
        : PAGE_LIMIT

      listReadsRef.current += 1
      try {
        const answer = await tipMenuApi(client).requests({ limit })
        if (!mountedRef.current || seq !== reqSeqRef.current) return
        const page = withChanges(answer, changingRef.current)
        if (silent && loadMoreVersionRef.current !== startLoadMoreVer) {
          // A loadMore page finished while this refresh was in flight with a smaller limit; re-sync with full count.
          void fetchInitial(true)
          return
        }
        setListState((prev) => {
          if (silent && prev.rows.length > MAX_FETCH_LIMIT) {
            return {
              rows: mergeFreshOverLater(page.requests, prev.rows),
              nextCursor: page.next_cursor === null ? null : prev.nextCursor,
            }
          }
          return { rows: page.requests, nextCursor: page.next_cursor }
        })
        setLoadMoreFailed(false)
        setError(null)
        setLoaded(true)
        openCountRef.current = page.open_count
        useLive.getState().setTipRequests(page.open_count, trFrames)
        onHasAnyRef.current?.(page.requests.length > 0 || page.open_count > 0)
      } catch (err) {
        if (!mountedRef.current || seq !== reqSeqRef.current) return
        if (!silent) {
          setError(err)
          setLoaded(false)
        }
      } finally {
        listReadsRef.current -= 1
      }
    },
    [client],
  )

  useEffect(() => {
    const seq = ++reqSeqRef.current
    listGenRef.current += 1
    loadingMoreRef.current = null
    changingRef.current.clear()
    setLoadingMore(false)
    setLoadMoreFailed(false)
    setLoaded(false)
    setError(null)
    prevSignalsRef.current = { ...signalsSnapshotRef.current }
    const trFrames = useLive.getState().tipRequestsFrames

    void tipMenuApi(client)
      .requests({ limit: PAGE_LIMIT })
      .then((page) => {
        if (!mountedRef.current || seq !== reqSeqRef.current) return
        setListState({ rows: page.requests, nextCursor: page.next_cursor })
        setLoaded(true)
        openCountRef.current = page.open_count
        useLive.getState().setTipRequests(page.open_count, trFrames)
        onHasAnyRef.current?.(page.requests.length > 0 || page.open_count > 0)
      })
      .catch((err) => {
        if (!mountedRef.current || seq !== reqSeqRef.current) return
        setError(err)
      })
  }, [client, retryNonce])

  // Refresh quietly without losing scroll or focus on live `tip_requests` frames or socket reconnects.
  useEffect(() => {
    if (!loaded) return
    const prev = prevSignalsRef.current
    const frameBumped = tipRequestsFrames !== prev.frames
    const resyncBumped = resyncs !== prev.resyncs
    const socketReopened = socket === 'open' && prev.socket !== 'open'
    prevSignalsRef.current = { frames: tipRequestsFrames, resyncs, socket }
    if (frameBumped || resyncBumped || socketReopened) {
      void fetchInitial(true)
    }
  }, [fetchInitial, loaded, resyncs, socket, tipRequestsFrames])

  useEffect(() => {
    const target = pendingFocusRef.current
    if (!target) return
    pendingFocusRef.current = null
    if (target.kind === 'doneBtn') {
      doneBtnRefs.current.get(target.key)?.focus()
    } else if (target.kind === 'doneToggle') {
      doneToggleRef.current?.focus()
    }
  })

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMoreRef.current) return
    const gen = listGenRef.current
    const trFrames = useLive.getState().tipRequestsFrames
    const mine = {}
    loadingMoreRef.current = mine
    listReadsRef.current += 1
    setLoadingMore(true)
    setLoadMoreFailed(false)
    try {
      const answer = await tipMenuApi(client).requests({ limit: PAGE_LIMIT, cursor: nextCursor })
      if (!mountedRef.current || gen !== listGenRef.current) return
      const page = withChanges(answer, changingRef.current)
      loadMoreVersionRef.current += 1
      setListState((prev) => ({
        rows: mergeRequests(prev.rows, page.requests),
        nextCursor: page.next_cursor,
      }))
      openCountRef.current = page.open_count
      useLive.getState().setTipRequests(page.open_count, trFrames)
    } catch (err) {
      if (!mountedRef.current || gen !== listGenRef.current) return
      setLoadMoreFailed(true)
      toast({
        tone: 'error',
        message: describeError(err).message,
      })
    } finally {
      listReadsRef.current -= 1
      if (loadingMoreRef.current === mine) {
        loadingMoreRef.current = null
        if (mountedRef.current) setLoadingMore(false)
      }
    }
  }, [client, nextCursor])

  const openRows = useMemo(() => requests.filter((r) => r.state === 'open'), [requests])
  const doneRows = useMemo(() => requests.filter((r) => r.state === 'done'), [requests])
  const observeSentinel =
    Boolean(nextCursor) && !loadMoreFailed && (openRows.length > 0 || doneOpen)

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !observeSentinel || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void loadMore()
        }
      },
      { rootMargin: '120px' },
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [loadMore, observeSentinel])

  /** Puts one row and the open count to what was just asked for, or back. */
  const show = (row: TipRequest, count: 1 | -1) => {
    // Another PC's list since then: its count is not this row's.
    if (useLive.getState().conn?.client !== client) return
    const open = Math.max(0, useLive.getState().tipRequests + count)
    useLive.getState().setTipRequests(open)
    if (!mountedRef.current) return
    openCountRef.current = open
    const key = requestKey(row)
    setListState((prev) => ({
      ...prev,
      rows: prev.rows.map((r) => (requestKey(r) === key ? row : r)),
    }))
  }

  /** Marks a row done or open again: at once here, then on the PC. Answers with the saved row. */
  const change = async (from: TipRequest, to: TipRequest): Promise<TipRequest> => {
    const key = requestKey(from)
    const count = to.state === 'open' ? 1 : -1
    changingRef.current.set(key, to)
    show(to, count)
    const api = tipMenuApi(client)
    try {
      const saved =
        to.state === 'open'
          ? await api.openRequest(from.provider, from.payment_id)
          : await api.doneRequest(from.provider, from.payment_id)
      if (mountedRef.current && useLive.getState().conn?.client === client)
        setListState((prev) => ({
          ...prev,
          rows: prev.rows.map((r) => (requestKey(r) === key ? saved : r)),
        }))
      return saved
    } catch (err) {
      if (changingRef.current.get(key) === to) show(from, count === 1 ? -1 : 1)
      throw err
    } finally {
      if (changingRef.current.get(key) === to) {
        changingRef.current.delete(key)
        // A list asked for before this finished may still say the old thing: a new one replaces it.
        if (listReadsRef.current > 0 && mountedRef.current) void fetchInitial(true)
      }
    }
  }

  const undoDone = (saved: TipRequest) => {
    if (useLive.getState().conn?.client !== client) return
    const key = requestKey(saved)
    if (mountedRef.current && document.activeElement === doneToggleRef.current)
      pendingFocusRef.current = { kind: 'doneBtn', key }
    suppressTipRequestToast(saved.provider, saved.payment_id)
    change(saved, { ...saved, state: 'open', done_at: null }).catch((err) => {
      if (mountedRef.current && document.activeElement === doneBtnRefs.current.get(key))
        pendingFocusRef.current = { kind: 'doneToggle' }
      toast({ tone: 'error', message: describeError(err).message })
    })
  }

  const handleMarkDone = async (row: TipRequest, openIdx: number) => {
    const key = requestKey(row)
    const remainingOpen = openRows.filter((r) => requestKey(r) !== key)
    const nextTarget = remainingOpen[openIdx] ?? remainingOpen[openIdx - 1] ?? null
    const autoFocusTarget = nextTarget
      ? ({ kind: 'doneBtn', key: requestKey(nextTarget) } as const)
      : ({ kind: 'doneToggle' } as const)
    pendingFocusRef.current = autoFocusTarget

    try {
      const saved = await change(row, { ...row, state: 'done', done_at: Date.now() })
      if (!mountedRef.current) return
      toast({
        tone: 'ok',
        message: `Done: ${tameText(tipMenuRequestTitle(saved))}`,
        key: `tip-req-done:${key}`,
        action: { label: 'Undo', run: () => undoDone(saved) },
      })
    } catch (err) {
      const movedFocusEl =
        autoFocusTarget.kind === 'doneToggle'
          ? doneToggleRef.current
          : doneBtnRefs.current.get(autoFocusTarget.key)
      if (mountedRef.current && movedFocusEl && document.activeElement === movedFocusEl)
        pendingFocusRef.current = { kind: 'doneBtn', key }
      toast({ tone: 'error', message: describeError(err).message })
    }
  }

  if (error) {
    return <LoadError error={error} onRetry={() => setRetryNonce((n) => n + 1)} />
  }

  if (!loaded) {
    return (
      <div className="space-y-2.5" aria-busy="true" aria-label="Loading requests">
        <Skeleton className="h-[88px] w-full rounded-[12px]" />
        <Skeleton className="h-[88px] w-full rounded-[12px]" />
        <Skeleton className="h-[88px] w-full rounded-[12px]" />
      </div>
    )
  }

  if (requests.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-text-2" data-testid="requests-empty">
        No requests yet.
      </p>
    )
  }

  const renderRow = (r: TipRequest, openIdx: number | null) => {
    const k = requestKey(r)
    const viewer = tameText(r.viewer.trim()) || 'Anonymous'
    const title = tameText(tipMenuRequestTitle(r))
    const amountText = formatMoney({ minor: r.paid || r.price, currency: r.currency })
    const ago = relativeTime(r.created_at)
    const message = tameText(r.message)
    const refund = refundBadge(r.refund_state)

    return (
      <motion.li
        key={k}
        initial={reduce ? false : { opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, transition: { duration: 0 } }}
        transition={reduce ? { duration: 0 } : { duration: 0.2, ease: EASE }}
        className="rounded-[12px] border border-line bg-surface-2 px-3.5 py-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[14px] font-semibold text-text [overflow-wrap:anywhere]">
                {viewer}
              </span>
              <span className="sr-only">, </span>
              <span className="text-[13px] text-text-2 [overflow-wrap:anywhere]">{title}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-text-3">
              <span className="sr-only">, </span>
              <span className="font-mono font-semibold text-text tabular-nums">{amountText}</span>
              <span className="sr-only">, </span>
              <time dateTime={new Date(r.created_at).toISOString()}>{ago}</time>
              {refund && (
                <>
                  <span className="sr-only">, </span>
                  <Badge tone={refund.tone}>{refund.label}</Badge>
                </>
              )}
            </div>
          </div>

          {openIdx !== null && (
            <Button
              ref={(el) => {
                if (el) doneBtnRefs.current.set(k, el)
                else doneBtnRefs.current.delete(k)
              }}
              variant="secondary"
              size="sm"
              aria-label={`Mark ${viewer}'s ${title} done`}
              onClick={() => void handleMarkDone(r, openIdx)}
              className="min-h-[44px] shrink-0"
            >
              Done
            </Button>
          )}
        </div>

        {message && (
          <p className="mt-2 text-[14px] leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap text-text">
            {message}
          </p>
        )}
      </motion.li>
    )
  }

  return (
    <div className="space-y-4">
      {openRows.length > 0 && (
        <ul className="space-y-2.5" aria-label="Open requests">
          <AnimatePresence initial={false}>
            {openRows.map((r, idx) => renderRow(r, idx))}
          </AnimatePresence>
        </ul>
      )}

      {doneRows.length > 0 && (
        <section className="space-y-2.5">
          <button
            ref={doneToggleRef}
            type="button"
            aria-expanded={doneOpen}
            onClick={() => setDoneOpen((o) => !o)}
            className="flex min-h-[44px] w-full items-center gap-1.5 rounded-[10px] px-2 text-left text-[13.5px] font-semibold text-text-2 transition-colors duration-150 hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
          >
            {doneOpen ? (
              <CaretDown size={15} aria-hidden="true" />
            ) : (
              <CaretRight size={15} aria-hidden="true" />
            )}
            <span>Done ({doneRows.length})</span>
          </button>

          <AnimatePresence initial={false}>
            {doneOpen && (
              <motion.ul
                initial={reduce ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0 } }}
                transition={reduce ? { duration: 0 } : { duration: 0.18, ease: EASE }}
                className="space-y-2.5"
                aria-label="Done requests"
              >
                {doneRows.map((r) => renderRow(r, null))}
              </motion.ul>
            )}
          </AnimatePresence>
        </section>
      )}

      {nextCursor && (
        <div ref={sentinelRef} className="pt-1">
          <Button
            variant="secondary"
            busy={loadingMore}
            onClick={() => {
              setLoadMoreFailed(false)
              void loadMore()
            }}
            className="min-h-[44px] w-full"
          >
            Load more
          </Button>
        </div>
      )}
    </div>
  )
}
