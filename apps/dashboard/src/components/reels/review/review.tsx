// Reels: the moments found in a recording, one at a time. Keep or skip each (buttons or the
// arrow keys), change its title, layout and captions, then export what was kept.

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  AnimatePresence,
  MotionConfigContext,
  motion,
  useIsPresent,
  useReducedMotion,
} from 'motion/react'
import {
  ArrowCounterClockwise,
  ArrowLeft,
  Check,
  FilmStrip,
  Package,
  Pause,
  Play,
  UploadSimple,
  X,
} from '@phosphor-icons/react'
import {
  clipsApi,
  describeError,
  goliveApi,
  jobActive,
  layoutMain,
  reelsApi,
  studioEngineApi,
  type FfmpegState,
  type Reel,
  type ReelDoc,
  type ReelSummary,
  type ReelsApi,
  type SpeechModel,
} from '@ferrocast/api'
import { Button, Skeleton, toast } from '@ferrocast/ui'
import { useAccount, useAccountAt } from '../../../lib/account-status'
import { isEffectivePro } from '../../../lib/effective-pro'
import { useClient, useResource } from '../../../lib/hooks'
import { useProLiveAt, useProStatus } from '../../../lib/pro-status'
import { go } from '../../../lib/router'
import { LoadError } from '../../Panel'
import type { LayoutPreset, SourceSize } from '../core/ops'
import { ExportView, type Export } from './export-view'
import { FindScreen } from './find-screen'
import { InfoPanel, InfoSkeleton, noFocus, type CaptionsState } from './info-panel'
import { withCaptionLook, withLayout, type CaptionLook } from './looks'
import { addressReelId, fileName, recordingIds, recordingName } from './names'
import {
  applyWordsToDoc,
  clearPendingWords,
  getPendingWords,
  hasSeenWordJob,
  markSeenWordJob,
  saveWordsToReel,
  setPendingWords,
  subscribePendingWords,
  type PendingWordEntry,
} from './pending-words'
import { Preview, createClock, type ReelClock } from './player-slot'
import { Queue, QueueSkeleton, cachedThumb, loadThumb } from './queue'
import { useDocs } from './use-docs'
import { useJobs } from './use-jobs'
import { useProxies, type Preview as PreviewState } from './use-proxies'
import './review.css'

const FULL_HD: SourceSize = { w: 1920, h: 1080 }

/** Kept while the editor is open, so coming back lands on the same moment. */
const memory: { recording: string | null; reel: string | null } = { recording: null, reel: null }

export function forgetPlace() {
  memory.recording = null
  memory.reel = null
}

interface Step {
  id: string
  keep: boolean | null
}

const nextUndecided = (list: ReelSummary[], from: string): string | null => {
  const at = list.findIndex((r) => r.id === from)
  const after = [...list.slice(at + 1), ...list.slice(0, Math.max(0, at))]
  return after.find((r) => r.keep === null)?.id ?? null
}

const lengthOf = (r: { dur?: number | undefined }) => (r.dur === undefined ? {} : { dur: r.dur })

/** A key that belongs to a field or a dialog is not ours. */
function elsewhere(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (document.querySelector('dialog[open], [role="dialog"]:not([aria-hidden="true"])')) {
    return true
  }
  return !!t?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
}

export function Review() {
  const client = useClient()
  const reels = useMemo(() => reelsApi(client), [client])
  const clips = useMemo(() => clipsApi(client), [client])
  const overview = useResource(() => reels.list(), [reels])
  const library = useResource(() => clips.list(), [clips])
  const jobs = useJobs(clips)
  const data = overview.data
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const setOverview = overview.set
  const onSaved = useCallback(
    (r: Reel) => {
      setOverview((o) => ({
        ...o!,
        reels: o!.reels.map((x) =>
          x.id === r.id
            ? { ...x, title: r.title, rev: r.rev, dur: r.dur, exported: r.exported }
            : x,
        ),
      }))
    },
    [setOverview],
  )
  const docs = useDocs(reels, onSaved)

  // ------------------------------------------------ which recording, which moment
  const [addressedReel, setAddressedReel] = useState<string | null>(() =>
    typeof location === 'undefined' ? null : addressReelId(location.hash),
  )
  const [picked, setPicked] = useState<string | null>(() =>
    addressedReel ? null : memory.recording,
  )
  const [chosen, setChosen] = useState<string | null | undefined>(
    () => addressedReel ?? memory.reel ?? undefined,
  )
  useEffect(() => {
    const onHash = () => {
      const next = addressReelId(location.hash)
      if (!next) return
      setAddressedReel(next)
      setPicked(null)
      setChosen(next)
      // Another recording may open: its undo steps and export results start fresh, as in `pick`.
      setUndo([])
      setShowExports(false)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const recordings = useMemo(
    () => recordingIds(library.data?.clips ?? [], data?.reels ?? []),
    [library.data, data],
  )
  const addressedClip = useMemo(() => {
    if (!addressedReel || !data?.reels) return null
    const target = data.reels.find((r) => r.id === addressedReel)
    return target?.source && recordings.includes(target.source.clip) ? target.source.clip : null
  }, [addressedReel, data, recordings])
  const recording =
    picked && recordings.includes(picked) ? picked : (addressedClip ?? recordings[0] ?? null)
  const list = useMemo(
    () =>
      (data?.reels ?? [])
        .filter((r) => (r.source ? r.source.clip === recording : recording === recordings[0]))
        .sort((a, b) => b.score - a.score),
    [data, recording, recordings],
  )
  // `null` is "all done"; unknown or unset is the first one still to decide.
  const current =
    chosen === null
      ? null
      : (list.find((r) => r.id === chosen) ?? list.find((r) => r.keep === null) ?? null)
  const currentId = current?.id ?? null
  const loading = (!data && !overview.error) || (!library.data && !library.error)
  useEffect(() => {
    if (loading) return
    memory.recording = recording
    memory.reel = currentId
  }, [loading, recording, currentId])

  const openDoc = docs.open
  const upNext = currentId ? nextUndecided(list, currentId) : null
  useEffect(() => {
    if (currentId) openDoc(currentId)
    if (upNext) openDoc(upNext)
  }, [currentId, upNext, openDoc])
  const doc = currentId ? (docs.docs[currentId] ?? null) : null

  // The small copies the player plays, made before it opens (the next one ahead of time).
  const proxies = useProxies(reels, jobs)
  const ensureProxy = proxies.ensure
  const upDoc = upNext ? docs.docs[upNext] : undefined
  useEffect(() => {
    if (currentId && doc) ensureProxy(currentId, doc)
    if (upNext && upDoc) ensureProxy(upNext, upDoc)
  }, [currentId, doc, upNext, upDoc, ensureProxy])
  const preview = currentId ? proxies.state(currentId) : undefined

  // Picture sizes (probing each distinct clip file, including separate camera recordings) and length.
  const probeEpoch = useRef(0)
  const probedClips = useRef<Record<string, { size: SourceSize; ms: number | null }>>({})
  const probePending = useRef<Record<string, Promise<void>>>({})
  const [probeMs, setProbeMs] = useState<Record<string, number | null>>({})
  useEffect(() => {
    probeEpoch.current += 1
    probedClips.current = {}
    probePending.current = {}
    setProbeMs({})
    return () => {
      probeEpoch.current += 1
    }
  }, [clips])

  const ensureProbe = useCallback(
    (clipRef: string): Promise<void> => {
      if (probedClips.current[clipRef]) return Promise.resolve()
      if (probePending.current[clipRef]) return probePending.current[clipRef]!
      const myEpoch = probeEpoch.current
      const p = clips
        .probe(clipRef)
        .then((res) => {
          if (probeEpoch.current !== myEpoch) return
          const size = res.width && res.height ? { w: res.width, h: res.height } : FULL_HD
          const ms = res.duration_ms ?? null
          probedClips.current[clipRef] = { size, ms }
          setProbeMs((m) => ({ ...m, [clipRef]: ms }))
        })
        .catch(() => {
          if (probeEpoch.current === myEpoch) {
            probedClips.current[clipRef] = { size: FULL_HD, ms: null }
          }
        })
        .finally(() => {
          if (probeEpoch.current === myEpoch) delete probePending.current[clipRef]
        })
      probePending.current[clipRef] = p
      return p
    },
    [clips],
  )

  useEffect(() => {
    const refs = new Set<string>()
    if (recording) refs.add(recording)
    for (const d of [doc, upDoc]) {
      if (!d) continue
      for (const m of Object.values(d.media)) {
        if (m.kind === 'clip') refs.add(m.ref)
      }
    }
    for (const ref of refs) void ensureProbe(ref)
  }, [recording, doc, upDoc, ensureProbe])

  // ------------------------------------------------ the player's clock
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new clock for each moment
  const clock = useMemo<ReelClock>(() => createClock(), [currentId])
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    setPlaying(clock.playing)
    const off = clock.subscribe(() => setPlaying(clock.playing))
    return () => {
      off()
      clock.pause()
    }
  }, [clock])
  const length = useRef(0)
  length.current = doc ? layoutMain(doc.main).total : (current?.dur ?? 0)
  const canPlay = !!doc && preview?.kind === 'ready'
  const togglePlay = useCallback(() => {
    if (!canPlay) return
    if (clock.playing) return clock.pause()
    // The player stops at the end: Play starts it again.
    if (clock.ms >= length.current) clock.seek(0)
    clock.play()
  }, [canPlay, clock])

  // ------------------------------------------------ keep, skip, undo
  const [undo, setUndo] = useState<Step[]>([])
  const [dir, setDir] = useState(0)
  const [said, setSaid] = useState<{ text: string; n: number }>({ text: '', n: 0 })
  const say = useCallback((text: string) => setSaid((s) => ({ text, n: s.n + 1 })), [])
  const [keepFailed, setKeepFailed] = useState<Record<string, string>>({})
  const keepFailedRef = useRef(keepFailed)
  keepFailedRef.current = keepFailed
  const failedIdSet = useMemo(() => new Set(Object.keys(keepFailed)), [keepFailed])
  const clearKeepFailed = useCallback((id: string) => {
    setKeepFailed((f) => {
      if (!(id in f)) return f
      const { [id]: _old, ...rest } = f
      keepFailedRef.current = rest
      return rest
    })
  }, [])
  const sending = useRef<Promise<unknown>>(Promise.resolve())
  const pendingSendCount = useRef(0)
  const batchKeepFailed = useRef(false)
  const reloadOverview = overview.reload
  const setKeep = useCallback(
    (id: string, keep: boolean | null) =>
      setOverview((o) => ({
        ...o!,
        reels: o!.reels.map((r) => (r.id === id ? { ...r, keep } : r)),
      })),
    [setOverview],
  )
  // One after another, so a quick undo can't arrive before what it undoes.
  const send = useCallback(
    (id: string, keep: boolean | null, back: () => void) => {
      pendingSendCount.current += 1
      sending.current = sending.current
        .then(async () => {
          await reels.decide(id, keep)
          if (alive.current) clearKeepFailed(id)
        })
        .catch((e: unknown) => {
          if (keep === true) batchKeepFailed.current = true
          if (!alive.current) return
          const d = describeError(e)
          const msg = d.message || 'Could not save decision.'
          toast({ tone: 'error', message: msg, hint: d.hint })
          if (keep === true) {
            keepFailedRef.current = { ...keepFailedRef.current, [id]: msg }
            setKeepFailed(keepFailedRef.current)
          }
          back()
          reloadOverview()
        })
        .finally(() => {
          pendingSendCount.current = Math.max(0, pendingSendCount.current - 1)
        })
    },
    [reels, reloadOverview, clearKeepFailed],
  )
  const decide = useCallback(
    (keep: boolean) => {
      if (!current) return
      const { id, keep: before, title } = current
      clearKeepFailed(id)
      const next = nextUndecided(list, id)
      setDir(keep ? 1 : -1)
      setKeep(id, keep)
      setUndo((u) => [...u, { id, keep: before }])
      setChosen(next)
      say(`${keep ? 'Kept' : 'Skipped'} ${title}.`)
      send(id, keep, () => {
        setKeep(id, keep && before === true ? null : before)
        setUndo((u) => u.filter((s) => s.id !== id))
        setChosen(id)
      })
    },
    [current, list, say, send, setKeep, clearKeepFailed],
  )
  const undoLast = useCallback(() => {
    const step = undo.at(-1)
    if (!step) return
    clearKeepFailed(step.id)
    const prevKeep = list.find((r) => r.id === step.id)?.keep ?? null
    setDir(0)
    setUndo((u) => u.slice(0, -1))
    setKeep(step.id, step.keep)
    setChosen(step.id)
    say('Undone.')
    send(step.id, step.keep, () => {
      setKeep(step.id, prevKeep)
    })
  }, [undo, list, say, send, setKeep, clearKeepFailed])

  // ------------------------------------------------ finding
  const [find, setFind] = useState<{ job: string; clip: string } | null>(null)
  const [nothing, setNothing] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const seenFindId = useRef<string | null>(null)
  const activeFind = jobs.jobs.find((j) => j.kind === 'find' && jobActive(j))
  if (find) seenFindId.current = find.job
  else if (activeFind) seenFindId.current = activeFind.id
  const trackedFindId = find?.job ?? seenFindId.current
  const findJob =
    (trackedFindId ? jobs.jobs.find((j) => j.id === trackedFindId) : undefined) ?? activeFind
  const addJob = jobs.add
  const startFind = async () => {
    if (!recording || starting || findJobActive) return
    setStarting(true)
    setNothing(null)
    try {
      const job = await reels.find(recording)
      if (!alive.current) return
      addJob(job)
      seenFindId.current = job.id
      setFind({ job: job.id, clip: recording })
    } catch (e) {
      if (!alive.current) return
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      if (alive.current) setStarting(false)
    }
  }
  const findState = findJob?.state
  useEffect(() => {
    if (!trackedFindId) return
    if (findState === 'cancelled') {
      seenFindId.current = null
      setFind(null)
      return
    }
    if (findState === 'failed') {
      seenFindId.current = null
      return
    }
    if (findState !== 'done') return
    let mounted = true
    const clip = find?.clip ?? recording
    reels
      .list()
      .then((o) => {
        if (!mounted) return
        seenFindId.current = null
        setOverview(o)
        if (clip && !o.reels.some((r) => r.source?.clip === clip)) setNothing(clip)
        setChosen(undefined)
        setFind(null)
      })
      .catch(() => {
        if (!mounted) return
        seenFindId.current = null
        setFind(null)
        reloadOverview()
      })
    return () => {
      mounted = false
    }
  }, [trackedFindId, findState, find, recording, reels, setOverview, reloadOverview])

  // ------------------------------------------------ captions
  type WritingEntry = PendingWordEntry
  const [writingByReel, setWritingByReel] = useState<Record<string, WritingEntry>>(() =>
    getPendingWords(client),
  )
  const writingRef = useRef<Record<string, WritingEntry>>(writingByReel)
  useEffect(() => {
    const sync = () => {
      const next = getPendingWords(client)
      writingRef.current = next
      setWritingByReel(next)
    }
    sync()
    return subscribePendingWords(client, sync)
  }, [client])

  const clearWriting = useCallback(
    (reelId: string) => {
      clearPendingWords(client, reelId)
      if (!writingRef.current[reelId]) return
      const { [reelId]: _old, ...rest } = writingRef.current
      writingRef.current = rest
      setWritingByReel(rest)
    },
    [client],
  )
  const change = docs.change
  const layoutPending = useRef(new Set<Promise<void>>())
  const applyLayout = useCallback(
    (reelId: string, curDoc: ReelDoc, l: LayoutPreset): Promise<void> => {
      const task = (async () => {
        const refs = [
          ...new Set(
            Object.values(curDoc.media)
              .filter((m) => m.kind === 'clip')
              .map((m) => m.ref),
          ),
        ]
        const missing = refs.filter((r) => !probedClips.current[r])
        if (missing.length > 0) await Promise.all(missing.map((r) => ensureProbe(r)))
        if (!alive.current) return
        const sizes: Record<string, SourceSize> = {}
        for (const [k, m] of Object.entries(curDoc.media)) {
          if (m.kind === 'clip') sizes[k] = probedClips.current[m.ref]?.size ?? FULL_HD
        }
        change(reelId, (d) => withLayout(d, l, sizes))
      })()
      layoutPending.current.add(task)
      void task.finally(() => layoutPending.current.delete(task))
      return task
    },
    [ensureProbe, change],
  )
  const onCaptions = (look: CaptionLook) => {
    if (!currentId || !doc) return
    if (writingRef.current[currentId] && !doc.captions?.words.length) return
    change(currentId, (d) => withCaptionLook(d, look))
    if (doc.captions?.words.length || !data?.speech_ready) return
    const targetId = currentId
    setPendingWords(client, targetId, { job: null, look })
    writingRef.current = { ...writingRef.current, [targetId]: { job: null, look } }
    setWritingByReel(writingRef.current)
    reels
      .makeWords(targetId)
      .then((j) => {
        markSeenWordJob(client, j.id)
        setPendingWords(client, targetId, { job: j.id, look })
        if (!alive.current) return
        addJob(j)
        writingRef.current = { ...writingRef.current, [targetId]: { job: j.id, look } }
        setWritingByReel(writingRef.current)
      })
      .catch((e: unknown) => {
        clearPendingWords(client, targetId)
        if (!alive.current) return
        clearWriting(targetId)
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
      })
  }
  useEffect(() => {
    for (const [reelId, entry] of Object.entries(writingByReel)) {
      if (!entry.job || entry.fetching) continue
      const j = jobs.jobs.find((x) => x.id === entry.job)
      if (j) markSeenWordJob(client, j.id)
      if (!j) {
        if (hasSeenWordJob(client, entry.job) || !jobs.offline) clearWriting(reelId)
        continue
      }
      if (j.state === 'cancelled') {
        clearWriting(reelId)
        continue
      }
      if (j.state === 'failed') {
        toast({
          tone: 'error',
          message: j.error?.message ?? "The captions couldn't be written.",
          hint: j.error?.hint ?? null,
        })
        clearWriting(reelId)
        continue
      }
      if (j.state !== 'done') continue
      const nextEntry: WritingEntry = { ...entry, fetching: true }
      setPendingWords(client, reelId, nextEntry)
      writingRef.current = { ...writingRef.current, [reelId]: nextEntry }
      setWritingByReel(writingRef.current)
      const fallbackLook = entry.look
      reels
        .words(reelId)
        .then(async ({ words }) => {
          if (alive.current) {
            change(reelId, (d) => applyWordsToDoc(d, words, fallbackLook))
          } else {
            await saveWordsToReel(client, reels, reelId, words, fallbackLook)
          }
          clearWriting(reelId)
        })
        .catch((e: unknown) => {
          clearWriting(reelId)
          if (!alive.current) return
          const d = describeError(e)
          toast({ tone: 'error', message: d.message, hint: d.hint })
        })
    }
  }, [client, writingByReel, jobs.jobs, jobs.offline, reels, change, clearWriting])

  // The speech model, when there is none yet.
  const speech = useMemo(() => studioEngineApi(client), [client])
  const [model, setModel] = useState<SpeechModel | null>(null)
  const needModel = data ? !data.speech_ready : false
  useEffect(() => {
    if (!needModel) return
    let cancelled = false
    speech
      .speechModels()
      .then((m) => {
        if (cancelled) return
        const base = m.find((x) => x.id === 'base') ?? null
        setModel(base)
        if (base?.state === 'ready') reloadOverview()
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [needModel, speech, reloadOverview])
  const fetching = model?.state === 'downloading'
  useEffect(() => {
    if (!fetching) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const poll = () => {
      speech
        .speechModels()
        .then((m) => {
          if (cancelled) return
          const base = m.find((x) => x.id === 'base') ?? null
          setModel(base)
          if (base?.state === 'ready') reloadOverview()
          if (base?.state === 'failed') {
            toast({
              tone: 'error',
              message: "The download didn't finish.",
              hint: base.reason ?? null,
            })
            return
          }
          if (base?.state === 'downloading') timer = setTimeout(poll, 1000)
        })
        .catch(() => {
          if (!cancelled) timer = setTimeout(poll, 1000)
        })
    }
    timer = setTimeout(poll, 1000)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [fetching, speech, reloadOverview])
  const getModel = () => {
    speech
      .fetchSpeechModel('base')
      .then((m) => {
        if (!alive.current) return
        const base = m.find((x) => x.id === 'base') ?? null
        setModel(base)
        if (base?.state === 'ready') reloadOverview()
      })
      .catch((e: unknown) => {
        if (!alive.current) return
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
      })
  }
  const writingAny = Object.keys(writingByReel).length > 0
  const captions: CaptionsState =
    currentId && writingByReel[currentId]
      ? { kind: 'writing' }
      : needModel
        ? { kind: 'no-model', busy: fetching, percent: model?.percent ?? null, onGet: getModel }
        : { kind: 'ready' }

  // ------------------------------------------------ export
  const [exports, setExports] = useState<Export[]>([])
  const [showExports, setShowExports] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(new Set())
  const retryingRef = useRef(new Set<string>())
  const kept = list.filter((r) => r.keep === true)
  const keptRef = useRef(kept)
  keptRef.current = kept
  // What has a file of its newest version, or is being made into one, isn't exported twice.
  const clipOf = (r: ReelSummary) =>
    r.exported && library.data?.clips.some((c) => c.id === r.exported) ? r.exported : undefined
  const making = (id: string) =>
    exports.find((x) => x.reel === id && jobs.jobs.some((j) => j.id === x.job && jobActive(j)))
  const toExport = kept.filter((r) => !clipOf(r) && !making(r.id)).length
  const exportOne = async (r: {
    id: string
    title: string
    dur?: number | undefined
  }): Promise<Export> => {
    try {
      const job = await reels.export(r.id, { name: fileName(r.title) })
      if (alive.current) addJob(job)
      return { reel: r.id, title: r.title, ...lengthOf(r), job: job.id, error: null }
    } catch (e) {
      return { reel: r.id, title: r.title, ...lengthOf(r), job: null, error: describeError(e) }
    }
  }
  const exportAll = async () => {
    if (exporting || showExports || writingAny) return
    setExporting(true)
    clock.pause()
    const hadPendingSend = pendingSendCount.current > 0
    if (hadPendingSend) batchKeepFailed.current = false
    if (layoutPending.current.size > 0) {
      await Promise.all([...layoutPending.current])
      if (!alive.current) return
    }
    await sending.current
    if (!alive.current) return
    const readyKept = keptRef.current
    const savedOk = await docs.flush(readyKept.map((r) => r.id))
    if (!alive.current) return
    if (
      !savedOk ||
      (hadPendingSend && batchKeepFailed.current) ||
      readyKept.length === 0 ||
      readyKept.some((r) => r.id in keepFailedRef.current)
    ) {
      setExporting(false)
      return
    }
    const made: Export[] = []
    // A title typed a moment ago is in the open copy before it is in the list.
    for (const r of readyKept) {
      if (!alive.current) return
      const title = docs.docs[r.id]?.title ?? r.title
      const running = making(r.id)
      const clip = clipOf(r)
      if (running) made.push(running)
      else if (clip) made.push({ reel: r.id, title, dur: r.dur, job: null, clip, error: null })
      else made.push(await exportOne({ id: r.id, title, dur: r.dur }))
    }
    if (!alive.current) return
    setExports(made)
    setShowExports(true)
    setExporting(false)
  }
  const retry = async (id: string) => {
    if (retryingRef.current.has(id)) return
    const item = exports.find((x) => x.reel === id)
    if (!item) return
    retryingRef.current.add(id)
    setRetrying(new Set(retryingRef.current))
    try {
      const made = await exportOne({ id, title: item.title, ...lengthOf(item) })
      if (!alive.current) return
      setExports((all) => all.map((x) => (x.reel === id ? made : x)))
    } finally {
      retryingRef.current.delete(id)
      if (alive.current) setRetrying(new Set(retryingRef.current))
    }
  }
  // A finished export is a new file: the library is read again so it can be sent, and its reel
  // has it now.
  const finished = exports.filter(
    (x) => jobs.jobs.find((j) => j.id === x.job)?.state === 'done',
  ).length
  const reloadLibrary = library.reload
  useEffect(() => {
    if (!finished) return
    reloadLibrary()
    reels
      .list()
      .then((now) => {
        const made = new Map(now.reels.map((r) => [r.id, r.exported]))
        if (!alive.current) return
        // A finished export means the list was loaded.
        setOverview((o) => ({
          ...o!,
          reels: o!.reels.map((r) => ({ ...r, exported: made.get(r.id) ?? r.exported })),
        }))
      })
      .catch(() => {}) // The export is done either way; the list has it the next time it loads.
  }, [finished, reloadLibrary, reels, setOverview])

  // ------------------------------------------------ keys & navigation
  const leaving = useRef(false)
  const navigateAfterFlush = useCallback(
    async (target: Parameters<typeof go>[0]) => {
      if (leaving.current) return
      leaving.current = true
      clock.pause()
      try {
        if (layoutPending.current.size > 0) await Promise.all([...layoutPending.current])
        await Promise.all([docs.flush(), sending.current])
      } finally {
        leaving.current = false
        if (alive.current) go(target)
      }
    },
    [clock, docs],
  )
  const edit = useCallback(() => {
    if (currentId) void navigateAfterFlush({ name: 'reels', id: currentId })
  }, [currentId, navigateAfterFlush])
  const reviewing = !showExports && !exporting && !!current && !!data?.ffmpeg_ready
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || showExports || exporting || elsewhere(e)) return
      const z = e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey) && !e.shiftKey
      if (z || (e.key.toLowerCase() === 'u' && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault()
        undoLast()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey || !reviewing) return
      if (e.key === ' ') {
        // A button reached with the keyboard is pressed by Space, as everywhere.
        if ((e.target as HTMLElement | null)?.closest?.('button, a')) return
        e.preventDefault()
        togglePlay()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        if (!e.repeat) decide(e.key === 'ArrowRight')
      } else if (e.key.toLowerCase() === 'e') {
        e.preventDefault()
        edit()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [reviewing, showExports, exporting, undoLast, togglePlay, decide, edit])

  // ------------------------------------------------ Pro
  const proView = useProStatus()
  const account = useAccount()
  const pro = isEffectivePro(proView, account, {
    proLiveAt: useProLiveAt(),
    accountAt: useAccountAt(),
  })

  const appReduce = useContext(MotionConfigContext).reducedMotion === 'always'
  const reduce = useReducedMotion() || appReduce

  // ------------------------------------------------ what is on screen
  // Done but not read back yet still counts, so the button doesn't flash in between.
  const finding =
    !!findJob &&
    (jobActive(findJob) ||
      (findJob.state === 'done' && (!!find || findJob.id === seenFindId.current)))
  const findJobActive = finding
  const pick = (clip: string) => {
    if (finding || starting) return
    seenFindId.current = null
    setAddressedReel(null)
    setPicked(clip)
    setChosen(undefined)
    setUndo([])
    setFind(null)
    setShowExports(false)
  }
  let body
  if ((overview.error && !data) || (library.error && !library.data)) {
    body = (
      <div className="rv-state">
        <LoadError
          error={overview.error ?? library.error}
          onRetry={() => {
            overview.reload()
            library.reload()
          }}
        />
      </div>
    )
  } else if (loading) {
    body = (
      <div className="rv-main" aria-busy="true" aria-label="Loading reels" role="status">
        <QueueSkeleton />
        <div className="rv-hero" aria-hidden="true">
          <div className="rv-deck">
            <Skeleton className="rv-reel" />
          </div>
          <div className="rv-acts">
            <Skeleton className="rv-big" />
            <Skeleton className="rv-big" />
          </div>
        </div>
        <InfoSkeleton />
      </div>
    )
  } else if (showExports) {
    body = (
      <ExportView
        api={clips}
        reels={reels}
        items={exports}
        jobs={jobs}
        library={library.data}
        retrying={retrying}
        onRetry={(id) => void retry(id)}
        onBack={() => setShowExports(false)}
      />
    )
  } else if (!recording) {
    body = (
      <State title="No recordings yet">
        <Button variant="primary" onClick={() => go({ name: 'studio', section: 'golive' })}>
          Open Studio
        </Button>
      </State>
    )
  } else if (!data!.ffmpeg_ready) {
    body = <NeedsFfmpeg onReady={reloadOverview} />
  } else if (finding || !list.length) {
    const shown = (finding && find?.clip) || recording
    const failed = !finding && find && findJob?.state === 'failed' && find.clip === recording
    body = (
      <FindScreen
        clips={clips}
        library={library.data!.clips}
        recordings={recordings}
        recording={shown}
        length={probedClips.current[shown]?.ms ?? probeMs[shown] ?? null}
        progress={finding ? findJob.progress : null}
        offline={jobs.offline}
        problem={
          failed
            ? {
                message: findJob.error?.message ?? "Finding moments didn't work.",
                hint: findJob.error?.hint ?? null,
              }
            : !finding && nothing === recording
              ? { message: 'No moments found in this recording', hint: null }
              : null
        }
        starting={starting}
        onPick={pick}
        onFind={() => void startFind()}
        onCancel={() => findJob && jobs.cancel(findJob.id)}
      />
    )
  } else {
    body = (
      <motion.div
        className="rv-main"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <Queue
          api={reels}
          reels={list}
          current={currentId}
          failedIds={failedIdSet}
          onPick={(id) => {
            setDir(0)
            setChosen(id)
          }}
        />
        <section className="rv-hero" aria-label="Preview">
          <div className="rv-deck">
            <AnimatePresence initial={false} custom={dir}>
              {current ? (
                <motion.div
                  key={current.id}
                  className="rv-reel"
                  data-current={current.id}
                  custom={dir}
                  variants={{
                    in: reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95 },
                    on: { opacity: 1, scale: 1, x: 0, rotate: 0 },
                    out: (d: number) =>
                      reduce || !d
                        ? { opacity: 0 }
                        : { opacity: 0, x: `${d * 70}%`, rotate: d * 7 },
                  }}
                  initial="in"
                  animate="on"
                  exit="out"
                  transition={{ duration: reduce ? 0.12 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                >
                  <ReelCard
                    api={reels}
                    reelId={current.id}
                    doc={doc}
                    preview={preview}
                    isCurrent={current.id === currentId}
                    failed={docs.failed[current.id]}
                    clock={clock}
                    playing={playing}
                    onRetryProxy={() => doc && proxies.retry(current.id, doc)}
                    onRetryDoc={() => openDoc(current.id)}
                    onTogglePlay={togglePlay}
                    onProblem={(message) => toast({ tone: 'error', message })}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="done"
                  className="rv-done"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  <FilmStrip size={34} aria-hidden="true" />
                  <h2>All reviewed</h2>
                  <p>{kept.length} kept</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="rv-acts">
            <button
              type="button"
              className="rv-undo"
              aria-label="Undo"
              title="Undo (U)"
              disabled={!undo.length}
              onMouseDown={noFocus}
              onClick={undoLast}
            >
              <ArrowCounterClockwise size={20} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="rv-big rv-skip"
              aria-keyshortcuts="ArrowLeft"
              disabled={!current}
              onMouseDown={noFocus}
              onClick={() => decide(false)}
            >
              <X size={20} aria-hidden="true" />
              Skip
            </button>
            <button
              type="button"
              className="rv-big rv-keep"
              aria-keyshortcuts="ArrowRight"
              disabled={!current}
              onMouseDown={noFocus}
              onClick={() => decide(true)}
            >
              <Check size={20} aria-hidden="true" />
              Keep
            </button>
          </div>
          {current && keepFailed[current.id] && (
            <p role="alert" className="rv-problem">
              Could not keep {current.title}. {keepFailed[current.id]}
            </p>
          )}
        </section>
        {current ? (
          <InfoPanel
            key={current.id}
            api={reels}
            reel={current}
            doc={doc}
            pro={pro}
            captions={captions}
            onTitle={(title) => change(current.id, (d) => ({ ...d, title }))}
            onLayout={(l: LayoutPreset) => {
              if (doc) void applyLayout(current.id, doc, l)
            }}
            onCaptions={onCaptions}
            onEdit={edit}
          />
        ) : (
          <div className="rv-info" />
        )}
      </motion.div>
    )
  }

  return (
    <div className="rv-shell">
      <header className="rv-top">
        <button
          type="button"
          className="rv-ib"
          aria-label="Back to clips"
          title="Back to clips"
          onClick={() => void navigateAfterFlush({ name: 'studio', section: 'clips' })}
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <h1>Reels</h1>
        {recording && (
          <select
            className="rv-source"
            aria-label="Recording"
            disabled={finding || starting}
            value={recording}
            onChange={(e) => {
              pick(e.target.value)
              e.currentTarget.blur()
            }}
          >
            {recordings.map((r) => (
              <option key={r} value={r}>
                {recordingName(r)}
              </option>
            ))}
          </select>
        )}
        <span className="rv-sp" />
        <button
          type="button"
          className="rv-ib rv-res"
          aria-label="Resources"
          title="Resources"
          onClick={() => void navigateAfterFlush({ name: 'reels', resources: true })}
        >
          <Package size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="rv-primary"
          disabled={!kept.length || exporting || showExports || !data?.ffmpeg_ready || writingAny}
          aria-busy={exporting}
          onClick={() => void exportAll()}
        >
          <UploadSimple size={18} aria-hidden="true" />
          {kept.length && !toExport ? 'Exported' : `Export ${toExport || ''}`.trim()}
        </button>
      </header>
      {body}
      <p className="sr-only" role="status">
        <span key={said.n}>{said.text}</span>
      </p>
    </div>
  )
}

function ReelCard({
  api,
  reelId,
  doc,
  preview,
  isCurrent,
  failed,
  clock,
  playing,
  onRetryProxy,
  onRetryDoc,
  onTogglePlay,
  onProblem,
}: {
  api: ReelsApi
  reelId: string
  doc: ReelDoc | null
  preview: PreviewState | undefined
  isCurrent: boolean
  failed: unknown
  clock: ReelClock
  playing: boolean
  onRetryProxy: () => void
  onRetryDoc: () => void
  onTogglePlay: () => void
  onProblem: (msg: string) => void
}) {
  const present = useIsPresent()
  const [thumb, setThumb] = useState<string | null>(() => cachedThumb(api, reelId))
  useEffect(() => {
    if (present) return
    let mounted = true
    void loadThumb(api, reelId).then((img) => {
      if (mounted && img) setThumb(img)
    })
    return () => {
      mounted = false
    }
  }, [present, api, reelId])

  // Exiting cards drop the live player right away so media decoders aren't held during exit animation.
  if (!present) {
    return thumb ? (
      <img className="rv-still" src={thumb} alt="" />
    ) : (
      <Skeleton className="h-full w-full" />
    )
  }

  if (preview?.kind === 'failed' && isCurrent) {
    return (
      <div className="rv-broken" role="alert">
        <p>
          <strong>{preview.message}</strong> {preview.hint}
        </p>
        <Button variant="outline" onClick={onRetryProxy}>
          Try again
        </Button>
      </div>
    )
  }
  if (doc && preview?.kind === 'ready') {
    return (
      <>
        <Preview
          api={api}
          reelId={reelId}
          doc={doc}
          clock={clock}
          className="rv-player"
          onProblem={onProblem}
        />
        <button
          type="button"
          className="rv-play"
          aria-label={playing ? 'Pause' : 'Play'}
          onMouseDown={noFocus}
          onClick={onTogglePlay}
        >
          <span aria-hidden="true" data-on={!playing || undefined}>
            {playing ? <Pause size={26} weight="fill" /> : <Play size={26} weight="fill" />}
          </span>
        </button>
      </>
    )
  }
  if (failed) {
    return (
      <div className="rv-broken">
        <LoadError error={failed} onRetry={onRetryDoc} />
      </div>
    )
  }
  return (
    <>
      <Skeleton className="h-full w-full" />
      {preview?.kind === 'making' && (
        <p role="status" className="rv-making">
          Getting the preview ready
        </p>
      )}
    </>
  )
}

function State({
  title,
  text,
  children,
}: {
  title: string
  text?: string | undefined
  children: React.ReactNode
}) {
  return (
    <div className="rv-state">
      <FilmStrip size={34} aria-hidden="true" />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  )
}

function NeedsFfmpeg({ onReady }: { onReady: () => void }) {
  const client = useClient()
  const api = useMemo(() => goliveApi(client), [client])
  const [f, setF] = useState<FfmpegState | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const ask = useCallback(() => {
    api
      .getFfmpeg()
      .then((s) => {
        if (!alive.current) return
        setF(s)
        if (s.state === 'ready') onReady()
      })
      .catch((e: unknown) => {
        if (!alive.current) return
        const d = describeError(e)
        setF({ state: 'failed', reason: d.message })
        toast({ tone: 'error', message: d.message, hint: d.hint })
      })
  }, [api, onReady])
  const downloading = f?.state === 'downloading'
  useEffect(() => {
    if (!downloading) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const poll = () => {
      api
        .getFfmpeg()
        .then((s) => {
          if (cancelled) return
          setF(s)
          if (s.state === 'ready') {
            onReady()
            return
          }
          if (s.state === 'downloading') timer = setTimeout(poll, 1500)
        })
        .catch((e: unknown) => {
          if (cancelled) return
          const d = describeError(e)
          setF({ state: 'failed', reason: d.message })
          toast({ tone: 'error', message: d.message, hint: d.hint })
        })
    }
    timer = setTimeout(poll, 1500)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [downloading, api, onReady])
  return (
    <State
      title="FFmpeg isn’t installed"
      text={
        f?.state === 'failed'
          ? f.reason
          : f?.state === 'unsupported'
            ? 'Install it from ffmpeg.org, then check again.'
            : undefined
      }
    >
      <Button variant="primary" busy={downloading} onClick={ask}>
        {f?.state === 'unsupported'
          ? 'Check again'
          : f?.state === 'failed'
            ? 'Try again'
            : 'Get FFmpeg'}
      </Button>
      {downloading && <p role="status">Getting FFmpeg, {f.percent}%</p>}
    </State>
  )
}
