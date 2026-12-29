import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  clipsApi,
  describeError,
  jobActive,
  layoutMain,
  reelsApi,
  type ImportedMedia,
  type ProxyView,
  type Reel,
  type ReelDoc,
} from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import { useClient } from '../../../lib/hooks'
import { go, leaveTo, setLeaveGuard } from '../../../lib/router'
import { useUnsavedWarning } from '../../../lib/unsaved'
import type { EditResult, SourceSize } from '../core/ops'
import type { PushHistoryOptions } from '../core/history'
import type { MediaPeaks } from '../core/silence'
import { createReelStore, type ReelStore } from '../core/store'
import { createClock, setClockSoloTracks, type ReelClock } from '../player'
import { useJobs } from '../review/use-jobs'
import {
  applyWordsToDoc,
  clearPendingWords,
  getPendingWords,
  hasSeenWordJob,
  markSeenWordJob,
  saveWordsToReel,
  setPendingWords,
  subscribePendingWords,
} from '../review/pending-words'
import { covered, useProxies } from '../review/use-proxies'
import { forgetPlace, rememberPlace } from '../review/place'
import type { EditorContext } from './context'
import { setCaptionsProps } from './ops'
import { usePacks } from './use-packs'

function allCovered(doc: ReelDoc, view: ProxyView): boolean {
  if (!covered(doc, view)) return false
  return doc.audio.every((a) => {
    if (!a.voice || doc.media[a.media]?.kind !== 'clip') return true
    const to = a.in + Math.round(a.dur * (a.speed ?? 1))
    if (to <= 0) return true
    const copy = view.media[a.media]
    return !!copy && a.in >= copy.from - 500 && to <= copy.to + 500
  })
}

export function useReelEditor(reelId: string) {
  const client = useClient()
  const api = useMemo(() => reelsApi(client), [client])
  const clips = useMemo(() => clipsApi(client), [client])
  const jobs = useJobs(clips)
  const proxies = useProxies(api, jobs)
  const packs = usePacks(api, jobs)

  const [store, setStore] = useState<ReelStore | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [sizes, setSizes] = useState<Record<string, SourceSize>>({})
  const [peaks, setPeaks] = useState<Record<string, MediaPeaks>>({})
  const [imported, setImported] = useState<ImportedMedia[]>([])
  const names = useMemo(() => Object.fromEntries(imported.map((m) => [m.id, m.name])), [imported])
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null)
  const [speechReady, setSpeechReady] = useState<boolean>(true)
  const [resolvingConflict, setResolvingConflict] = useState(false)

  // eslint-disable-next-line react-hooks/exhaustive-deps -- one clock per opened reel
  const clock = useMemo<ReelClock>(() => createClock(), [reelId])

  const say = useCallback((message: string) => {
    toast({ tone: 'info', message })
  }, [])

  const storeRef = useRef<ReelStore | null>(null)
  storeRef.current = store
  const reelMetaRef = useRef<{ id: string; clip: string | null } | null>(null)
  const openTokenRef = useRef<{ alive: boolean } | null>(null)
  const [wordsJobId, setWordsJobId] = useState<string | null>(null)
  const [wordsError, setWordsError] = useState<string | null>(null)
  const fetchedWordsJobRef = useRef<string | null>(null)
  const [pendingWordTick, setPendingWordTick] = useState(0)
  const reloadedMissingWordJobs = useRef(new Set<string>())
  useEffect(() => subscribePendingWords(client, () => setPendingWordTick((n) => n + 1)), [client])
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [firstProxyReady, setFirstProxyReady] = useState(false)
  const [playerEpoch, setPlayerEpoch] = useState(0)
  const [copies, setCopies] = useState(0)
  const proxyViewRef = useRef<ProxyView | null>(null)
  const prevProxyKindRef = useRef<string | undefined>(undefined)
  const checkedMainRef = useRef<ReelDoc['main'] | null>(null)
  const checkedAudioRef = useRef<ReelDoc['audio'] | null>(null)

  const loadImported = useCallback(async () => {
    try {
      const res = await api.media()
      setImported(res.media)
      setSizes((prev) => {
        const next = { ...prev }
        for (const m of res.media) {
          if (m.w && m.h) {
            next[m.id] = { w: m.w, h: m.h }
          }
        }
        return next
      })
    } catch {
      // Handled inside Yours panel when viewed
    }
  }, [api])

  const loadPeaks = useCallback(
    async (mediaId: string, mounted: { alive: boolean }) => {
      try {
        const res = await api.peaks(reelId, mediaId)
        if (!mounted.alive) return
        setPeaks((prev) => ({
          ...prev,
          [mediaId]: {
            rate: res.rate,
            startMs: res.from,
            peaks: res.peaks.map((v) => Math.max(0, Math.min(1, v / 100))),
          },
        }))
      } catch {
        // Peaks may not exist yet or in demo mode
      }
    },
    [api, reelId],
  )

  const loadMediaSizesAndPeaks = useCallback(
    async (doc: ReelDoc, mountedRef: { alive: boolean }) => {
      try {
        const view = await api.proxy(reelId)
        if (!mountedRef.alive) return
        setSizes((prev) => {
          const next = { ...prev }
          for (const [k, v] of Object.entries(view.media)) {
            if (v.w > 0 && v.h > 0) next[k] = { w: v.w, h: v.h }
          }
          return next
        })
      } catch {
        // Fallback probing below
      }

      const mediaIds = new Set<string>()
      for (const seg of doc.main) {
        mediaIds.add(seg.media)
        if (seg.cam) mediaIds.add(seg.cam.media)
      }

      for (const [key, ref] of Object.entries(doc.media)) {
        if (ref.kind === 'clip') {
          clips
            .probe(ref.ref)
            .then((p) => {
              if (!mountedRef.alive) return
              if (p.width && p.height) {
                setSizes((prev) =>
                  prev[key] ? prev : { ...prev, [key]: { w: p.width!, h: p.height! } },
                )
              }
            })
            .catch(() => {})
        }
      }

      await Promise.all([...mediaIds].map((mId) => loadPeaks(mId, mountedRef)))
    },
    [api, clips, reelId, loadPeaks],
  )

  // The app only knows the sounds of the saved reel, so a new one is asked for after its save.
  useEffect(() => {
    if (!store) return
    const mounted = { alive: true }
    // By key and file: after an undo, another file can get the same key.
    const asked = new Map<string, string | undefined>()
    const sync = (st: ReturnType<typeof store.getState>) => {
      if (st.dirty || st.saveState !== 'saved') return
      for (const { media } of st.doc.audio) {
        const file = st.doc.media[media]?.ref
        if (asked.has(media) && asked.get(media) === file) continue
        asked.set(media, file)
        void loadPeaks(media, mounted)
      }
    }
    sync(store.getState())
    const off = store.subscribe(sync)
    return () => {
      mounted.alive = false
      off()
    }
  }, [store, loadPeaks])

  // `proxies` is a new object on every render; its functions are not.
  const ensureProxy = proxies.ensure
  const retryProxy = proxies.retry

  const open = useCallback(() => {
    if (openTokenRef.current) openTokenRef.current.alive = false
    const token = { alive: true }
    openTokenRef.current = token
    reelMetaRef.current = null
    setLoading(true)
    setLoadError(null)
    api
      .open(reelId)
      .then((reel: Reel) => {
        if (!token.alive) return
        reelMetaRef.current = { id: reel.id, clip: reel.source?.clip ?? null }
        const created = createReelStore({
          id: reelId,
          doc: reel.doc,
          rev: reel.rev,
          onSave: async (doc, rev) => {
            const saved = await api.save(reelId, doc, rev)
            return { rev: saved.rev, doc: saved.doc }
          },
        })
        setStore((prev) => {
          prev?.getState().dispose()
          return created
        })
        ensureProxy(reelId, reel.doc)
        void loadMediaSizesAndPeaks(reel.doc, token)
        void loadImported()
        api
          .thumbnail(reelId)
          .then((res) => {
            if (token.alive && res.image) setThumbUrl(res.image)
          })
          .catch(() => {})
      })
      .catch((e: unknown) => {
        if (token.alive) {
          reelMetaRef.current = null
          setLoadError(e)
        }
      })
      .finally(() => {
        if (token.alive) setLoading(false)
      })

    api
      .list()
      .then((o) => {
        if (token.alive) setSpeechReady(o.speech_ready)
      })
      .catch(() => {})

    return () => {
      token.alive = false
    }
  }, [api, reelId, ensureProxy, loadMediaSizesAndPeaks, loadImported])

  useEffect(() => {
    const cancel = open()
    return () => {
      cancel()
      clock.pause()
      storeRef.current?.getState().dispose()
      setStore(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-open when reelId changes
  }, [reelId])

  // Mirror clock to store.setPlayhead without React re-renders, and stop at the reel end.
  useEffect(() => {
    if (!store) return
    const off = clock.subscribe((ms) => {
      const total = layoutMain(store.getState().doc.main).total
      if (clock.playing && ms >= total) {
        clock.pause()
        clock.seek(total)
        store.getState().setPlayhead(total)
        return
      }
      store.getState().setPlayhead(Math.min(total, Math.max(0, ms)))
    })
    return off
  }, [store, clock])

  // Track dirty/conflict/in-flight save for unload & in-app leave guard.
  const [dirty, setDirty] = useState(false)
  const [saveBusy, setSaveBusy] = useState(false)
  useEffect(() => {
    if (!store) {
      setDirty(false)
      setSaveBusy(false)
      return
    }
    const sync = (st: ReturnType<typeof store.getState>) => {
      setDirty(st.dirty)
      setSaveBusy(st.dirty || st.saveState === 'saving' || st.saveState === 'changed_elsewhere')
    }
    sync(store.getState())
    return store.subscribe(sync)
  }, [store])

  useUnsavedWarning(dirty)

  useEffect(() => {
    if (!store || !saveBusy) return
    return setLeaveGuard((to) => {
      const st = store.getState()
      if (st.saveState === 'changed_elsewhere') {
        say('Resolve the save conflict before leaving.')
        return true
      }
      void st.flushSave().then((saved) => {
        if (saved) leaveTo(to)
        else say('Could not save changes yet.')
      })
      return true
    })
  }, [store, saveBusy, say])

  const leave = useCallback(async () => {
    clock.pause()
    const st = storeRef.current?.getState()
    if (st && (st.dirty || st.saveState === 'saving' || st.saveState === 'changed_elsewhere')) {
      const saved = await st.flushSave()
      if (!saved) {
        say('Could not save changes yet.')
        return
      }
    }
    const meta = reelMetaRef.current
    if (meta?.clip) rememberPlace(meta.clip, meta.id)
    else forgetPlace()
    go({ name: 'reels' })
  }, [clock, say])

  const reloadFromServer = useCallback(async () => {
    const targetStore = storeRef.current
    if (!targetStore) return
    setResolvingConflict(true)
    try {
      const fresh = await api.open(reelId)
      if (storeRef.current !== targetStore) return
      targetStore.getState().reload({ doc: fresh.doc, rev: fresh.rev })
      say('Loaded the latest version.')
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setResolvingConflict(false)
    }
  }, [api, reelId, say])

  const keepMine = useCallback(async () => {
    const targetStore = storeRef.current
    if (!targetStore) return
    setResolvingConflict(true)
    try {
      const fresh = await api.open(reelId)
      if (storeRef.current !== targetStore) return
      targetStore.setState({ rev: fresh.rev, saveState: 'saving', saveError: null })
      const ok = await targetStore.getState().flushSave()
      if (ok) say('Saved your version.')
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setResolvingConflict(false)
    }
  }, [api, reelId, say])

  const applyOp = useCallback(
    (fn: (doc: ReelDoc) => EditResult, opts?: PushHistoryOptions): EditResult => {
      const s = storeRef.current
      if (!s) return { ok: false, reason: 'The reel is still loading.' }
      const res = s.getState().apply(fn, opts)
      if (!res.ok) say(res.reason)
      return res
    },
    [say],
  )

  const uploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files)
      if (list.length === 0) return
      setMediaError(null)
      setUploading({ done: 0, total: list.length })
      let completed = 0
      for (const file of list) {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
        if (ext === 'webm' || ext === 'mkv') {
          setMediaError(`"${file.name}" uses ${ext.toUpperCase()}, which can't be added.`)
          completed++
          setUploading({ done: completed, total: list.length })
          continue
        }
        try {
          const item = await api.addMedia(file, file.name)
          setImported((prev) => [item, ...prev.filter((x) => x.id !== item.id)])
          if (item.w && item.h) {
            setSizes((prev) => ({ ...prev, [item.id]: { w: item.w!, h: item.h! } }))
          }
        } catch (e) {
          const d = describeError(e)
          setMediaError([d.message, d.hint].filter(Boolean).join(' '))
        }
        completed++
        setUploading({ done: completed, total: list.length })
      }
      setUploading(null)
    },
    [api],
  )

  const wordsJob =
    jobs.jobs.find((j) => j.id === wordsJobId) ??
    jobs.jobs.find((j) => j.kind === 'words' && jobActive(j)) ??
    null

  useEffect(() => {
    setWordsJobId(null)
    setWordsError(null)
    fetchedWordsJobRef.current = null
    setThumbUrl(null)
    setFirstProxyReady(false)
    setPlayerEpoch(0)
    proxyViewRef.current = null
    prevProxyKindRef.current = undefined
    checkedMainRef.current = null
    setProxyMetaError(null)
    remakeEpochPendingRef.current = false
  }, [reelId])

  const [proxyMetaError, setProxyMetaError] = useState<string | null>(null)
  const [proxyMetaNonce, setProxyMetaNonce] = useState(0)
  const remakeEpochPendingRef = useRef(false)
  const firstProxyReadyRef = useRef(firstProxyReady)
  firstProxyReadyRef.current = firstProxyReady

  const proxyState = proxies.state(reelId)
  const proxyKindRef = useRef(proxyState?.kind)
  proxyKindRef.current = proxyState?.kind
  const proxyJob =
    proxyState?.kind === 'making' && proxyState.job
      ? (jobs.jobs.find((j) => j.id === proxyState.job) ?? null)
      : null

  // Gate initial ReelPlayer until first proxy covers the doc, and quietly refresh on remakes.
  useEffect(() => {
    const kind = proxyState?.kind
    const prev = prevProxyKindRef.current
    prevProxyKindRef.current = kind

    if (prev === 'making' && kind === 'ready') {
      remakeEpochPendingRef.current = true
    }
    if (kind !== 'ready') {
      if (kind === 'making') setProxyMetaError(null)
      return
    }
    let alive = true
    const currentStore = storeRef.current
    setProxyMetaError(null)
    api
      .proxy(reelId)
      .then((view) => {
        if (!alive) return
        setProxyMetaError(null)
        proxyViewRef.current = view
        const currentDoc = storeRef.current?.getState().doc
        if (currentDoc && !allCovered(currentDoc, view)) {
          retryProxy(reelId, currentDoc)
          return
        }
        const bumpRemakeEpoch = remakeEpochPendingRef.current && storeRef.current === currentStore
        remakeEpochPendingRef.current = false
        setCopies((n) => n + 1)
        setFirstProxyReady((wasReady) => {
          if (wasReady && bumpRemakeEpoch && storeRef.current === currentStore) {
            setPlayerEpoch((e) => e + 1)
          }
          return true
        })
      })
      .catch((e: unknown) => {
        if (!alive) return
        const msg = describeError(e).message || 'Could not load preview.'
        if (firstProxyReadyRef.current) {
          say(msg)
        } else {
          setProxyMetaError(msg)
        }
      })
    return () => {
      alive = false
    }
  }, [api, reelId, proxyState?.kind, proxyMetaNonce, retryProxy, say])

  // Sync editor-only solo track state to the player clock bus live without mutating ReelDoc.
  useEffect(() => {
    if (!store) return
    setClockSoloTracks(clock, store.getState().soloTracks)
    return store.subscribe((st, prev) => {
      if (st.soloTracks !== prev.soloTracks) setClockSoloTracks(clock, st.soloTracks)
    })
  }, [store, clock])

  // Watch saved trims/segments/voice clips reaching past the existing proxy copy and remake quietly after save.
  useEffect(() => {
    if (!store || !firstProxyReady) return
    checkedMainRef.current = store.getState().doc.main
    checkedAudioRef.current = store.getState().doc.audio
    return store.subscribe((st) => {
      if (st.dirty || st.saveState !== 'saved') return
      if (st.doc.main === checkedMainRef.current && st.doc.audio === checkedAudioRef.current) return
      checkedMainRef.current = st.doc.main
      checkedAudioRef.current = st.doc.audio
      const view = proxyViewRef.current
      if (!view) return
      if (!allCovered(st.doc, view) && proxyKindRef.current !== 'making') {
        retryProxy(reelId, st.doc)
      }
    })
  }, [store, firstProxyReady, reelId, retryProxy])

  useEffect(() => {
    if (!wordsJob || (wordsJobId && wordsJob.id !== wordsJobId)) return
    if (wordsJob.state === 'cancelled') {
      setWordsJobId(null)
    } else if (wordsJob.state === 'failed') {
      const msg = [wordsJob.error?.message, wordsJob.error?.hint].filter(Boolean).join(' ')
      setWordsError(msg || 'Could not make captions.')
      setWordsJobId(null)
    } else if (wordsJob.state === 'done' && fetchedWordsJobRef.current !== wordsJob.id) {
      fetchedWordsJobRef.current = wordsJob.id
      const targetStore = storeRef.current
      api
        .words(reelId)
        .then((res) => {
          if (targetStore && storeRef.current === targetStore) {
            const out = targetStore
              .getState()
              .apply((cur) => setCaptionsProps(cur, { on: true, words: res.words }))
            if (!out.ok) say(out.reason)
          }
          clearPendingWords(client, reelId)
        })
        .catch((e: unknown) => {
          const d = describeError(e)
          setWordsError([d.message, d.hint].filter(Boolean).join(' '))
        })
        .finally(() => setWordsJobId(null))
    }
  }, [wordsJob, wordsJobId, api, client, reelId, say])

  // Finish pending caption word jobs started elsewhere (e.g. Review -> Edit another reel).
  const reloadJobs = jobs.reload
  useEffect(() => {
    const pending = getPendingWords(client)
    for (const [targetId, entry] of Object.entries(pending)) {
      if (!entry.job || entry.fetching) continue
      const j = jobs.jobs.find((x) => x.id === entry.job)
      if (j) markSeenWordJob(client, j.id)
      if (!j) {
        if (!jobs.offline && !reloadedMissingWordJobs.current.has(entry.job)) {
          reloadedMissingWordJobs.current.add(entry.job)
          void reloadJobs()
        } else if (!jobs.offline && hasSeenWordJob(client, entry.job)) {
          clearPendingWords(client, targetId)
        }
        continue
      }
      if (j.state === 'cancelled' || j.state === 'failed') {
        clearPendingWords(client, targetId)
        continue
      }
      if (j.state !== 'done') continue
      if (targetId === reelId) {
        if (fetchedWordsJobRef.current === j.id) {
          clearPendingWords(client, targetId)
          continue
        }
        const targetStore = storeRef.current
        if (!targetStore) continue
        fetchedWordsJobRef.current = j.id
        setPendingWords(client, targetId, { ...entry, fetching: true })
        void api
          .words(reelId)
          .then(({ words }) => {
            if (storeRef.current === targetStore) {
              targetStore.getState().apply((cur) => {
                const patched = applyWordsToDoc(cur, words, entry.look)
                return setCaptionsProps(patched, { on: true, words })
              })
            } else {
              return saveWordsToReel(client, api, targetId, words, entry.look).then(() => {})
            }
          })
          .catch(() => {})
          .finally(() => clearPendingWords(client, targetId))
      } else {
        setPendingWords(client, targetId, { ...entry, fetching: true })
        void api
          .words(targetId)
          .then(({ words }) => saveWordsToReel(client, api, targetId, words, entry.look))
          .catch(() => {})
          .finally(() => clearPendingWords(client, targetId))
      }
    }
  }, [api, client, jobs.jobs, jobs.offline, loading, pendingWordTick, reelId, reloadJobs])

  const startWordsJob = useCallback(async () => {
    setWordsError(null)
    try {
      const j = await api.makeWords(reelId)
      jobs.add(j)
      setWordsJobId(j.id)
    } catch (e) {
      const d = describeError(e)
      setWordsError([d.message, d.hint].filter(Boolean).join(' '))
    }
  }, [api, reelId, jobs])

  const ctx = useMemo<EditorContext | null>(() => {
    if (!store) return null
    return {
      api,
      reelId,
      store,
      clock,
      sizes,
      copies,
      names,
      peaks,
      say,
    }
  }, [api, reelId, store, clock, sizes, copies, names, peaks, say])

  return {
    api,
    clips,
    jobs,
    proxies,
    packs,
    store,
    clock,
    ctx,
    sizes,
    peaks,
    imported,
    mediaError,
    uploading,
    speechReady,
    wordsJob,
    wordsError,
    startWordsJob,
    cancelWordsJob: () => {
      if (wordsJob) jobs.cancel(wordsJob.id)
    },
    thumbUrl,
    proxyState,
    proxyJob,
    proxyMetaError,
    firstProxyReady,
    playerEpoch: playerEpoch + packs.installs,
    retryProxy: () => {
      if (proxyMetaError) {
        setProxyMetaError(null)
        setProxyMetaNonce((n) => n + 1)
        return
      }
      const currentDoc = storeRef.current?.getState().doc
      if (currentDoc) proxies.retry(reelId, currentDoc)
    },
    loading,
    loadError,
    resolvingConflict,
    retryOpen: open,
    reloadImported: loadImported,
    uploadFiles,
    clearMediaError: () => setMediaError(null),
    leave,
    reloadFromServer,
    keepMine,
    applyOp,
    say,
    refreshSpeechReady: () => {
      api
        .list()
        .then((o) => setSpeechReady(o.speech_ready))
        .catch(() => {})
    },
  }
}

export type ReelEditorState = ReturnType<typeof useReelEditor>
