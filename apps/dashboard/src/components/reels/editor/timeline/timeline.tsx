import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import {
  describeError,
  layoutMain,
  segmentLen,
  type AudioItem,
  type Ms,
  type PackAsset,
  type ReelDoc,
  type Segment,
  type TrackId,
} from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { useStore } from 'zustand'
import {
  addAudio,
  addMarker,
  addOverlay,
  addText,
  deleteMarker,
  detachSegmentSound,
  editCaptionWordText,
  getAudioSyncOffset,
  isTrackLocked,
  linkAudioToSegment,
  moveAudio,
  moveOverlay,
  moveSegment,
  moveText,
  pasteClipboardItems,
  setCaptionWordTime,
  setSegmentVolume,
  setTransition,
  splitAudio,
  splitOverlay,
  splitSegment,
  slipClip,
  splitText,
  syncLinkedAudio,
  trimAudio,
  trimOverlay,
  trimSegment,
  trimText,
  unlinkAudio,
  updateMarker,
  updateTrackProps,
  buildClipboardFromSelection,
  duplicateSelection,
  type EditResult,
} from '../../core/ops'
import { isSoundTrackId } from '../../core/validate'
import {
  collectSnapTargets,
  DEFAULT_SNAP_THRESHOLD_PX,
  roundToFrame,
  snapSpan,
  snapTime,
} from '../../core/snap'
import type { SelectionItem } from '../../core/store'
import { readClockMeters } from '../../player'
import { useEditor } from '../context'
import { runSmartCutPauses } from '../cut-pauses'
import { AudioEnvelope } from './AudioEnvelope'
import { ContextMenu } from './ContextMenu'
import {
  buildCaptionChunks,
  layoutTimeSpansToBoxes,
  layoutTrackLanes,
  laneAtOffsetY,
} from './layout'
import {
  DEFAULT_PX_PER_MS,
  DESKTOP_PAD_LEFT,
  MIN_PX_PER_MS,
  clampZoom,
  fitPxPerMs,
  formatTimecode,
  maxPxPerMsForFps,
  msToPx,
  pxToMs,
  visibleSpanIndices,
  visibleTimeWindow,
} from './math'
import { MixerPanel } from './MixerPanel'
import {
  addStickerAtPlayhead,
  addTextAtPlayhead,
  audioAriaLabel,
  deleteSelected,
  mediaShortName,
  overlayAriaLabel,
  phraseAriaLabel,
  selectionKey,
  splitSelectedAtPlayhead,
  segmentAriaLabel,
  streamSoundAriaLabel,
  textAriaLabel,
  transitionAriaLabel,
  wordAriaLabel,
  zoomAriaLabel,
} from './ops-helpers'
import {
  clampTimelineHeight,
  clampTrackRowHeight,
  defaultRowHeightForTrack,
  defaultTrackCodeAndName,
  readLastTransition,
  readSavedTimelineHeight,
  readSavedTrackHeights,
  saveLastTransition,
  saveTimelineHeight,
  saveTrackHeights,
} from './prefs'
import { Ruler } from './Ruler'
import { SelectionBar } from './SelectionBar'
import { createThumbCache, type ThumbCache } from './thumbs'
import { ThumbStrip } from './ThumbStrip'
import { Toolbar } from './Toolbar'
import { TrackHeader } from './TrackHeader'
import type { ContextTarget, MarkerDraft, TrackTool } from './types'
import { useTimelineKeyboard } from './useTimelineKeyboard'
import { WaveformStrip } from './WaveformStrip'
import './timeline.css'

const PHONE_BREAKPOINT = 700
const LONG_PRESS_MS = 350
const STICKER_DEFAULT: PackAsset = {
  kind: 'sticker',
  path: 'packs/stickers/pop.png',
  title: 'Sticker',
  tags: [],
  w: 240,
  h: 240,
}

export interface TimelineProps {
  /** Notifies host workspace of user-dragged panel height (`null` = CSS default). */
  onHeightChange?: (heightPx: number | null) => void
  /** Filled with a function that gives the reel time under a point on the screen. */
  timeAtRef?: RefObject<((clientX: number) => Ms) | null>
}

function measureMeterPercent(level: number): number {
  if (!Number.isFinite(level) || level <= 0.002) return 0
  const db = 20 * Math.log10(Math.min(1, level))
  return Math.max(0, Math.min(100, ((db + 48) / 48) * 100))
}

export function Timeline({ onHeightChange, timeAtRef }: TimelineProps = {}) {
  const { api, reelId, store, clock, copies, peaks, names, say } = useEditor()
  const [cuttingPauses, setCuttingPauses] = useState(false)
  const [isolatingVoice, setIsolatingVoice] = useState(false)

  const doc = useStore(store, (s) => s.doc)
  const selection = useStore(store, (s) => s.selection)
  const ripple = useStore(store, (s) => s.ripple)
  const chain = useStore(store, (s) => s.chain)
  const soloTracks = useStore(store, (s) => s.soloTracks)
  const clipboard = useStore(store, (s) => s.clipboard)

  const rootRef = useRef<HTMLDivElement>(null)
  // What the timeline already shows is only spoken: a message box would lie on top of it.
  const statusRef = useRef<HTMLParagraphElement>(null)
  const tell = useCallback((text: string) => {
    if (statusRef.current) statusRef.current.textContent = text
  }, [])
  const hdrColRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const playheadRef = useRef<HTMLDivElement>(null)
  const tcRef = useRef<HTMLSpanElement>(null)
  const snapGuideRef = useRef<HTMLDivElement>(null)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const zoomSliderRef = useRef<HTMLInputElement>(null)

  const wrapRefs = useRef<Map<string, HTMLElement>>(new Map())
  const chipRefs = useRef<Map<number, HTMLButtonElement>>(new Map())
  const litChipIndexRef = useRef(-1)
  const hdrMeterRefs = useRef<Map<TrackId, HTMLSpanElement>>(new Map())

  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1000,
  )
  const [windowWidth, setWindowWidth] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1000,
  )
  const [pxPerMs, setPxPerMs] = useState(DEFAULT_PX_PER_MS)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [tool, setTool] = useState<TrackTool>('select')
  const [snapEnabled, setSnapEnabled] = useState(true)
  const [mixerOpen, setMixerOpen] = useState(false)
  const [playing, setPlaying] = useState(clock.playing)
  const [shuttleRate, setShuttleRate] = useState(0)
  const [contextTarget, setContextTarget] = useState<ContextTarget | null>(null)
  const [markerDraft, setMarkerDraft] = useState<MarkerDraft | null>(null)
  const [editingWordIdx, setEditingWordIdx] = useState<number | null>(null)
  const [wordDraft, setWordDraft] = useState('')
  const [panelHeight, setPanelHeight] = useState<number | null>(() => readSavedTimelineHeight())
  const [trackHeights, setTrackHeights] = useState<Partial<Record<TrackId, number>>>(() =>
    readSavedTrackHeights(),
  )

  // The window decides, not the timeline: beside two full-height panels it is narrow on a big screen too.
  const isPhone = windowWidth < PHONE_BREAKPOINT
  const padLeft = isPhone ? Math.round(viewportWidth / 2) : DESKTOP_PAD_LEFT
  const fps = doc.canvas.fps || 30
  const maxPx = maxPxPerMsForFps(fps)

  // Notify host workspace of saved height once on mount and on subsequent drags.
  useEffect(() => {
    onHeightChange?.(panelHeight)
  }, [onHeightChange, panelHeight])

  const handlePanelHeightChange = useCallback(
    (nextH: number | null) => {
      const normalized = nextH === null ? null : clampTimelineHeight(nextH)
      setPanelHeight(normalized)
      saveTimelineHeight(normalized)
      onHeightChange?.(normalized)
    },
    [onHeightChange],
  )

  const rowHeightOf = useCallback(
    (id: TrackId, rowCount = 1): number => {
      const perRow = trackHeights[id] ?? defaultRowHeightForTrack(id)
      return perRow * Math.max(1, rowCount)
    },
    [trackHeights],
  )

  const setSingleOrGroupTrackHeight = useCallback(
    (id: TrackId, nextPx: number, groupSameKind: boolean) => {
      const clamped = clampTrackRowHeight(nextPx)
      setTrackHeights((prev) => {
        const next: Partial<Record<TrackId, number>> = { ...prev, [id]: clamped }
        if (groupSameKind) {
          const sound = isSoundTrackId(id)
          const targets: TrackId[] = sound
            ? ['sound', 'audio:0', 'audio:1', 'audio:2', 'audio:3']
            : ['captions', 'overlay:0', 'text:0', 'video']
          for (const t of targets) next[t] = clamped
        }
        saveTrackHeights(next)
        return next
      })
    },
    [],
  )

  // Shift + scroll: all picture tracks or all sound tracks together, as in DaVinci Resolve.
  const wheelRestRef = useRef(0)
  const growTracks = useCallback((over: TrackId, delta: number) => {
    wheelRestRef.current += delta / 6
    const step = Math.trunc(wheelRestRef.current)
    if (step === 0) return
    wheelRestRef.current -= step
    const { doc: d } = latestRef.current
    const ids: TrackId[] = isSoundTrackId(over)
      ? ['sound', 'audio:0', ...d.audio.map((a) => `audio:${a.lane}` as TrackId)]
      : ['captions', 'overlay:0', 'text:0', 'video']
    setTrackHeights((prev) => {
      const next = { ...prev }
      for (const id of new Set(ids)) {
        next[id] = clampTrackRowHeight((prev[id] ?? defaultRowHeightForTrack(id)) + step)
      }
      saveTrackHeights(next)
      return next
    })
  }, [])

  const resetTrackHeight = useCallback((id: TrackId) => {
    setTrackHeights((prev) => {
      const next = { ...prev }
      delete next[id]
      saveTrackHeights(next)
      return next
    })
  }, [])

  // Thumbnail cache cleanly tied to current API & reel proxy epoch.
  const thumbCacheRef = useRef<ThumbCache | null>(null)
  if (!thumbCacheRef.current) {
    thumbCacheRef.current = createThumbCache(api, reelId, () => clock.playing)
  }
  useEffect(() => {
    thumbCacheRef.current?.renew()
  }, [copies, reelId])
  useEffect(() => {
    return () => {
      thumbCacheRef.current?.dispose()
      thumbCacheRef.current = null
    }
  }, [])
  useEffect(() => {
    thumbCacheRef.current?.setPlaying(playing)
  }, [playing])

  // Main layout & visible window computation.
  const mainLayout = useMemo(() => layoutMain(doc.main), [doc.main])
  const totalMs = mainLayout.total
  const visWindow = useMemo(
    () =>
      visibleTimeWindow({
        scrollLeft,
        viewportWidth,
        pxPerMs,
        padLeft,
        totalMs,
      }),
    [scrollLeft, viewportWidth, pxPerMs, padLeft, totalMs],
  )

  const selectedWordIndices = useMemo(() => {
    const s = new Set<number>()
    for (const item of selection) {
      if (item.kind === 'word') s.add(item.index)
    }
    return s
  }, [selection])

  const words = useMemo(() => doc.captions?.words ?? [], [doc.captions])
  const captionData = useMemo(
    () => buildCaptionChunks(words, doc.captions?.max_words ?? 4, pxPerMs),
    [words, doc.captions?.max_words, pxPerMs],
  )

  const visibleChunkIndices = useMemo(
    () =>
      visibleSpanIndices(
        captionData.chunks,
        visWindow.startMs,
        visWindow.endMs,
        captionData.mode === 'words' ? selectedWordIndices : undefined,
      ),
    [captionData, visWindow.startMs, visWindow.endMs, selectedWordIndices],
  )

  const overlayLayout = useMemo(() => layoutTrackLanes(doc.overlays), [doc.overlays])
  const textLayout = useMemo(() => layoutTrackLanes(doc.texts), [doc.texts])
  const voiceItems = useMemo(() => doc.audio.filter((a) => Boolean(a.voice)), [doc.audio])
  const musicItems = useMemo(() => doc.audio.filter((a) => !a.voice), [doc.audio])
  const voiceLaneLayout = useMemo(() => {
    if (voiceItems.length === 0) return { items: [], laneBands: [], rowCount: 1 }
    const mapped = voiceItems.map((a) => ({ ...a, lane: 0 }))
    return layoutTrackLanes(mapped)
  }, [voiceItems])

  const soundLanes = useMemo(() => {
    const lanes = new Set<number>([0])
    for (const a of musicItems) lanes.add(a.lane)
    for (const tr of doc.tracks ?? []) {
      if (tr.id.startsWith('audio:')) {
        const n = Number(tr.id.slice(6))
        if (Number.isInteger(n) && n >= 0) lanes.add(n)
      }
    }
    return [...lanes].sort((a, b) => a - b)
  }, [musicItems, doc.tracks])

  const soundTrackIds = useMemo<TrackId[]>(
    () => ['sound', ...soundLanes.map((l) => `audio:${l}` as TrackId)],
    [soundLanes],
  )

  // Map sync offsets for linked voice items and their segments.
  const syncBySegId = useMemo(() => {
    const segMap = new Map<string, number>()
    const audioMap = new Map<string, number>()
    for (const a of voiceItems) {
      const off = getAudioSyncOffset(doc, a)
      if (off?.outOfSync) {
        audioMap.set(a.id, off.frames)
        if (!segMap.has(off.segmentId)) segMap.set(off.segmentId, -off.frames)
      }
    }
    return { segMap, audioMap }
  }, [doc, voiceItems])

  const selectionSet = useMemo(() => new Set(selection.map(selectionKey)), [selection])

  // Track active reverse shuttle rAF loop cleanly outside React state.
  const reverseDirRef = useRef(0)
  const shuttleSpeedRef = useRef(1)
  const shuttleRafRef = useRef(0)
  const shuttleLastTsRef = useRef(0)

  const stopReverseLoop = useCallback(() => {
    if (shuttleRafRef.current) cancelAnimationFrame(shuttleRafRef.current)
    shuttleRafRef.current = 0
    reverseDirRef.current = 0
  }, [])

  const startShuttle = useCallback(
    (dir: -1 | 1) => {
      if (dir === 1) {
        stopReverseLoop()
        const nextSpeed =
          clock.playing && shuttleSpeedRef.current >= 1
            ? Math.min(8, shuttleSpeedRef.current * 2)
            : 1
        shuttleSpeedRef.current = nextSpeed
        clock.rate(nextSpeed)
        clock.play()
        setShuttleRate(nextSpeed)
      } else {
        clock.pause()
        const nextRev = reverseDirRef.current < 0 ? Math.max(-8, reverseDirRef.current * 2) : -1
        reverseDirRef.current = nextRev
        shuttleSpeedRef.current = 1
        setShuttleRate(nextRev)
        shuttleLastTsRef.current = performance.now()
        const stepRev = (ts: number) => {
          if (reverseDirRef.current >= 0) return
          const dt = Math.max(0, Math.min(100, ts - shuttleLastTsRef.current))
          shuttleLastTsRef.current = ts
          const cur = clock.ms
          const next = Math.max(0, cur - dt * Math.abs(reverseDirRef.current))
          clock.seek(next)
          if (next <= 0) {
            stopReverseLoop()
            setShuttleRate(0)
            return
          }
          shuttleRafRef.current = requestAnimationFrame(stepRev)
        }
        if (!shuttleRafRef.current) {
          shuttleRafRef.current = requestAnimationFrame(stepRev)
        }
      }
    },
    [clock, stopReverseLoop],
  )

  const stopShuttle = useCallback(() => {
    stopReverseLoop()
    clock.pause()
    clock.rate(1)
    shuttleSpeedRef.current = 1
    setShuttleRate(0)
  }, [clock, stopReverseLoop])

  const togglePlay = useCallback(() => {
    if (reverseDirRef.current < 0) {
      stopShuttle()
      return
    }
    if (clock.playing) {
      clock.pause()
    } else {
      clock.rate(1)
      shuttleSpeedRef.current = 1
      setShuttleRate(0)
      if (clock.ms >= totalMs && totalMs > 0) clock.seek(0)
      clock.play()
    }
  }, [clock, stopShuttle, totalMs])

  useEffect(() => () => stopReverseLoop(), [stopReverseLoop])

  // Latest ref so high-frequency callbacks never re-render or use stale closures.
  const latestRef = useRef({
    doc,
    totalMs,
    pxPerMs,
    padLeft,
    viewportWidth,
    isPhone,
    snapEnabled,
    chain,
    ripple,
    tool,
    selection,
    captionData,
  })
  latestRef.current = {
    doc,
    totalMs,
    pxPerMs,
    padLeft,
    viewportWidth,
    isPhone,
    snapEnabled,
    chain,
    ripple,
    tool,
    selection,
    captionData,
  }

  // Without parts there is no scroller; what listens to it is set up again when it comes back.
  const empty = doc.main.length === 0

  // Viewport width observation (updates cleanly on container resize).
  useEffect(() => {
    const el = scrollerRef.current ?? rootRef.current
    if (!el) return
    const measure = () => {
      const winW = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1000
      const w = el.clientWidth || rootRef.current?.clientWidth || winW
      setViewportWidth((prev) => (prev === w ? prev : w))
      setWindowWidth(winW)
    }
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure)
      ro.observe(el)
      return () => ro.disconnect()
    }
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [empty])

  // Track header mini meters updated via rAF ONLY while clock is playing.
  useEffect(() => {
    let raf = 0
    const clear = () => {
      for (const el of hdrMeterRefs.current.values()) el.style.width = '0%'
    }
    const tickMeters = () => {
      raf = 0
      if (!clock.playing) {
        clear()
        return
      }
      const levels = readClockMeters(clock)
      for (const [id, el] of hdrMeterRefs.current) {
        el.style.width = `${measureMeterPercent(levels[id] ?? 0).toFixed(1)}%`
      }
      raf = requestAnimationFrame(tickMeters)
    }
    const syncState = () => {
      if (clock.playing) {
        if (!raf) raf = requestAnimationFrame(tickMeters)
      } else {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        clear()
      }
    }
    syncState()
    const unsub = clock.subscribe(syncState)
    return () => {
      unsub()
      if (raf) cancelAnimationFrame(raf)
    }
  }, [clock])

  // Zero-render playhead + timecode + active caption word lighting synced to ReelClock.
  const scrollSyncSuppressRef = useRef(false)
  const updatePlayheadUi = useCallback((ms: number) => {
    const { pxPerMs: z, padLeft: pl, isPhone: phone } = latestRef.current
    const clampedMs = Math.max(0, Number.isFinite(ms) ? ms : 0)
    if (tcRef.current) tcRef.current.textContent = formatTimecode(clampedMs)
    if (playheadRef.current && !phone) {
      const x = pl + msToPx(clampedMs, z)
      playheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`
    } else if (phone && scrollerRef.current && !scrollSyncSuppressRef.current) {
      const targetScroll = msToPx(clampedMs, z)
      if (Math.abs(scrollerRef.current.scrollLeft - targetScroll) > 1) {
        scrollSyncSuppressRef.current = true
        scrollerRef.current.scrollLeft = targetScroll
        scrollSyncSuppressRef.current = false
      }
    }

    const activeChunks = latestRef.current.captionData.chunks
    const nextLit = activeChunks.length > 0 ? visibleSpanMatch(activeChunks, clampedMs) : -1
    const prevLit = litChipIndexRef.current
    if (prevLit !== nextLit) {
      if (prevLit >= 0) chipRefs.current.get(prevLit)?.removeAttribute('data-lit')
      if (nextLit >= 0) chipRefs.current.get(nextLit)?.setAttribute('data-lit', 'true')
      litChipIndexRef.current = nextLit
    }
  }, [])

  useEffect(() => {
    updatePlayheadUi(clock.ms)
    let wasPlaying = clock.playing
    return clock.subscribe((ms) => {
      if (clock.playing !== wasPlaying) {
        wasPlaying = clock.playing
        setPlaying(clock.playing)
        if (!clock.playing) store.getState().setPlayhead(ms)
      }
      updatePlayheadUi(ms)
    })
  }, [clock, store, updatePlayheadUi])

  useLayoutEffect(() => {
    updatePlayheadUi(clock.ms)
  }, [pxPerMs, padLeft, isPhone, captionData, updatePlayheadUi, clock])

  // Clear lit ref when mode/doc changes cleanly.
  useEffect(() => {
    litChipIndexRef.current = -1
    updatePlayheadUi(clock.ms)
  }, [captionData, clock, updatePlayheadUi])

  // Zoom: every step is really drawn, never a stretched picture. The moment under the pointer stays
  // under it, which can only be set once the wider canvas is there.
  const zoomTargetRef = useRef(pxPerMs)
  const zoomRafRef = useRef(0)
  const zoomAnchorRef = useRef<{ ms: number; x: number } | null>(null)

  useEffect(() => () => cancelAnimationFrame(zoomRafRef.current), [])

  const commitZoomImmediate = useCallback(
    (nextPx: number, anchorClientX?: number) => {
      cancelAnimationFrame(zoomRafRef.current)
      zoomRafRef.current = 0
      const scroller = scrollerRef.current
      const now = latestRef.current
      if (scroller && anchorClientX !== undefined) {
        const x = anchorClientX - scroller.getBoundingClientRect().left
        zoomAnchorRef.current = {
          x,
          ms: Math.max(0, (scroller.scrollLeft + x - now.padLeft) / now.pxPerMs),
        }
      }
      zoomTargetRef.current = clampZoom(nextPx, MIN_PX_PER_MS, maxPx)
      setPxPerMs(zoomTargetRef.current)
    },
    [maxPx],
  )

  useLayoutEffect(() => {
    zoomTargetRef.current = pxPerMs
    const anchor = zoomAnchorRef.current
    const scroller = scrollerRef.current
    zoomAnchorRef.current = null
    if (!anchor || !scroller) return
    scroller.scrollLeft = Math.max(0, latestRef.current.padLeft + anchor.ms * pxPerMs - anchor.x)
    setScrollLeft(scroller.scrollLeft)
  }, [pxPerMs])

  const zoomByWheel = useCallback(
    (factor: number, clientX: number) => {
      zoomTargetRef.current = clampZoom(zoomTargetRef.current * factor, MIN_PX_PER_MS, maxPx)
      cancelAnimationFrame(zoomRafRef.current)
      zoomRafRef.current = requestAnimationFrame(() =>
        commitZoomImmediate(zoomTargetRef.current, clientX),
      )
    },
    [maxPx, commitZoomImmediate],
  )

  const handleZoomStep = useCallback(
    (dir: 1 | -1) => {
      const factor = dir > 0 ? 1.3 : 1 / 1.3
      const scroller = scrollerRef.current
      const rect = scroller?.getBoundingClientRect()
      const anchorX = rect ? rect.left + rect.width / 2 : undefined
      commitZoomImmediate(latestRef.current.pxPerMs * factor, anchorX)
    },
    [commitZoomImmediate],
  )

  const handleFitTimeline = useCallback(() => {
    const scroller = scrollerRef.current
    const viewW = scroller?.clientWidth || latestRef.current.viewportWidth || 1000
    const next = fitPxPerMs(latestRef.current.totalMs, viewW, latestRef.current.padLeft + 44)
    commitZoomImmediate(next)
    if (scroller) scroller.scrollLeft = 0
    setScrollLeft(0)
  }, [commitZoomImmediate])

  // Attach non-passive wheel listener to `.tl-scroller` supporting zoom, Shift+wheel track height (deltaX & deltaY), horizontal fallback.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const onWheel = (e: WheelEvent) => {
      // 1. Cmd/Ctrl/Alt + wheel or trackpad pinch -> smooth zoom at pointer
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault()
        const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
        const speed = e.ctrlKey ? 0.01 : 0.0045
        const factor = Math.exp(-rawDelta * speed)
        zoomByWheel(factor, e.clientX)
        return
      }

      // 2. Shift + wheel: taller tracks. The Mac turns it into a sideways scroll.
      if (e.shiftKey) {
        e.preventDefault()
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
        const rowEl = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tl-track]')
        growTracks((rowEl?.getAttribute('data-tl-track') as TrackId | null) ?? 'video', -delta)
        return
      }

      // 3. Plain vertical wheel when there's nothing to scroll vertically -> pan horizontally
      if (e.deltaX === 0 && e.deltaY !== 0 && scroller.scrollHeight <= scroller.clientHeight + 1) {
        e.preventDefault()
        scroller.scrollLeft += e.deltaY
      }
    }
    scroller.addEventListener('wheel', onWheel, { passive: false })
    return () => scroller.removeEventListener('wheel', onWheel)
  }, [zoomByWheel, growTracks, empty])

  const applyEdit = useCallback(
    (fn: (d: ReelDoc) => EditResult, group?: string) => {
      const res = store.getState().apply(fn, group ? { group } : undefined)
      if (!res.ok) say(res.reason)
      return res
    },
    [store, say],
  )

  const handleUpdateTrack = useCallback(
    (id: TrackId, patch: Parameters<typeof updateTrackProps>[2], group?: string) => {
      applyEdit((d) => updateTrackProps(d, id, patch), group)
    },
    [applyEdit],
  )

  // Keyboard shortcuts hook (DaVinci layout + existing test expectations).
  useTimelineKeyboard({
    rootRef,
    store,
    clock,
    say,
    tell,
    onSelectTool: setTool,
    onToggleSnap: () => setSnapEnabled((s) => !s),
    onTogglePlay: togglePlay,
    onStopShuttle: stopShuttle,
    onShuttle: startShuttle,
    onZoomStep: handleZoomStep,
    onFitTimeline: handleFitTimeline,
    onOpenContextMenu: (target) => {
      setMarkerDraft(null)
      setContextTarget(target)
    },
  })

  // Track active pointer drag listener cleanup on unmount.
  const pointerCleanupRef = useRef<(() => void) | null>(null)
  const suppressClickRef = useRef(false)
  useEffect(() => () => pointerCleanupRef.current?.(), [])

  const handleClipClick = useCallback(
    (e: React.MouseEvent, item: SelectionItem) => {
      e.stopPropagation()
      if (suppressClickRef.current) {
        suppressClickRef.current = false
        return
      }
      if (e.shiftKey || e.metaKey || e.ctrlKey) store.getState().toggleSelection(item)
      else store.getState().select(item)
    },
    [store],
  )

  // Auto-scroll helper while dragging or scrubbing near scroller viewport edges.
  const edgeScrollRafRef = useRef(0)
  const edgeScrollVelRef = useRef(0)
  const stopEdgeScroll = useCallback(() => {
    edgeScrollVelRef.current = 0
    if (edgeScrollRafRef.current) cancelAnimationFrame(edgeScrollRafRef.current)
    edgeScrollRafRef.current = 0
  }, [])
  useEffect(() => () => stopEdgeScroll(), [stopEdgeScroll])

  const updateEdgeScroll = useCallback(
    (clientX: number, onScrolled?: () => void) => {
      const scroller = scrollerRef.current
      if (!scroller || latestRef.current.isPhone) return
      const rect = scroller.getBoundingClientRect()
      if (rect.width < 80) return
      const margin = 28
      let vel = 0
      if (clientX < rect.left + margin)
        vel = -Math.min(18, Math.max(4, (rect.left + margin - clientX) * 0.5))
      else if (clientX > rect.right - margin)
        vel = Math.min(18, Math.max(4, (clientX - (rect.right - margin)) * 0.5))
      edgeScrollVelRef.current = vel
      if (vel !== 0 && !edgeScrollRafRef.current) {
        const loop = () => {
          edgeScrollRafRef.current = 0
          const v = edgeScrollVelRef.current
          if (v === 0 || !scrollerRef.current) return
          const prev = scrollerRef.current.scrollLeft
          scrollerRef.current.scrollLeft = Math.max(0, prev + v)
          if (scrollerRef.current.scrollLeft !== prev) {
            onScrolled?.()
          }
          edgeScrollRafRef.current = requestAnimationFrame(loop)
        }
        edgeScrollRafRef.current = requestAnimationFrame(loop)
      } else if (vel === 0) {
        stopEdgeScroll()
      }
    },
    [stopEdgeScroll],
  )

  const hideSnapGuide = () => {
    if (snapGuideRef.current) snapGuideRef.current.style.display = 'none'
  }
  const showSnapGuide = (timeMs: Ms) => {
    if (!snapGuideRef.current) return
    const x = latestRef.current.padLeft + msToPx(timeMs, latestRef.current.pxPerMs)
    snapGuideRef.current.style.display = 'block'
    snapGuideRef.current.style.transform = `translate3d(${x}px, 0, 0)`
  }

  // Client X -> Timeline ms conversion cleanly accounting for scroller scrollLeft & padLeft.
  const clientXToMs = (clientX: number): Ms => {
    const refEl = scrollerRef.current ?? canvasRef.current
    const rect = refEl?.getBoundingClientRect()
    const scroll = scrollerRef.current?.scrollLeft ?? 0
    const relX = clientX - (rect?.left ?? 0) + scroll - latestRef.current.padLeft
    return pxToMs(relX, latestRef.current.pxPerMs)
  }
  useEffect(() => {
    if (timeAtRef) timeAtRef.current = clientXToMs
  })

  // Playhead scrub along ruler with optional edge auto-scroll and magnetic snapping.
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || latestRef.current.isPhone) return
    e.preventDefault()
    e.stopPropagation()

    const seekFromClient = (clientX: number, altOffSnap: boolean) => {
      const raw = Math.min(latestRef.current.totalMs, clientXToMs(clientX))
      if (latestRef.current.snapEnabled && !altOffSnap) {
        const targets = collectSnapTargets(latestRef.current.doc, {})
        const snapped = snapTime(raw, targets, {
          pxPerMs: latestRef.current.pxPerMs,
          thresholdPx: DEFAULT_SNAP_THRESHOLD_PX,
          fps: latestRef.current.doc.canvas.fps,
          minMs: 0,
          maxMs: latestRef.current.totalMs,
        })
        if (snapped.snapped && snapped.target) showSnapGuide(snapped.time)
        else hideSnapGuide()
        clock.seek(Math.min(latestRef.current.totalMs, snapped.time))
      } else {
        hideSnapGuide()
        clock.seek(roundToFrame(raw, latestRef.current.doc.canvas.fps))
      }
    }

    seekFromClient(e.clientX, e.altKey)

    let lastClientX = e.clientX
    let lastAlt = e.altKey
    const onMove = (ev: PointerEvent) => {
      lastClientX = ev.clientX
      lastAlt = ev.altKey
      seekFromClient(ev.clientX, ev.altKey)
      updateEdgeScroll(ev.clientX, () => seekFromClient(lastClientX, lastAlt))
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      stopEdgeScroll()
      hideSnapGuide()
      pointerCleanupRef.current = null
    }
    const onUp = () => {
      cleanup()
      store.getState().setPlayhead(clock.ms)
    }
    pointerCleanupRef.current?.()
    pointerCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Marquee drag selection on empty timeline canvas.
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || latestRef.current.isPhone) return
    const target = e.target as HTMLElement
    if (target.closest('[data-tl-kind], .tl-ruler, .tl-selbar, .tl-trim-h, .tl-env, button')) {
      return
    }
    setContextTarget(null)
    setMarkerDraft(null)

    const canvasRect = canvasRef.current?.getBoundingClientRect()
    if (!canvasRect) return
    const startX = e.clientX - canvasRect.left
    const startY = e.clientY - canvasRect.top
    let curX = startX
    let curY = startY
    let active = false

    const updateBox = () => {
      if (!marqueeRef.current) return
      const l = Math.min(startX, curX)
      const t = Math.min(startY, curY)
      const w = Math.abs(curX - startX)
      const h = Math.abs(curY - startY)
      marqueeRef.current.style.display = 'block'
      marqueeRef.current.style.left = `${l}px`
      marqueeRef.current.style.top = `${t}px`
      marqueeRef.current.style.width = `${w}px`
      marqueeRef.current.style.height = `${h}px`
    }

    const onMove = (ev: PointerEvent) => {
      curX = ev.clientX - canvasRect.left
      curY = ev.clientY - canvasRect.top
      if (!active && (Math.abs(curX - startX) >= 3 || Math.abs(curY - startY) >= 3)) {
        active = true
      }
      if (active) updateBox()
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      if (marqueeRef.current) marqueeRef.current.style.display = 'none'
      pointerCleanupRef.current = null
    }

    const onUp = (ev: PointerEvent) => {
      cleanup()
      if (!active) {
        if (!ev.shiftKey && !(ev.metaKey || ev.ctrlKey)) store.getState().clearSelection()
        return
      }
      const leftPx = Math.min(startX, curX)
      const rightPx = Math.max(startX, curX)
      const topPx = Math.min(startY, curY)
      const bottomPx = Math.max(startY, curY)

      const matched: SelectionItem[] = []
      const hitsTimeRange = (atMs: Ms, durMs: Ms): boolean => {
        const l = latestRef.current.padLeft + msToPx(atMs, latestRef.current.pxPerMs)
        const r = latestRef.current.padLeft + msToPx(atMs + durMs, latestRef.current.pxPerMs)
        return r >= leftPx && l <= rightPx
      }

      for (const [key, wrap] of wrapRefs.current) {
        const r = wrap.getBoundingClientRect()
        const relTop = r.top - canvasRect.top
        const relBot = r.bottom - canvasRect.top
        const relLeft = r.left - canvasRect.left
        const relRight = r.right - canvasRect.left
        const hasDomRect = r.width > 0 || r.height > 0
        let overlaps = false
        if (hasDomRect) {
          overlaps =
            relRight >= leftPx && relLeft <= rightPx && relBot >= topPx && relTop <= bottomPx
        } else {
          // jsdom fallback where element rects are zero: use exact time bounds.
          const [kind, id] = key.split(':')
          const d = latestRef.current.doc
          if (kind === 'overlay') {
            const o = d.overlays.find((x) => x.id === id)
            if (o && hitsTimeRange(o.at, o.dur)) overlaps = true
          } else if (kind === 'text') {
            const t = d.texts.find((x) => x.id === id)
            if (t && hitsTimeRange(t.at, t.dur)) overlaps = true
          } else if (kind === 'audio') {
            const a = d.audio.find((x) => x.id === id)
            if (a && hitsTimeRange(a.at, a.dur)) overlaps = true
          } else if (kind === 'segment') {
            const idx = d.main.findIndex((s) => s.id === id)
            if (idx >= 0) {
              const s = layoutMain(d.main).starts[idx]!
              if (hitsTimeRange(s, segmentLen(d.main[idx]!))) overlaps = true
            }
          }
        }
        if (!overlaps) continue
        const sep = key.indexOf(':')
        const k = key.slice(0, sep)
        const id = key.slice(sep + 1)
        if (k === 'overlay' || k === 'text' || k === 'audio' || k === 'segment') {
          matched.push({ kind: k, id })
        }
      }

      if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
        const merged = [...store.getState().selection, ...matched]
        store.getState().select(merged)
      } else {
        store.getState().select(matched)
      }
    }

    const onCancel = () => cleanup()

    pointerCleanupRef.current?.()
    pointerCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  // Generic item body drag (handles select/blade/trim-slip, single & multi-select move, Option-copy / Chain override, touch long-press).
  /** What moves with a part: its own sound, and with the chain on every sound tied to it. */
  const chainedEls = (d: ReelDoc, segId: string, on: boolean): HTMLElement[] =>
    [
      `segment:${segId}`,
      `stream-sound:${segId}`,
      ...(on ? d.audio.filter((a) => a.link === segId).map((a) => `audio:${a.id}`) : []),
    ].flatMap((k) => wrapRefs.current.get(k) ?? [])

  const startItemDrag = (
    e: React.PointerEvent<HTMLElement>,
    spec:
      | { kind: 'overlay'; id: string; at: Ms; dur: Ms; lane: number; rowH: number }
      | { kind: 'text'; id: string; at: Ms; dur: Ms; lane: number; rowH: number }
      | { kind: 'audio'; id: string; item: AudioItem; rowH: number }
      | { kind: 'stream-sound'; id: string; seg: Segment; startMs: Ms; dur: Ms }
      | { kind: 'segment'; id: string; index: number; seg: Segment; startMs: Ms; dur: Ms },
  ) => {
    if (e.button !== 0 && e.pointerType !== 'touch') return
    e.stopPropagation()
    setContextTarget(null)
    setMarkerDraft(null)

    const curDoc = latestRef.current.doc
    const trackId: TrackId =
      spec.kind === 'segment'
        ? 'video'
        : spec.kind === 'stream-sound'
          ? 'sound'
          : spec.kind === 'audio'
            ? spec.item.voice
              ? 'sound'
              : (`audio:${spec.item.lane}` as TrackId)
            : spec.kind === 'overlay'
              ? (`overlay:${spec.lane}` as TrackId)
              : (`text:${spec.lane}` as TrackId)

    // 1. Blade tool clicks split cleanly at pointer time.
    if (latestRef.current.tool === 'blade' && e.pointerType !== 'touch') {
      e.preventDefault()
      if (isTrackLocked(curDoc, trackId)) {
        say('This track is locked.')
        return
      }
      const rawMs = clientXToMs(e.clientX)
      const cutMs = roundToFrame(rawMs, curDoc.canvas.fps)
      const effChain = e.altKey ? !latestRef.current.chain : latestRef.current.chain
      if (spec.kind === 'segment') {
        applyEdit((d) => splitSegment(d, cutMs, { chain: effChain }))
      } else if (spec.kind === 'stream-sound') {
        if (effChain) {
          applyEdit((d) => splitSegment(d, cutMs, { chain: true }))
        } else {
          applyEdit((d) => {
            const det = detachSegmentSound(d, spec.id)
            if (!det.ok) return det
            const v = det.doc.audio.find((a) => a.voice && a.link === spec.id)
            return v ? splitAudio(det.doc, v.id, cutMs, { chain: false }) : det
          })
        }
      } else if (spec.kind === 'audio') {
        applyEdit((d) => splitAudio(d, spec.id, cutMs, { chain: effChain }))
      } else if (spec.kind === 'overlay') {
        applyEdit((d) => splitOverlay(d, spec.id, cutMs))
      } else {
        applyEdit((d) => splitText(d, spec.id, cutMs))
      }
      return
    }

    if (isTrackLocked(curDoc, trackId)) {
      if (!e.shiftKey && !(e.metaKey || e.ctrlKey)) {
        const selItem: SelectionItem =
          spec.kind === 'stream-sound'
            ? { kind: 'segment', id: spec.id }
            : { kind: spec.kind, id: spec.id }
        store.getState().select(selItem)
      }
      say('This track is locked.')
      return
    }

    const wrapKey =
      spec.kind === 'stream-sound' ? `stream-sound:${spec.id}` : `${spec.kind}:${spec.id}`
    const wrapEl = wrapRefs.current.get(wrapKey) ?? e.currentTarget
    const startedOnVolBand = Boolean((e.target as HTMLElement | null)?.closest('.tl-vol-band'))
    const startX = e.clientX
    const startY = e.clientY
    const startScroll = scrollerRef.current?.scrollLeft ?? 0
    const movedX = (clientX: number) =>
      clientX - startX + (scrollerRef.current?.scrollLeft ?? 0) - startScroll
    const startAt =
      spec.kind === 'audio'
        ? spec.item.at
        : spec.kind === 'overlay' || spec.kind === 'text'
          ? spec.at
          : spec.startMs
    const durMs = spec.kind === 'audio' ? spec.item.dur : spec.dur
    const isTouch = e.pointerType === 'touch'
    const effChainAtDown = e.altKey ? !latestRef.current.chain : latestRef.current.chain
    const isLinkedAudio = spec.kind === 'audio' && Boolean(spec.item.link)
    const isLinkedClip =
      spec.kind === 'stream-sound' ||
      isLinkedAudio ||
      (spec.kind === 'segment' && curDoc.audio.some((a) => a.link === spec.id))
    const optionCopy = e.altKey && !isTouch && !isLinkedClip

    const partId =
      spec.kind === 'segment' || spec.kind === 'stream-sound'
        ? spec.id
        : effChainAtDown
          ? spec.kind === 'audio' && spec.item.link
          : null
    const together = partId ? chainedEls(curDoc, partId, effChainAtDown) : []

    // Trim tool middle body -> Slip source offset inside clip window (`clip.in`).
    const isSlipMode = latestRef.current.tool === 'trim' && !isTouch

    let picked = !isTouch
    let longPressTimer: ReturnType<typeof setTimeout> | null = null
    let contextMenuTimer: ReturnType<typeof setTimeout> | null = null
    let dragging = false
    let latestDxPx = 0
    let latestDyPx = 0
    const dragTargets = new Map<
      string,
      {
        id: string
        el: HTMLElement
        origAt: Ms
        dur: Ms
        kind: 'overlay' | 'text' | 'audio'
        lane: number
      }
    >()

    const selItem: SelectionItem =
      spec.kind === 'stream-sound'
        ? { kind: 'segment', id: spec.id }
        : { kind: spec.kind, id: spec.id }
    const selKey = selectionKey(selItem)
    const alreadySelected = store.getState().selection.some((s) => selectionKey(s) === selKey)

    // Prepare multi-select peer wrappers when moving multiple top items together.
    if (!optionCopy && !isSlipMode && spec.kind !== 'segment' && spec.kind !== 'stream-sound') {
      const activeSel = alreadySelected ? store.getState().selection : [selItem]
      if (activeSel.length > 1) {
        for (const s of activeSel) {
          if (s.kind === 'overlay' || s.kind === 'text' || s.kind === 'audio') {
            const el = wrapRefs.current.get(`${s.kind}:${s.id}`)
            if (!el) continue
            const found =
              s.kind === 'overlay'
                ? curDoc.overlays.find((o) => o.id === s.id)
                : s.kind === 'text'
                  ? curDoc.texts.find((t) => t.id === s.id)
                  : curDoc.audio.find((a) => a.id === s.id)
            // On the chain a part's sound stays with its part.
            const held = found && 'link' in found && found.link && effChainAtDown
            if (found && !held)
              dragTargets.set(`${s.kind}:${s.id}`, {
                id: s.id,
                el,
                origAt: found.at,
                dur: found.dur,
                kind: s.kind,
                lane: found.lane,
              })
          }
        }
      }
    }

    const onTouchMoveLock = (ev: Event) => {
      if (picked && ev.cancelable) ev.preventDefault()
    }

    if (isTouch) {
      window.addEventListener('touchmove', onTouchMoveLock, { passive: false })
      longPressTimer = setTimeout(() => {
        picked = true
        dragging = true
        wrapEl?.setAttribute('data-picked', 'true')
        store.getState().select(selItem)
      }, LONG_PRESS_MS)
      // Opening context menu on sustained hold without dragging (> 750ms)
      contextMenuTimer = setTimeout(() => {
        if (!dragging || (Math.abs(latestDxPx) < 4 && Math.abs(latestDyPx) < 4)) {
          cleanup()
          if (spec.kind === 'segment')
            setContextTarget({ kind: 'segment', segmentId: spec.id, x: startX, y: startY })
          else if (spec.kind === 'stream-sound')
            setContextTarget({ kind: 'streamSound', segmentId: spec.id, x: startX, y: startY })
          else if (spec.kind === 'audio')
            setContextTarget({ kind: 'audio', audioId: spec.id, x: startX, y: startY })
          else if (spec.kind === 'overlay')
            setContextTarget({ kind: 'overlay', overlayId: spec.id, x: startX, y: startY })
          else setContextTarget({ kind: 'text', textId: spec.id, x: startX, y: startY })
        }
      }, 780)
    }

    const applyTransformPreview = (dxPx: number, dyPx: number, altOffSnap: boolean) => {
      latestDxPx = dxPx
      latestDyPx = dyPx
      const z = latestRef.current.pxPerMs
      const total = latestRef.current.totalMs

      if (isSlipMode) {
        if (wrapEl) wrapEl.classList.add('tl-slipping')
        return
      }

      if (
        spec.kind === 'segment' ||
        ((spec.kind === 'stream-sound' || (spec.kind === 'audio' && spec.item.link)) &&
          effChainAtDown)
      ) {
        for (const el of together) {
          el.style.zIndex = '5'
          el.style.transform = `translate3d(${dxPx}px, 0, 0)`
        }
        return
      }

      const rawAt = Math.max(0, Math.min(Math.max(0, total - 1), Math.round(startAt + dxPx / z)))
      let snappedAt = roundToFrame(rawAt, curDoc.canvas.fps)
      if (latestRef.current.snapEnabled && !altOffSnap) {
        const exclude = new Set<string>([spec.id])
        for (const k of dragTargets.keys()) exclude.add(k.split(':')[1]!)
        const targets = collectSnapTargets(curDoc, {
          playheadMs: clock.ms,
          excludeIds: exclude,
        })
        const s = snapSpan(rawAt, durMs, targets, {
          pxPerMs: z,
          thresholdPx: DEFAULT_SNAP_THRESHOLD_PX,
          fps: curDoc.canvas.fps,
          minMs: 0,
          maxMs: Math.max(0, total - 1) + durMs,
        })
        snappedAt = s.at
        if (s.snapped && s.target) showSnapGuide(s.target.time)
        else hideSnapGuide()
      } else {
        hideSnapGuide()
      }

      const clampedDx = (snappedAt - startAt) * z
      if (dragTargets.size > 1) {
        for (const entry of dragTargets.values()) {
          entry.el.style.zIndex = '5'
          entry.el.style.transform = `translate3d(${clampedDx}px, 0, 0)`
        }
      } else if (wrapEl) {
        wrapEl.style.zIndex = '5'
        wrapEl.style.transform = `translate3d(${clampedDx}px, ${Math.min(40, Math.max(-40, dyPx))}px, 0)`
      }
    }

    const onMove = (ev: PointerEvent) => {
      const dx = movedX(ev.clientX)
      const dy = ev.clientY - startY
      if (!picked) {
        // Touch swipe before long-press timer cancels gesture so native scroll wins.
        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
          cleanup()
        }
        return
      }
      if (!dragging) {
        if (startedOnVolBand && Math.abs(dy) >= 3 && Math.abs(dy) >= Math.abs(dx)) {
          cleanup()
          return
        }
        if (startedOnVolBand) {
          if (Math.abs(dx) < 3) return
        } else if (Math.abs(dx) < 3 && Math.abs(dy) < 3) {
          return
        }
        dragging = true
        if (contextMenuTimer) {
          clearTimeout(contextMenuTimer)
          contextMenuTimer = null
        }
      }
      applyTransformPreview(dx, dy, ev.altKey)
      updateEdgeScroll(ev.clientX, () => applyTransformPreview(movedX(ev.clientX), dy, ev.altKey))
    }

    const cleanup = () => {
      if (longPressTimer) clearTimeout(longPressTimer)
      if (contextMenuTimer) clearTimeout(contextMenuTimer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('touchmove', onTouchMoveLock)
      stopEdgeScroll()
      hideSnapGuide()
      wrapEl?.removeAttribute('data-picked')
      wrapEl?.classList.remove('tl-slipping')
      if (wrapEl) {
        wrapEl.style.zIndex = ''
        wrapEl.style.transform = ''
      }
      for (const el of [...together, ...[...dragTargets.values()].map((x) => x.el)]) {
        el.style.zIndex = ''
        el.style.transform = ''
      }
      pointerCleanupRef.current = null
    }

    const onUp = (ev: PointerEvent) => {
      const wasDragging = dragging && picked
      const finalDx = movedX(ev.clientX)
      const finalDy = ev.clientY - startY
      const altSnapOff = ev.altKey
      cleanup()
      suppressClickRef.current = true
      setTimeout(() => {
        suppressClickRef.current = false
      }, 0)

      if (!wasDragging) {
        if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
          store.getState().toggleSelection(selItem)
        } else {
          store.getState().select(selItem)
        }
        return
      }

      if (!alreadySelected && !(ev.shiftKey || ev.metaKey || ev.ctrlKey)) {
        store.getState().select(selItem)
      }

      const z = latestRef.current.pxPerMs
      const total = latestRef.current.totalMs

      // Case A: Trim tool slip inside clip body
      if (isSlipMode) {
        const slipMs = Math.round(-(finalDx / z))
        if (Math.abs(slipMs) < 1) return
        if (spec.kind === 'stream-sound' && !effChainAtDown) {
          let voiceId: string | null = null
          const res = applyEdit((d) => {
            const det = detachSegmentSound(d, spec.id)
            if (!det.ok) return det
            const v = det.doc.audio.find((a) => a.voice && a.link === spec.id)
            if (!v) return det
            voiceId = v.id
            return slipClip(det.doc, { kind: 'audio', id: v.id }, slipMs, { chain: false })
          })
          if (res.ok && voiceId) store.getState().select({ kind: 'audio', id: voiceId })
          return
        }
        const target =
          spec.kind === 'audio'
            ? ({ kind: 'audio', id: spec.id } as const)
            : spec.kind === 'segment' || spec.kind === 'stream-sound'
              ? ({ kind: 'segment', id: spec.id } as const)
              : null
        if (target) applyEdit((d) => slipClip(d, target, slipMs, { chain: effChainAtDown }))
        return
      }

      // Case B: Segment or Linked Chain-ON Reorder
      const linkedSegmentId =
        spec.kind === 'segment'
          ? spec.id
          : spec.kind === 'stream-sound' && effChainAtDown
            ? spec.id
            : spec.kind === 'audio' && spec.item.link && effChainAtDown
              ? spec.item.link
              : null

      if (linkedSegmentId && (spec.kind === 'segment' || effChainAtDown)) {
        const segIdx = curDoc.main.findIndex((s) => s.id === linkedSegmentId)
        if (segIdx === -1) return
        const starts = mainLayout.starts
        const targetMidMs = starts[segIdx]! + segmentLen(curDoc.main[segIdx]!) / 2 + finalDx / z
        // Its new place: how many of the other parts have their middle before its own.
        const toIndex = curDoc.main.filter(
          (s, i) => i !== segIdx && starts[i]! + segmentLen(s) / 2 < targetMidMs,
        ).length
        if (toIndex !== segIdx) {
          applyEdit((d) => moveSegment(d, linkedSegmentId, toIndex, { chain: effChainAtDown }))
        }
        return
      }

      const computeFinalSnappedAt = (
        rawAt: Ms,
        lenMs: Ms,
        exclude: ReadonlySet<string>,
        noSnap: boolean,
      ): Ms => {
        if (!latestRef.current.snapEnabled || noSnap) {
          return roundToFrame(rawAt, curDoc.canvas.fps)
        }
        const targets = collectSnapTargets(curDoc, { playheadMs: clock.ms, excludeIds: exclude })
        return snapSpan(rawAt, lenMs, targets, {
          pxPerMs: z,
          thresholdPx: DEFAULT_SNAP_THRESHOLD_PX,
          fps: curDoc.canvas.fps,
          minMs: 0,
          maxMs: Math.max(0, total - 1) + lenMs,
        }).at
      }

      // Case C: Attached Stream Sound dragged with Chain OFF -> detach + move in 1 step!
      if (spec.kind === 'stream-sound' && !effChainAtDown) {
        const rawAt = Math.max(
          0,
          Math.min(Math.max(0, total - 1), Math.round(startAt + finalDx / z)),
        )
        const nextAt = computeFinalSnappedAt(rawAt, durMs, new Set([spec.id]), altSnapOff)
        let createdVoiceId: string | null = null
        const res = applyEdit((d) => {
          const det = detachSegmentSound(d, spec.id)
          if (!det.ok) return det
          const v = det.doc.audio.find((a) => a.voice && a.link === spec.id)
          if (!v) return det
          createdVoiceId = v.id
          return moveAudio(det.doc, v.id, { at: nextAt }, { chain: false })
        })
        if (res.ok && createdVoiceId) store.getState().select({ kind: 'audio', id: createdVoiceId })
        return
      }

      // Case D: Audio / Overlay / Text move, multi-move, or Option-copy

      const rawAt = Math.max(0, Math.min(Math.max(0, total - 1), Math.round(startAt + finalDx / z)))
      const exclude = new Set<string>([spec.id])
      for (const k of dragTargets.keys()) exclude.add(k.split(':')[1]!)
      const nextAt = computeFinalSnappedAt(rawAt, durMs, exclude, altSnapOff)
      const deltaAt = nextAt - startAt

      if (optionCopy && spec.kind !== 'segment') {
        if (spec.kind === 'overlay') {
          const orig = curDoc.overlays.find((o) => o.id === spec.id)
          if (!orig) return
          const targetLane = laneAtOffsetY(
            overlayLayout.laneBands,
            orig.lane * spec.rowH + finalDy,
            spec.rowH,
            0,
          )
          const { id: _id, ...rest } = orig
          applyEdit((d) =>
            addOverlay(d, { ...structuredClone(rest), at: nextAt, lane: targetLane }),
          )
        } else if (spec.kind === 'text') {
          const orig = curDoc.texts.find((t) => t.id === spec.id)
          if (!orig) return
          const targetLane = laneAtOffsetY(
            textLayout.laneBands,
            orig.lane * spec.rowH + finalDy,
            spec.rowH,
            0,
          )
          const { id: _id, ...rest } = orig
          applyEdit((d) => addText(d, { ...structuredClone(rest), at: nextAt, lane: targetLane }))
        } else if (spec.kind === 'audio') {
          const orig = curDoc.audio.find((a) => a.id === spec.id)
          if (!orig) return
          const { id: _id, link: _link, ...rest } = orig
          applyEdit((d) => addAudio(d, { ...structuredClone(rest), at: nextAt }))
        }
        return
      }

      // Multi-select simultaneous horizontal move in 1 undo step
      if (dragTargets.size > 1) {
        if (deltaAt === 0) return
        applyEdit((d) => {
          let cur = d
          for (const entry of dragTargets.values()) {
            const target = Math.max(0, Math.min(Math.max(0, total - 1), entry.origAt + deltaAt))
            const { id } = entry
            const r =
              entry.kind === 'overlay'
                ? moveOverlay(cur, id, { at: target })
                : entry.kind === 'text'
                  ? moveText(cur, id, { at: target })
                  : moveAudio(cur, id, { at: target }, { chain: false })
            if (!r.ok) return r
            cur = r.doc
          }
          return { ok: true, doc: cur }
        })
        return
      }

      // Single item move
      if (spec.kind === 'overlay') {
        const curOv = curDoc.overlays.find((o) => o.id === spec.id)
        if (!curOv) return
        const laneStep = Math.round(finalDy / Math.max(20, spec.rowH))
        const targetLane = Math.max(0, Math.min(20, curOv.lane + laneStep))
        if (nextAt === curOv.at && targetLane === curOv.lane) return
        applyEdit((d) => moveOverlay(d, spec.id, { at: nextAt, lane: targetLane }))
      } else if (spec.kind === 'text') {
        const curTx = curDoc.texts.find((t) => t.id === spec.id)
        if (!curTx) return
        const laneStep = Math.round(finalDy / Math.max(20, spec.rowH))
        const targetLane = Math.max(0, Math.min(20, curTx.lane + laneStep))
        if (nextAt === curTx.at && targetLane === curTx.lane) return
        applyEdit((d) => moveText(d, spec.id, { at: nextAt, lane: targetLane }))
      } else if (spec.kind === 'audio') {
        const laneStep = spec.item.voice ? 0 : Math.round(finalDy / Math.max(20, spec.rowH))
        const targetLane = spec.item.voice
          ? spec.item.lane
          : Math.max(0, Math.min(20, spec.item.lane + laneStep))
        if (nextAt === spec.item.at && targetLane === spec.item.lane) return
        applyEdit((d) =>
          moveAudio(
            d,
            spec.id,
            { at: nextAt, ...(spec.item.voice ? {} : { lane: targetLane }) },
            { chain: effChainAtDown },
          ),
        )
      }
    }

    const onCancel = () => cleanup()

    pointerCleanupRef.current?.()
    pointerCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  // Generic trim handle drag (supports segment, stream-sound, audio, overlay, text, word, roll edit in T mode).
  const startTrimDrag = (
    e: React.PointerEvent<HTMLElement>,
    spec:
      | {
          kind: 'segment'
          id: string
          index: number
          origIn: Ms
          origOut: Ms
          startMs: Ms
          speed: number
        }
      | {
          kind: 'stream-sound'
          id: string
          index: number
          origIn: Ms
          origOut: Ms
          startMs: Ms
          dur: Ms
          speed: number
        }
      | { kind: 'audio'; id: string; at: Ms; dur: Ms }
      | { kind: 'overlay'; id: string; at: Ms; dur: Ms }
      | { kind: 'text'; id: string; at: Ms; dur: Ms }
      | { kind: 'word'; index: number; at: Ms; end: Ms },
    edge: 'start' | 'end',
  ) => {
    if (e.button !== 0 && e.pointerType !== 'touch') return
    e.stopPropagation()
    e.preventDefault()

    const curDoc = latestRef.current.doc
    const effChain = e.altKey ? !latestRef.current.chain : latestRef.current.chain
    const startX = e.clientX
    const origBoundary =
      spec.kind === 'segment' || spec.kind === 'stream-sound'
        ? edge === 'start'
          ? spec.startMs
          : spec.startMs +
            (spec.kind === 'segment' ? segmentLen(curDoc.main[spec.index]!) : spec.dur)
        : edge === 'start'
          ? spec.at
          : spec.kind === 'word'
            ? spec.end
            : spec.at + spec.dur

    const wrapKey =
      spec.kind === 'stream-sound'
        ? `stream-sound:${spec.id}`
        : spec.kind === 'word'
          ? ''
          : `${spec.kind}:${spec.id}`
    const wrapEl = wrapKey ? wrapRefs.current.get(wrapKey) : null
    let latestBoundary = origBoundary
    const startScroll = scrollerRef.current?.scrollLeft ?? 0
    const partId =
      spec.kind === 'segment' || (spec.kind === 'stream-sound' && effChain)
        ? spec.id
        : spec.kind === 'audio' && effChain
          ? curDoc.audio.find((a) => a.id === spec.id)?.link
          : undefined
    const boxes = (partId ? chainedEls(curDoc, partId, effChain) : wrapEl ? [wrapEl] : []).map(
      (el) => ({
        el,
        left: parseFloat(el.style.left || '0'),
        width: parseFloat(el.style.width || '0'),
      }),
    )

    const computeBoundary = (clientX: number, altOffSnap: boolean): Ms => {
      const z = latestRef.current.pxPerMs
      const scrolled = (scrollerRef.current?.scrollLeft ?? 0) - startScroll
      const raw = Math.max(0, Math.round(origBoundary + (clientX - startX + scrolled) / z))
      if (latestRef.current.snapEnabled && !altOffSnap) {
        const targets = collectSnapTargets(curDoc, {
          playheadMs: clock.ms,
          excludeIds: new Set(['id' in spec ? spec.id : '']),
        })
        const s = snapTime(raw, targets, {
          pxPerMs: z,
          thresholdPx: DEFAULT_SNAP_THRESHOLD_PX,
          fps: curDoc.canvas.fps,
          minMs: 0,
        })
        if (s.snapped && s.target) showSnapGuide(s.time)
        else hideSnapGuide()
        return s.time
      }
      hideSnapGuide()
      return roundToFrame(raw, curDoc.canvas.fps)
    }

    const preview = (clientX: number, alt: boolean) => {
      latestBoundary = computeBoundary(clientX, alt)
      const dxPx = (latestBoundary - origBoundary) * latestRef.current.pxPerMs
      for (const b of boxes) {
        const w = Math.max(6, edge === 'start' ? b.width - dxPx : b.width + dxPx)
        if (edge === 'start') b.el.style.left = `${b.left + b.width - w}px`
        b.el.style.width = `${w}px`
      }
    }
    const onMove = (ev: PointerEvent) => {
      preview(ev.clientX, ev.altKey)
      updateEdgeScroll(ev.clientX, () => preview(ev.clientX, ev.altKey))
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      stopEdgeScroll()
      hideSnapGuide()
      for (const b of boxes) {
        b.el.style.left = `${b.left}px`
        b.el.style.width = `${b.width}px`
      }
      pointerCleanupRef.current = null
    }

    const onCancel = () => cleanup()

    const onUp = (ev: PointerEvent) => {
      const finalBoundaryMs = computeBoundary(ev.clientX, ev.altKey)
      cleanup()
      if (finalBoundaryMs === origBoundary) return
      const rip = latestRef.current.ripple

      // Trim tool on adjacent segment edge -> Roll edit cleanly moving the cut point between two clips
      if (
        latestRef.current.tool === 'trim' &&
        spec.kind === 'segment' &&
        ((edge === 'end' && spec.index + 1 < curDoc.main.length) ||
          (edge === 'start' && spec.index > 0))
      ) {
        const deltaMs = finalBoundaryMs - origBoundary
        const leftIdx = edge === 'end' ? spec.index : spec.index - 1
        const rightIdx = leftIdx + 1
        const leftSeg = curDoc.main[leftIdx]!
        const rightSeg = curDoc.main[rightIdx]!
        const newLeftOut = Math.round(leftSeg.out + deltaMs * leftSeg.speed)
        const newRightIn = Math.round(rightSeg.in + deltaMs * rightSeg.speed)
        applyEdit((d) => {
          const r1 = trimSegment(d, leftSeg.id, 'out', newLeftOut, {
            ripple: false,
            chain: effChain,
          })
          if (!r1.ok) return r1
          return trimSegment(r1.doc, rightSeg.id, 'in', newRightIn, {
            ripple: false,
            chain: effChain,
          })
        })
        return
      }

      if (spec.kind === 'segment') {
        const sourceMs = Math.round(spec.origIn + (finalBoundaryMs - spec.startMs) * spec.speed)
        applyEdit((d) =>
          trimSegment(d, spec.id, edge === 'start' ? 'in' : 'out', sourceMs, {
            ripple: rip,
            chain: effChain,
          }),
        )
      } else if (spec.kind === 'stream-sound') {
        if (effChain) {
          const sourceMs = Math.round(spec.origIn + (finalBoundaryMs - spec.startMs) * spec.speed)
          applyEdit((d) =>
            trimSegment(d, spec.id, edge === 'start' ? 'in' : 'out', sourceMs, {
              ripple: rip,
              chain: true,
            }),
          )
        } else {
          // Detach and trim ONLY stream sound in 1 atomic undo step; video stays untouched!
          applyEdit((d) => {
            const det = detachSegmentSound(d, spec.id)
            if (!det.ok) return det
            const v = det.doc.audio.find((a) => a.voice && a.link === spec.id)
            return v
              ? trimAudio(det.doc, v.id, edge, finalBoundaryMs, { ripple: rip, chain: false })
              : det
          })
        }
      } else if (spec.kind === 'audio') {
        applyEdit((d) =>
          trimAudio(d, spec.id, edge, finalBoundaryMs, {
            ripple: rip,
            chain: effChain,
          }),
        )
      } else if (spec.kind === 'overlay') {
        applyEdit((d) => trimOverlay(d, spec.id, edge, finalBoundaryMs))
      } else if (spec.kind === 'text') {
        applyEdit((d) => trimText(d, spec.id, edge, finalBoundaryMs))
      } else if (spec.kind === 'word') {
        applyEdit((d) =>
          setCaptionWordTime(
            d,
            spec.index,
            edge === 'start' ? finalBoundaryMs : spec.at,
            edge === 'end' ? finalBoundaryMs : spec.end,
          ),
        )
      }
    }

    pointerCleanupRef.current?.()
    pointerCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  // Compute pixel canvas width cleanly.
  const canvasWidth = Math.max(
    viewportWidth,
    padLeft + msToPx(totalMs, pxPerMs) + (isPhone ? padLeft : 140),
  )

  const handleScrollerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    if (hdrColRef.current && hdrColRef.current.scrollTop !== el.scrollTop) {
      hdrColRef.current.scrollTop = el.scrollTop
    }
    if (isPhone && !scrollSyncSuppressRef.current) {
      scrollSyncSuppressRef.current = true
      clock.seek(Math.min(totalMs, pxToMs(el.scrollLeft, pxPerMs)))
      scrollSyncSuppressRef.current = false
    }
    setScrollLeft(el.scrollLeft)
  }

  const handleHeaderScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (scrollerRef.current && scrollerRef.current.scrollTop !== e.currentTarget.scrollTop) {
      scrollerRef.current.scrollTop = e.currentTarget.scrollTop
    }
  }

  // Visible tracks ordered bottom-up audio vs top-down UI:
  // Captions -> Overlays (if non-empty) -> Texts (if non-empty) -> Main video -> Stream sound -> Audio lanes
  const hasOverlays = doc.overlays.length > 0
  const hasTexts = doc.texts.length > 0

  const trackMetaMap = useMemo(() => {
    const m = new Map<TrackId, NonNullable<ReelDoc['tracks']>[number]>()
    for (const t of doc.tracks ?? []) m.set(t.id, t)
    return m
  }, [doc.tracks])

  const setWrapRef = (key: string) => (el: HTMLElement | null) => {
    if (el) wrapRefs.current.set(key, el)
    else wrapRefs.current.delete(key)
  }

  // Build list of rendered header entries matching visible track rows cleanly on desktop/tablet.
  const headerSpecs: { id: TrackId; isSound: boolean; heightPx: number }[] = useMemo(() => {
    if (isPhone) return []
    const specs: { id: TrackId; isSound: boolean; heightPx: number }[] = [
      { id: 'captions', isSound: false, heightPx: rowHeightOf('captions', 1) },
    ]
    if (hasOverlays) {
      specs.push({
        id: 'overlay:0',
        isSound: false,
        heightPx: rowHeightOf('overlay:0', overlayLayout.rowCount),
      })
    }
    if (hasTexts) {
      specs.push({
        id: 'text:0',
        isSound: false,
        heightPx: rowHeightOf('text:0', textLayout.rowCount),
      })
    }
    specs.push({ id: 'video', isSound: false, heightPx: rowHeightOf('video', 1) })
    specs.push({
      id: 'sound',
      isSound: true,
      heightPx: rowHeightOf('sound', voiceLaneLayout.rowCount),
    })
    for (const lane of soundLanes) {
      const tid = `audio:${lane}` as TrackId
      const itemsInLane = musicItems.filter((a) => a.lane === lane)
      const laneLayout = itemsInLane.length > 0 ? layoutTrackLanes(itemsInLane) : { rowCount: 1 }
      specs.push({ id: tid, isSound: true, heightPx: rowHeightOf(tid, laneLayout.rowCount) })
    }
    return specs
  }, [
    isPhone,
    hasOverlays,
    hasTexts,
    overlayLayout.rowCount,
    textLayout.rowCount,
    voiceLaneLayout.rowCount,
    soundLanes,
    musicItems,
    rowHeightOf,
  ])

  const openContext = useCallback((t: ContextTarget) => {
    setMarkerDraft(null)
    setContextTarget(t)
  }, [])

  if (empty) {
    return (
      <div
        ref={rootRef}
        className="tl-root tl-empty"
        data-phone={isPhone ? 'true' : undefined}
        tabIndex={-1}
      >
        <div className="tl-state">No parts in this reel</div>
      </div>
    )
  }

  const capsMeta = trackMetaMap.get('captions')
  const ovMeta = trackMetaMap.get('overlay:0')
  const txMeta = trackMetaMap.get('text:0')
  const vidMeta = trackMetaMap.get('video')
  const soundMeta = trackMetaMap.get('sound')

  const capBoxWidth = Math.max(0, msToPx(totalMs, pxPerMs))

  return (
    <div
      ref={rootRef}
      className={cx('tl-root', mixerOpen && 'tl-with-mixer')}
      data-phone={isPhone ? 'true' : undefined}
      data-tool={tool}
      tabIndex={-1}
    >
      <p ref={statusRef} role="status" className="sr-only" />
      <Toolbar
        isPhone={isPhone}
        playing={playing}
        shuttleRate={shuttleRate}
        totalMs={totalMs}
        fps={fps}
        tool={tool}
        snapEnabled={snapEnabled}
        chain={chain}
        mixerOpen={mixerOpen}
        pxPerMs={pxPerMs}
        timelineHeightPx={panelHeight}
        hasClips={doc.main.length > 0}
        tcRef={tcRef}
        onTogglePlay={togglePlay}
        onSelectTool={setTool}
        onToggleSnap={() => setSnapEnabled((s) => !s)}
        onToggleChain={() => store.getState().setChain(!chain)}
        onSplit={() => applyEdit((d) => splitSelectedAtPlayhead(d, selection, clock.ms, { chain }))}
        cuttingPauses={cuttingPauses}
        onCutPauses={() => {
          if (cuttingPauses) return
          setCuttingPauses(true)
          const cur = store.getState().doc
          void runSmartCutPauses(api, reelId, cur, peaks)
            .then(({ result, notice }) => {
              const applied = applyEdit((latest) =>
                latest === cur
                  ? result
                  : {
                      ok: false,
                      reason: 'The timeline changed while finding pauses. Try again.',
                    },
              )
              if (applied.ok && notice) tell(notice)
            })
            .finally(() => setCuttingPauses(false))
        }}
        isolatingVoice={isolatingVoice}
        onIsolateVoice={() => {
          if (isolatingVoice) return
          setIsolatingVoice(true)
          const cur = store.getState().doc
          void api
            .isolateVoice(reelId, { doc: cur })
            .then((res) => {
              const applied = applyEdit((latest) =>
                latest === cur
                  ? { ok: true, doc: res.doc }
                  : {
                      ok: false,
                      reason: 'The timeline changed while isolating voice. Try again.',
                    },
              )
              if (applied.ok) {
                tell(
                  res.mode === 'vod_track'
                    ? `Isolated ${res.tracks_isolated} clean VOD voice track${res.tracks_isolated === 1 ? '' : 's'}.`
                    : `Removed background music from ${res.tracks_isolated} clip${res.tracks_isolated === 1 ? '' : 's'}.`,
                )
              }
            })
            .catch((e: unknown) => {
              tell(describeError(e).message)
            })
            .finally(() => setIsolatingVoice(false))
        }}
        onAddMarker={() => {
          const at = roundToFrame(clock.ms, fps)
          const r = applyEdit((d) => addMarker(d, { at, colour: 'orange', label: '' }))
          if (r.ok) tell('Marker added')
        }}
        onAddTextAtPlayhead={() => {
          const out = addTextAtPlayhead(doc, clock.ms)
          const r = applyEdit(() => out.res)
          if (r.ok && out.addedId) store.getState().select({ kind: 'text', id: out.addedId })
        }}
        onAddStickerAtPlayhead={() => {
          const out = addStickerAtPlayhead(
            doc,
            { kind: 'pack', ref: STICKER_DEFAULT.path },
            clock.ms,
            STICKER_DEFAULT,
          )
          const r = applyEdit(() => out.res)
          if (r.ok && out.addedId) store.getState().select({ kind: 'overlay', id: out.addedId })
        }}
        onFit={handleFitTimeline}
        onZoomStep={handleZoomStep}
        onZoomSlider={(z) => commitZoomImmediate(z)}
        onToggleMixer={() => setMixerOpen((o) => !o)}
        onHeightResize={handlePanelHeightChange}
        onZoomSliderRef={zoomSliderRef}
      />

      <div className="tl-workspace">
        {!isPhone && (
          <div
            ref={hdrColRef}
            className="tl-hdr-col"
            aria-label="Track controls"
            onScroll={handleHeaderScroll}
          >
            <div className="tl-hdr-ruler-cap" aria-hidden="true">
              <span>{fps} fps</span>
            </div>
            {headerSpecs.map((spec) => (
              <TrackHeader
                key={spec.id}
                trackId={spec.id}
                meta={trackMetaMap.get(spec.id)}
                isSound={spec.isSound}
                solo={soloTracks.includes(spec.id)}
                heightPx={spec.heightPx}
                meterRefCallback={(tid, el) => {
                  if (el) hdrMeterRefs.current.set(tid, el)
                  else hdrMeterRefs.current.delete(tid)
                }}
                onUpdateTrack={(id, patch) => handleUpdateTrack(id, patch)}
                onToggleSolo={(id) => store.getState().toggleSoloTrack(id)}
                onResizeHeight={setSingleOrGroupTrackHeight}
                onResetHeight={resetTrackHeight}
                onContextMenu={(tid, isSound, x, y) =>
                  openContext({ kind: 'track', trackId: tid, isSound, x, y })
                }
              />
            ))}
          </div>
        )}

        <div ref={scrollerRef} className="tl-scroller" onScroll={handleScrollerScroll}>
          <div
            ref={canvasRef}
            className="tl-canvas"
            style={{ width: `${canvasWidth}px` }}
            onPointerDown={handleCanvasPointerDown}
          >
            <Ruler
              visStartMs={visWindow.startMs}
              visEndMs={visWindow.endMs}
              pxPerMs={pxPerMs}
              fps={fps}
              padLeft={padLeft}
              canvasWidth={canvasWidth}
              markers={doc.markers ?? []}
              isPhone={isPhone}
              onPointerDown={handleRulerPointerDown}
              onDoubleClickRuler={handleFitTimeline}
              onContextMenuRuler={(atMs, x, y) => openContext({ kind: 'ruler', atMs, x, y })}
              onSeekMarker={(m) => {
                clock.seek(m.at)
                store.getState().setPlayhead(m.at)
              }}
              onEditMarker={(m, x, y) => {
                setContextTarget(null)
                setMarkerDraft({ id: m.id, at: m.at, colour: m.colour, label: m.label, x, y })
              }}
              onContextMenuMarker={(m, x, y) =>
                openContext({ kind: 'marker', markerId: m.id, x, y })
              }
            />

            {/* 1. Captions track */}
            {(() => {
              const rowH = rowHeightOf('captions', 1)
              const boxes = layoutTimeSpansToBoxes(captionData.chunks, pxPerMs)
              return (
                <div
                  role="region"
                  aria-label="Captions"
                  className={cx('tl-track tl-caps', capsMeta?.hidden && 'tl-track-dim')}
                  data-tl-track="captions"
                  data-mode={captionData.mode}
                  style={{ height: `${rowH}px` }}
                >
                  <div
                    className="tl-chip-wrap"
                    style={{ left: `${padLeft}px`, width: `${capBoxWidth}px` }}
                  >
                    {visibleChunkIndices.map((idx) => {
                      const chunk = captionData.chunks[idx]!
                      const box = boxes[idx]!
                      const compact = box.widthPx < 22
                      const isWord = captionData.mode === 'words'
                      const selected = isWord && selectionSet.has(`word:${idx}`)
                      const editing = isWord && editingWordIdx === idx
                      if (editing) {
                        return (
                          <input
                            key={`edit-${idx}`}
                            className="tl-chip-input"
                            type="text"
                            autoFocus
                            value={wordDraft}
                            style={{
                              left: `${box.leftPx}px`,
                              width: `${Math.max(48, box.widthPx)}px`,
                            }}
                            onChange={(e) => setWordDraft(e.target.value)}
                            onBlur={() => {
                              const nextText = wordDraft.trim()
                              setEditingWordIdx(null)
                              if (nextText && nextText !== chunk.text) {
                                applyEdit((d) => importEditCaptionWord(d, idx, nextText))
                              }
                            }}
                            onKeyDown={(e) => {
                              e.stopPropagation()
                              if (e.key === 'Enter') e.currentTarget.blur()
                              else if (e.key === 'Escape') setEditingWordIdx(null)
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                          />
                        )
                      }
                      return (
                        <button
                          key={chunk.chunkIndex}
                          ref={(el) => {
                            if (!el) return void chipRefs.current.delete(idx)
                            chipRefs.current.set(idx, el)
                            if (idx === litChipIndexRef.current) el.setAttribute('data-lit', 'true')
                          }}
                          type="button"
                          className={cx('tl-chip', selected && 'tl-chip-sel')}
                          data-tl-kind={isWord ? 'word' : 'phrase'}
                          data-tl-index={idx}
                          data-compact={compact ? 'true' : undefined}
                          aria-label={
                            isWord
                              ? wordAriaLabel(words[idx]!)
                              : phraseAriaLabel(chunk.text, chunk.at, chunk.end)
                          }
                          style={{ left: `${box.leftPx}px`, width: `${box.widthPx}px` }}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!isWord) {
                              clock.seek(chunk.at)
                              store.getState().setPlayhead(chunk.at)
                              return
                            }
                            if (e.shiftKey || e.metaKey || e.ctrlKey) {
                              store.getState().toggleSelection({ kind: 'word', index: idx })
                            } else {
                              store.getState().select({ kind: 'word', index: idx })
                            }
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            if (!isWord) {
                              // Zoom into word editing mode centered on phrase
                              const medianDur = Math.max(150, chunk.end - chunk.at)
                              commitZoomImmediate(
                                Math.max(
                                  0.32,
                                  48 /
                                    (medianDur / Math.max(1, chunk.endWord - chunk.startWord + 1)),
                                ),
                              )
                            } else {
                              setWordDraft(chunk.text)
                              setEditingWordIdx(idx)
                            }
                          }}
                        >
                          {compact ? '' : chunk.text}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })()}

            {/* 2. Overlays track (collapses cleanly when empty) */}
            {hasOverlays &&
              (() => {
                const unitRowH = rowHeightOf('overlay:0', 1)
                const totalH = unitRowH * overlayLayout.rowCount
                return (
                  <div
                    role="region"
                    aria-label="Overlays"
                    className={cx('tl-track tl-ovs', ovMeta?.hidden && 'tl-track-dim')}
                    data-tl-track="overlay:0"
                    style={{ height: `${totalH}px` }}
                  >
                    {overlayLayout.items.map(({ item: ov, row, startMs, endMs }) => {
                      if (endMs < visWindow.startMs || startMs > visWindow.endMs) return null
                      const leftPx = padLeft + msToPx(startMs, pxPerMs)
                      const widthPx = Math.max(6, msToPx(ov.dur, pxPerMs))
                      const selected = selectionSet.has(`overlay:${ov.id}`)
                      const locked = isTrackLocked(doc, `overlay:${ov.lane}` as TrackId)
                      return (
                        <div
                          key={ov.id}
                          ref={setWrapRef(`overlay:${ov.id}`)}
                          className={cx('tl-item-wrap tl-ov-wrap', selected && 'tl-item-sel')}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            top: `${row * unitRowH + 2}px`,
                            height: `${Math.max(20, unitRowH - 4)}px`,
                          }}
                        >
                          <button
                            type="button"
                            className="tl-item-btn tl-ov"
                            data-tl-kind="overlay"
                            data-tl-id={ov.id}
                            aria-label={overlayAriaLabel(doc, ov, names)}
                            onClick={(e) => handleClipClick(e, { kind: 'overlay', id: ov.id })}
                            onPointerDown={(e) => {
                              suppressClickRef.current = false
                              startItemDrag(e, {
                                kind: 'overlay',
                                id: ov.id,
                                at: ov.at,
                                dur: ov.dur,
                                lane: ov.lane,
                                rowH: unitRowH,
                              })
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              openContext({
                                kind: 'overlay',
                                overlayId: ov.id,
                                x: e.clientX,
                                y: e.clientY,
                              })
                            }}
                          >
                            <span className="tl-item-lbl">
                              {mediaShortName(doc, ov.media, names)}
                            </span>
                          </button>
                          {!locked && (
                            <>
                              <span
                                className="tl-trim-h tl-handle-l"
                                data-trim="start"
                                onPointerDown={(e) =>
                                  startTrimDrag(
                                    e,
                                    { kind: 'overlay', id: ov.id, at: ov.at, dur: ov.dur },
                                    'start',
                                  )
                                }
                              />
                              <span
                                className="tl-trim-h tl-handle-r"
                                data-trim="end"
                                onPointerDown={(e) =>
                                  startTrimDrag(
                                    e,
                                    { kind: 'overlay', id: ov.id, at: ov.at, dur: ov.dur },
                                    'end',
                                  )
                                }
                              />
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })()}

            {/* 3. Texts track (collapses cleanly when empty) */}
            {hasTexts &&
              (() => {
                const unitRowH = rowHeightOf('text:0', 1)
                const totalH = unitRowH * textLayout.rowCount
                return (
                  <div
                    role="region"
                    aria-label="Texts"
                    className={cx('tl-track tl-txs', txMeta?.hidden && 'tl-track-dim')}
                    data-tl-track="text:0"
                    style={{ height: `${totalH}px` }}
                  >
                    {textLayout.items.map(({ item: tx, row, startMs, endMs }) => {
                      if (endMs < visWindow.startMs || startMs > visWindow.endMs) return null
                      const leftPx = padLeft + msToPx(startMs, pxPerMs)
                      const widthPx = Math.max(6, msToPx(tx.dur, pxPerMs))
                      const selected = selectionSet.has(`text:${tx.id}`)
                      const locked = isTrackLocked(doc, `text:${tx.lane}` as TrackId)
                      return (
                        <div
                          key={tx.id}
                          ref={setWrapRef(`text:${tx.id}`)}
                          className={cx('tl-item-wrap tl-tx-wrap', selected && 'tl-item-sel')}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            top: `${row * unitRowH + 2}px`,
                            height: `${Math.max(20, unitRowH - 4)}px`,
                          }}
                        >
                          <button
                            type="button"
                            className="tl-item-btn tl-tx"
                            data-tl-kind="text"
                            data-tl-id={tx.id}
                            aria-label={textAriaLabel(tx)}
                            onClick={(e) => handleClipClick(e, { kind: 'text', id: tx.id })}
                            onPointerDown={(e) => {
                              suppressClickRef.current = false
                              startItemDrag(e, {
                                kind: 'text',
                                id: tx.id,
                                at: tx.at,
                                dur: tx.dur,
                                lane: tx.lane,
                                rowH: unitRowH,
                              })
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              openContext({
                                kind: 'text',
                                textId: tx.id,
                                x: e.clientX,
                                y: e.clientY,
                              })
                            }}
                          >
                            <span className="tl-item-lbl">{tx.text.trim() || 'Title'}</span>
                          </button>
                          {!locked && (
                            <>
                              <span
                                className="tl-trim-h tl-handle-l"
                                data-trim="start"
                                onPointerDown={(e) =>
                                  startTrimDrag(
                                    e,
                                    { kind: 'text', id: tx.id, at: tx.at, dur: tx.dur },
                                    'start',
                                  )
                                }
                              />
                              <span
                                className="tl-trim-h tl-handle-r"
                                data-trim="end"
                                onPointerDown={(e) =>
                                  startTrimDrag(
                                    e,
                                    { kind: 'text', id: tx.id, at: tx.at, dur: tx.dur },
                                    'end',
                                  )
                                }
                              />
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })()}

            {/* 4. Main video track */}
            {(() => {
              const rowH = rowHeightOf('video', 1)
              const locked = isTrackLocked(doc, 'video')
              return (
                <div
                  role="region"
                  aria-label="Main video"
                  className={cx('tl-track tl-main', vidMeta?.hidden && 'tl-track-dim')}
                  data-tl-track="video"
                  style={{ height: `${rowH}px` }}
                >
                  {doc.main.map((seg, i) => {
                    const startMs = mainLayout.starts[i]!
                    const durMs = segmentLen(seg)
                    const endMs = startMs + durMs
                    if (endMs < visWindow.startMs || startMs > visWindow.endMs) return null
                    const leftPx = padLeft + msToPx(startMs, pxPerMs)
                    const widthPx = Math.max(8, msToPx(durMs, pxPerMs))
                    const segVisLeft = Math.max(0, visWindow.startPx - msToPx(startMs, pxPerMs))
                    const segVisRight = Math.min(
                      widthPx,
                      visWindow.endPx - msToPx(startMs, pxPerMs),
                    )
                    const selected = selectionSet.has(`segment:${seg.id}`)
                    const syncFrames = syncBySegId.segMap.get(seg.id)
                    const segTitle = mediaShortName(doc, seg.media, names)

                    return (
                      <div
                        key={seg.id}
                        ref={setWrapRef(`segment:${seg.id}`)}
                        className={cx(
                          'tl-seg-wrap',
                          selected && 'tl-item-sel',
                          seg.detached && 'tl-seg-detached',
                        )}
                        data-tl-seg-id={seg.id}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                          height: `${rowH - 4}px`,
                        }}
                      >
                        <button
                          type="button"
                          className="tl-seg"
                          data-tl-kind="segment"
                          data-tl-id={seg.id}
                          aria-label={segmentAriaLabel(doc, seg, i, startMs, names)}
                          onClick={(e) => handleClipClick(e, { kind: 'segment', id: seg.id })}
                          onPointerDown={(e) => {
                            suppressClickRef.current = false
                            startItemDrag(e, {
                              kind: 'segment',
                              id: seg.id,
                              index: i,
                              seg,
                              startMs,
                              dur: durMs,
                            })
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            openContext({
                              kind: 'segment',
                              segmentId: seg.id,
                              x: e.clientX,
                              y: e.clientY,
                            })
                          }}
                        >
                          <div className="tl-seg-thumbs" aria-hidden="true">
                            <ThumbStrip
                              cache={thumbCacheRef.current ?? undefined}
                              media={seg.media}
                              widthPx={widthPx}
                              heightPx={Math.max(20, rowH - 6)}
                              pxPerMs={pxPerMs}
                              visLeftPx={segVisLeft}
                              visRightPx={segVisRight}
                              inMs={seg.in}
                              outMs={seg.out}
                              speed={seg.speed}
                            />
                          </div>
                          <div className="tl-seg-head">
                            <span className="tl-seg-name">{segTitle}</span>
                            {seg.speed !== 1 && <span className="tl-seg-meta">{seg.speed}x</span>}
                            {syncFrames !== undefined && syncFrames !== 0 && (
                              <span className="tl-sync-badge" title="Out of sync with linked sound">
                                {syncFrames > 0 ? `+${syncFrames}f` : `${syncFrames}f`}
                              </span>
                            )}
                          </div>
                        </button>

                        {!locked && (
                          <>
                            <span
                              className="tl-trim-h tl-handle-l"
                              data-trim="start"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  {
                                    kind: 'segment',
                                    id: seg.id,
                                    index: i,
                                    origIn: seg.in,
                                    origOut: seg.out,
                                    startMs,
                                    speed: seg.speed,
                                  },
                                  'start',
                                )
                              }
                            />
                            <span
                              className="tl-trim-h tl-handle-r"
                              data-trim="end"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  {
                                    kind: 'segment',
                                    id: seg.id,
                                    index: i,
                                    origIn: seg.in,
                                    origOut: seg.out,
                                    startMs,
                                    speed: seg.speed,
                                  },
                                  'end',
                                )
                              }
                            />
                          </>
                        )}

                        {i > 0 && (
                          <button
                            type="button"
                            className={cx('tl-tr-btn', seg.transition && 'tl-tr-active')}
                            aria-label={transitionAriaLabel(seg, i)}
                            title={transitionAriaLabel(seg, i)}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation()
                              store.getState().select({ kind: 'transition', segmentId: seg.id })
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation()
                              const nextTr = seg.transition ? null : readLastTransition()
                              const res = applyEdit((d) =>
                                setTransition(d, seg.id, nextTr, { ripple }),
                              )
                              if (res.ok && nextTr) saveLastTransition(nextTr)
                            }}
                          />
                        )}

                        {seg.zooms.map((z, zi) => (
                          <button
                            key={zi}
                            type="button"
                            className="tl-zoom-pin"
                            aria-label={zoomAriaLabel(i, startMs, z.at, z.dur, z.scale)}
                            style={{
                              left: `${msToPx(z.at, pxPerMs)}px`,
                              width: `${Math.max(4, msToPx(z.dur, pxPerMs))}px`,
                            }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation()
                              store
                                .getState()
                                .select({ kind: 'zoom', segmentId: seg.id, index: zi })
                            }}
                          />
                        ))}
                      </div>
                    )
                  })}
                </div>
              )
            })()}

            {/* 5. Stream sound track (`sound`, A1): shows attached segment waveforms AND detached `voice` items */}
            {(() => {
              const unitRowH = rowHeightOf('sound', 1)
              const rowH = unitRowH * voiceLaneLayout.rowCount
              const locked = isTrackLocked(doc, 'sound')
              const mutedTrack = soundMeta?.mute === true
              return (
                <div
                  role="region"
                  aria-label="Stream sound"
                  className={cx('tl-track tl-sound', mutedTrack && 'tl-track-dim')}
                  data-tl-track="sound"
                  style={{ height: `${rowH}px` }}
                >
                  {/* Un-detached attached stream sound slices */}
                  {doc.main.map((seg, i) => {
                    if (seg.detached) return null
                    const startMs = mainLayout.starts[i]!
                    const durMs = segmentLen(seg)
                    const endMs = startMs + durMs
                    if (endMs < visWindow.startMs || startMs > visWindow.endMs) return null
                    const leftPx = padLeft + msToPx(startMs, pxPerMs)
                    const widthPx = Math.max(8, msToPx(durMs, pxPerMs))
                    const segVisLeft = Math.max(0, visWindow.startPx - msToPx(startMs, pxPerMs))
                    const segVisRight = Math.min(
                      widthPx,
                      visWindow.endPx - msToPx(startMs, pxPerMs),
                    )
                    const selected = selectionSet.has(`segment:${seg.id}`)
                    const innerH = Math.max(18, unitRowH - 4)

                    return (
                      <div
                        key={`ss-${seg.id}`}
                        ref={setWrapRef(`stream-sound:${seg.id}`)}
                        className={cx('tl-item-wrap tl-ss-wrap', selected && 'tl-item-sel')}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                          top: '2px',
                          height: `${innerH}px`,
                        }}
                        onPointerDown={(e) => {
                          suppressClickRef.current = false
                          startItemDrag(e, {
                            kind: 'stream-sound',
                            id: seg.id,
                            seg,
                            startMs,
                            dur: durMs,
                          })
                        }}
                      >
                        <button
                          type="button"
                          className="tl-item-btn tl-audio tl-ss"
                          data-tl-kind="stream-sound"
                          data-tl-id={seg.id}
                          aria-label={streamSoundAriaLabel(doc, seg, i, startMs, names)}
                          onClick={(e) => handleClipClick(e, { kind: 'segment', id: seg.id })}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            openContext({
                              kind: 'streamSound',
                              segmentId: seg.id,
                              x: e.clientX,
                              y: e.clientY,
                            })
                          }}
                        >
                          <div className="tl-audio-wave" aria-hidden="true">
                            <WaveformStrip
                              peaks={peaks[seg.media]}
                              widthPx={widthPx}
                              heightPx={innerH}
                              pxPerMs={pxPerMs}
                              visLeftPx={segVisLeft}
                              visRightPx={segVisRight}
                              selected={selected}
                              kind="segment"
                              inMs={seg.in}
                              outMs={seg.out}
                              speed={seg.speed}
                            />
                          </div>
                          <span className="tl-audio-label">Stream sound</span>
                        </button>

                        <AudioEnvelope
                          clipId={`ss-${seg.id}`}
                          widthPx={widthPx}
                          heightPx={innerH}
                          durMs={durMs}
                          fadeInMs={0}
                          fadeOutMs={0}
                          volume={seg.volume}
                          locked={locked}
                          pxPerMs={pxPerMs}
                          onPreviewStart={() => store.getState().beginDrag('volume')}
                          onCommitVolume={(v) => {
                            store.getState().endDrag()
                            applyEdit((d) => setSegmentVolume(d, seg.id, v))
                          }}
                          onCommitFade={(edge, fadeMs) => {
                            store.getState().endDrag()
                            applyEdit((d) => {
                              const det = detachSegmentSound(d, seg.id)
                              if (!det.ok) return det
                              const voice = det.doc.audio.find((a) => a.voice && a.link === seg.id)
                              if (!voice) return det
                              return moveAudio(
                                det.doc,
                                voice.id,
                                edge === 'in' ? { fade_in: fadeMs } : { fade_out: fadeMs },
                                { chain: false },
                              )
                            })
                          }}
                        />

                        {!locked && (
                          <>
                            <span
                              className="tl-trim-h tl-handle-l"
                              data-trim="start"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  {
                                    kind: 'stream-sound',
                                    id: seg.id,
                                    index: i,
                                    origIn: seg.in,
                                    origOut: seg.out,
                                    startMs,
                                    dur: durMs,
                                    speed: seg.speed,
                                  },
                                  'start',
                                )
                              }
                            />
                            <span
                              className="tl-trim-h tl-handle-r"
                              data-trim="end"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  {
                                    kind: 'stream-sound',
                                    id: seg.id,
                                    index: i,
                                    origIn: seg.in,
                                    origOut: seg.out,
                                    startMs,
                                    dur: durMs,
                                    speed: seg.speed,
                                  },
                                  'end',
                                )
                              }
                            />
                          </>
                        )}
                      </div>
                    )
                  })}

                  {/* Detached `voice` audio items on Track `sound` */}
                  {voiceLaneLayout.items.map(({ item: a, row, startMs, endMs }) => {
                    if (endMs < visWindow.startMs || startMs > visWindow.endMs) return null
                    const leftPx = padLeft + msToPx(startMs, pxPerMs)
                    const widthPx = Math.max(8, msToPx(a.dur, pxPerMs))
                    const segVisLeft = Math.max(0, visWindow.startPx - msToPx(startMs, pxPerMs))
                    const segVisRight = Math.min(
                      widthPx,
                      visWindow.endPx - msToPx(startMs, pxPerMs),
                    )
                    const selected =
                      selectionSet.has(`audio:${a.id}`) ||
                      (chain && a.link !== undefined && selectionSet.has(`segment:${a.link}`))
                    const innerH = Math.max(18, unitRowH - 4)
                    const syncFrames = syncBySegId.audioMap.get(a.id)

                    return (
                      <div
                        key={a.id}
                        ref={setWrapRef(`audio:${a.id}`)}
                        className={cx('tl-item-wrap tl-voice-wrap', selected && 'tl-item-sel')}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                          top: `${row * unitRowH + 2}px`,
                          height: `${innerH}px`,
                        }}
                        onPointerDown={(e) => {
                          suppressClickRef.current = false
                          startItemDrag(e, { kind: 'audio', id: a.id, item: a, rowH: unitRowH })
                        }}
                      >
                        <button
                          type="button"
                          className="tl-item-btn tl-audio tl-voice"
                          data-tl-kind="audio"
                          data-tl-id={a.id}
                          aria-label={audioAriaLabel(doc, a, names)}
                          onClick={(e) => handleClipClick(e, { kind: 'audio', id: a.id })}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            openContext({
                              kind: 'audio',
                              audioId: a.id,
                              x: e.clientX,
                              y: e.clientY,
                            })
                          }}
                        >
                          <div className="tl-audio-wave" aria-hidden="true">
                            <WaveformStrip
                              peaks={peaks[a.media]}
                              widthPx={widthPx}
                              heightPx={innerH}
                              pxPerMs={pxPerMs}
                              visLeftPx={segVisLeft}
                              visRightPx={segVisRight}
                              selected={selected}
                              kind="audio"
                              inMs={a.in}
                              durMs={a.dur}
                              loop={a.loop}
                              loopOffsetMs={a.loop_offset}
                              volume={a.volume}
                            />
                          </div>
                          <div className="tl-audio-head">
                            <span className="tl-audio-label">
                              {mediaShortName(doc, a.media, names)}
                              {(a.speed ?? 1) !== 1 ? ` ${a.speed}x` : ''}
                            </span>
                            {syncFrames !== undefined && syncFrames !== 0 && (
                              <span className="tl-sync-badge" title="Out of sync with linked video">
                                {syncFrames > 0 ? `+${syncFrames}f` : `${syncFrames}f`}
                              </span>
                            )}
                          </div>
                        </button>

                        <AudioEnvelope
                          clipId={a.id}
                          widthPx={widthPx}
                          heightPx={innerH}
                          durMs={a.dur}
                          fadeInMs={a.fade_in}
                          fadeOutMs={a.fade_out}
                          volume={a.volume}
                          locked={locked}
                          pxPerMs={pxPerMs}
                          onPreviewStart={() => store.getState().beginDrag('audio')}
                          onCommitVolume={(v) => {
                            store.getState().endDrag()
                            applyEdit((d) => moveAudio(d, a.id, { volume: v }, { chain: false }))
                          }}
                          onCommitFade={(edge, fadeMs) => {
                            store.getState().endDrag()
                            applyEdit((d) =>
                              moveAudio(
                                d,
                                a.id,
                                edge === 'in' ? { fade_in: fadeMs } : { fade_out: fadeMs },
                                { chain: false },
                              ),
                            )
                          }}
                        />

                        {!locked && (
                          <>
                            <span
                              className="tl-trim-h tl-handle-l"
                              data-trim="start"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  { kind: 'audio', id: a.id, at: a.at, dur: a.dur },
                                  'start',
                                )
                              }
                            />
                            <span
                              className="tl-trim-h tl-handle-r"
                              data-trim="end"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  { kind: 'audio', id: a.id, at: a.at, dur: a.dur },
                                  'end',
                                )
                              }
                            />
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })()}

            {/* 6. Sound effect / music tracks (`audio:<lane>`, A2+) */}
            {soundLanes.map((lane, laneOrder) => {
              const trackId = `audio:${lane}` as TrackId
              const laneItems = musicItems.filter((a) => a.lane === lane)
              const laneLayout =
                laneItems.length > 0
                  ? layoutTrackLanes(laneItems)
                  : { items: [], laneBands: [], rowCount: 1 }
              const unitRowH = rowHeightOf(trackId, 1)
              const rowH = unitRowH * laneLayout.rowCount
              const meta = trackMetaMap.get(trackId)
              const locked = isTrackLocked(doc, trackId)
              const ariaLabel = laneOrder === 0 ? 'Audio' : defaultTrackCodeAndName(trackId).name

              return (
                <div
                  key={trackId}
                  role="region"
                  aria-label={ariaLabel}
                  className={cx('tl-track tl-audios', meta?.mute && 'tl-track-dim')}
                  data-tl-track={trackId}
                  style={{ height: `${rowH}px` }}
                >
                  {laneLayout.items.map(({ item: a, row, startMs, endMs }) => {
                    if (endMs < visWindow.startMs || startMs > visWindow.endMs) return null
                    const leftPx = padLeft + msToPx(startMs, pxPerMs)
                    const widthPx = Math.max(8, msToPx(a.dur, pxPerMs))
                    const segVisLeft = Math.max(0, visWindow.startPx - msToPx(startMs, pxPerMs))
                    const segVisRight = Math.min(
                      widthPx,
                      visWindow.endPx - msToPx(startMs, pxPerMs),
                    )
                    const selected = selectionSet.has(`audio:${a.id}`)
                    const innerH = Math.max(18, unitRowH - 4)

                    return (
                      <div
                        key={a.id}
                        ref={setWrapRef(`audio:${a.id}`)}
                        className={cx('tl-item-wrap tl-au-wrap', selected && 'tl-item-sel')}
                        style={{
                          left: `${leftPx}px`,
                          width: `${widthPx}px`,
                          top: `${row * unitRowH + 2}px`,
                          height: `${innerH}px`,
                        }}
                        onPointerDown={(e) => {
                          suppressClickRef.current = false
                          startItemDrag(e, { kind: 'audio', id: a.id, item: a, rowH: unitRowH })
                        }}
                      >
                        <button
                          type="button"
                          className="tl-item-btn tl-audio"
                          data-tl-kind="audio"
                          data-tl-id={a.id}
                          aria-label={audioAriaLabel(doc, a, names)}
                          onClick={(e) => handleClipClick(e, { kind: 'audio', id: a.id })}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            openContext({
                              kind: 'audio',
                              audioId: a.id,
                              x: e.clientX,
                              y: e.clientY,
                            })
                          }}
                        >
                          <div className="tl-audio-wave" aria-hidden="true">
                            <WaveformStrip
                              peaks={peaks[a.media]}
                              widthPx={widthPx}
                              heightPx={innerH}
                              pxPerMs={pxPerMs}
                              visLeftPx={segVisLeft}
                              visRightPx={segVisRight}
                              selected={selected}
                              kind="audio"
                              inMs={a.in}
                              durMs={a.dur}
                              loop={a.loop}
                              loopOffsetMs={a.loop_offset}
                              volume={a.volume}
                            />
                          </div>
                          <span className="tl-audio-label">
                            {mediaShortName(doc, a.media, names)}
                          </span>
                        </button>

                        <AudioEnvelope
                          clipId={a.id}
                          widthPx={widthPx}
                          heightPx={innerH}
                          durMs={a.dur}
                          fadeInMs={a.fade_in}
                          fadeOutMs={a.fade_out}
                          volume={a.volume}
                          locked={locked}
                          pxPerMs={pxPerMs}
                          onPreviewStart={() => store.getState().beginDrag('audio')}
                          onCommitVolume={(v) => {
                            store.getState().endDrag()
                            applyEdit((d) => moveAudio(d, a.id, { volume: v }, { chain: false }))
                          }}
                          onCommitFade={(edge, fadeMs) => {
                            store.getState().endDrag()
                            applyEdit((d) =>
                              moveAudio(
                                d,
                                a.id,
                                edge === 'in' ? { fade_in: fadeMs } : { fade_out: fadeMs },
                                { chain: false },
                              ),
                            )
                          }}
                        />

                        {!locked && (
                          <>
                            <span
                              className="tl-trim-h tl-handle-l"
                              data-trim="start"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  { kind: 'audio', id: a.id, at: a.at, dur: a.dur },
                                  'start',
                                )
                              }
                            />
                            <span
                              className="tl-trim-h tl-handle-r"
                              data-trim="end"
                              onPointerDown={(e) =>
                                startTrimDrag(
                                  e,
                                  { kind: 'audio', id: a.id, at: a.at, dur: a.dur },
                                  'end',
                                )
                              }
                            />
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}

            {/* Playhead needle (moves via CSS transform3d on DOM ref with 0 React renders) */}
            {!isPhone && (
              <div ref={playheadRef} className="tl-playhead" aria-hidden="true">
                <div className="tl-playhead-cap" />
              </div>
            )}

            <div ref={snapGuideRef} className="tl-snap-line" aria-hidden="true" />
            <div ref={marqueeRef} className="tl-marquee" aria-hidden="true" />
          </div>
        </div>

        {isPhone && <div className="tl-phone-ph" aria-hidden="true" />}

        {!isPhone && mixerOpen && (
          <MixerPanel
            doc={doc}
            soundTrackIds={soundTrackIds}
            soloTracks={soloTracks}
            clock={clock}
            onUpdateTrack={handleUpdateTrack}
            onBeginDrag={() => store.getState().beginDrag('fader')}
            onEndDrag={() => store.getState().endDrag()}
            onToggleSolo={(id) => store.getState().toggleSoloTrack(id)}
            onClose={() => setMixerOpen(false)}
          />
        )}
      </div>

      <SelectionBar
        doc={doc}
        selection={selection}
        ripple={ripple}
        store={store}
        getPlayheadMs={() => clock.ms}
        say={say}
        onEditWord={(idx) => {
          setWordDraft(words[idx]?.text ?? '')
          setEditingWordIdx(idx)
        }}
      />

      <ContextMenu
        target={contextTarget}
        markerDraft={markerDraft}
        doc={doc}
        selection={selection}
        clipboard={clipboard}
        soloTracks={soloTracks}
        chain={chain}
        onClose={() => {
          setContextTarget(null)
          setMarkerDraft(null)
        }}
        onSplit={() => applyEdit((d) => splitSelectedAtPlayhead(d, selection, clock.ms, { chain }))}
        onDetachSound={(segmentId) => {
          let created: string | null = null
          const res = applyEdit((d) => {
            const det = detachSegmentSound(d, segmentId)
            if (det.ok)
              created = det.doc.audio.find((a) => a.voice && a.link === segmentId)?.id ?? null
            return det
          })
          if (res.ok && created) store.getState().select({ kind: 'audio', id: created })
        }}
        onLinkAudio={(auId, segId) => applyEdit((d) => linkAudioToSegment(d, auId, segId))}
        onUnlinkAudio={(auId) => applyEdit((d) => unlinkAudio(d, auId))}
        onSyncAudio={(auId) => applyEdit((d) => syncLinkedAudio(d, auId))}
        onResetAudioVolume={(auId) =>
          applyEdit((d) => moveAudio(d, auId, { volume: 100 }, { chain: false }))
        }
        onResetAudioFades={(auId) =>
          applyEdit((d) => moveAudio(d, auId, { fade_in: 0, fade_out: 0 }, { chain: false }))
        }
        onResetSegmentVolume={(segId) => applyEdit((d) => setSegmentVolume(d, segId, 100))}
        onDuplicate={() => applyEdit((d) => duplicateSelection(d, selection, { chain }))}
        onCopy={() => {
          store.getState().setClipboard(buildClipboardFromSelection(doc, selection, { chain }))
          tell('Copied')
        }}
        onPaste={() => {
          if (clipboard) applyEdit((d) => pasteClipboardItems(d, clipboard, clock.ms, { chain }))
        }}
        onDelete={() => applyEdit((d) => deleteSelected(d, selection, ripple, { chain }))}
        onApplyTransition={(segId) => {
          const tr = readLastTransition()
          const res = applyEdit((d) => setTransition(d, segId, tr, { ripple }))
          if (res.ok) saveLastTransition(tr)
        }}
        onUpdateTrack={handleUpdateTrack}
        onToggleSolo={(id) => store.getState().toggleSoloTrack(id)}
        onResetTrackHeight={resetTrackHeight}
        onAddMarker={(at, colour, label) =>
          applyEdit((d) => addMarker(d, { at, colour, ...(label !== undefined ? { label } : {}) }))
        }
        onSaveMarker={(id, at, colour, label) => {
          if (id) applyEdit((d) => updateMarker(d, id, { at, colour, label }))
          else applyEdit((d) => addMarker(d, { at, colour, label }))
        }}
        onDeleteMarker={(id) => applyEdit((d) => deleteMarker(d, id))}
        onOpenMarkerEdit={(id, x, y) => {
          const m = doc.markers?.find((x0) => x0.id === id)
          if (m) {
            setContextTarget(null)
            setMarkerDraft({ id: m.id, at: m.at, colour: m.colour, label: m.label, x, y })
          }
        }}
        onFitTimeline={handleFitTimeline}
        onZoomToFrames={(atMs) => {
          const frameZoom = Math.min(maxPx, Math.max(2.6, (44 * fps) / 1000))
          commitZoomImmediate(frameZoom)
          if (scrollerRef.current) {
            const x = Math.max(0, padLeft + msToPx(atMs, frameZoom) - viewportWidth / 2)
            scrollerRef.current.scrollLeft = x
            setScrollLeft(x)
          }
        }}
      />
    </div>
  )
}

export const TimelinePanel = Timeline

function visibleSpanMatch(spans: readonly { at: Ms; end: Ms }[], t: Ms): number {
  let lo = 0
  let hi = spans.length - 1
  let best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const w = spans[mid]!
    if (t >= w.at) {
      if (t < w.end) best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function importEditCaptionWord(doc: ReelDoc, index: number, text: string): EditResult {
  return editCaptionWordText(doc, index, text)
}
