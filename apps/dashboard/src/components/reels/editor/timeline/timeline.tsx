import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useStore } from 'zustand'
import {
  ArrowsOutLineHorizontal,
  CaretDoubleRight,
  Image as ImageIcon,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  MusicNotes,
  Pause,
  Play,
  Plus,
  SplitHorizontal,
  Sticker as StickerIcon,
  TextT,
} from '@phosphor-icons/react'
import { layoutMain, segmentLen, type Ms, type PackAsset, type ReelDoc } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import {
  moveAudio,
  moveOverlay,
  moveSegment,
  moveText,
  setCaptionWordTime,
  setTransition,
  trimAudio,
  trimOverlay,
  trimSegment,
  trimText,
  type EditResult,
} from '../../core/ops'
import {
  collectSnapTargets,
  frameAt,
  msAtFrame,
  roundToFrame,
  snapSpan,
  snapTime,
} from '../../core/snap'
import type { SelectionItem } from '../../core/store'
import { MIN_TRANSITION_MS } from '../../core/validate'
import { useEditor } from '../context'
import {
  buildCaptionChunks,
  CAPTION_WORD_MIN_PX,
  laneAtOffsetY,
  layoutTrackLanes,
  medianWordDurationMs,
  type CaptionChunk,
  type LaneBand,
} from './layout'
import {
  adjacentCut,
  clampZoom,
  computeCutPoints,
  computeRulerTicks,
  DEFAULT_PX_PER_MS,
  DESKTOP_PAD_LEFT,
  findSpanUnderPlayhead,
  fitPxPerMs,
  formatDuration,
  formatTimecode,
  MAX_PX_PER_MS,
  MIN_PX_PER_MS,
  pxToMs,
  sliderFromZoom,
  visibleSpanIndices,
  visibleTimeWindow,
  zoomAroundPoint,
  zoomFromSlider,
  type VirtualWindow,
} from './math'
import {
  addStickerAtPlayhead,
  addTextAtPlayhead,
  audioAriaLabel,
  deleteSelected,
  duplicateSelected,
  isSameSelectionItem,
  mediaShortName,
  moveItemByFrames,
  overlayAriaLabel,
  phraseAriaLabel,
  segmentAriaLabel,
  selectionKey,
  splitSelectedAtPlayhead,
  textAriaLabel,
  transitionAriaLabel,
  trimItemToPlayhead,
  wordAriaLabel,
  zoomAriaLabel,
} from './ops-helpers'
import { SelectionBar } from './SelectionBar'
import { createThumbCache } from './thumbs'
import { ThumbStrip } from './ThumbStrip'
import { WaveformStrip } from './WaveformStrip'
import './timeline.css'

const ROW_H = 28
const ROW_GAP = 4
const RULER_H = 28
const TRACK_GAP = 6
const MAIN_H = 74
const LONG_PRESS_MS = 350
const OVERSCAN_MAX_PX = 360

function computeOverscan(viewportW: number): number {
  return Math.max(180, Math.min(OVERSCAN_MAX_PX, Math.round(viewportW * 0.35)))
}

export interface TimelineProps {
  className?: string | undefined
}

interface MarqueeBox {
  items: SelectionItem[]
  leftPx: number
  rightPx: number
  topY: number
  bottomY: number
}

const COMPACT_CHIP_LABEL_PX = 22
const WHEEL_SETTLE_MS = 85

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (document.querySelector('dialog[open]')) return true
  return !!target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
}

/** Interactive multi-track timeline reading state from `useEditor()`. */
export function Timeline({ className }: TimelineProps) {
  const { api, reelId, store, clock, copies, peaks, names, say } = useEditor()

  // Narrow selectors so unrelated store fields or playhead moves never re-render Timeline.
  const main = useStore(store, (s) => s.doc.main)
  const overlays = useStore(store, (s) => s.doc.overlays)
  const texts = useStore(store, (s) => s.doc.texts)
  const captions = useStore(store, (s) => s.doc.captions)
  const audio = useStore(store, (s) => s.doc.audio)
  const media = useStore(store, (s) => s.doc.media)
  const fps = useStore(store, (s) => s.doc.canvas.fps)
  const selection = useStore(store, (s) => s.selection)
  const ripple = useStore(store, (s) => s.ripple)

  const docSnapshot = useMemo<ReelDoc>(
    () => ({
      v: 1,
      title: '',
      hashtags: [],
      canvas: { w: 1080, h: 1920, fps },
      style: null,
      media,
      main,
      overlays,
      texts,
      captions,
      audio,
      loudness: false,
    }),
    [fps, media, main, overlays, texts, captions, audio],
  )

  const mainLayout = useMemo(() => layoutMain(main), [main])
  const totalMs = mainLayout.total
  const cuts = useMemo(() => computeCutPoints(docSnapshot), [docSnapshot])

  const overlayLayout = useMemo(() => layoutTrackLanes(overlays), [overlays])
  const textLayout = useMemo(() => layoutTrackLanes(texts), [texts])
  const audioLayout = useMemo(() => layoutTrackLanes(audio), [audio])
  const hasOverlays = overlays.length > 0
  const hasTexts = texts.length > 0

  const rootRef = useRef<HTMLDivElement>(null)
  const addWrapRef = useRef<HTMLDivElement>(null)
  const addMenuRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const rulerRef = useRef<HTMLDivElement>(null)
  const playheadRef = useRef<HTMLDivElement>(null)
  const snapGuideRef = useRef<HTMLDivElement>(null)
  const dropGuideRef = useRef<HTMLDivElement>(null)
  const marqueeRef = useRef<HTMLDivElement>(null)
  const timecodeRef = useRef<HTMLTimeElement>(null)
  const overlayDropRef = useRef<HTMLDivElement>(null)
  const textDropRef = useRef<HTMLDivElement>(null)
  const audioDropRef = useRef<HTMLDivElement>(null)

  const chipRefs = useRef(new Map<number, HTMLButtonElement>())
  const litChipIndexRef = useRef<number>(-1)
  const suppressClickRef = useRef(false)

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1000,
    h: 240,
  }))
  const isPhone = viewportSize.w < 700
  const padLeft = isPhone ? Math.round(viewportSize.w / 2) : DESKTOP_PAD_LEFT
  const padRight = isPhone ? Math.round(viewportSize.w / 2) : 48

  const [pxPerMs, setPxPerMs] = useState<number>(DEFAULT_PX_PER_MS)
  const minZoom = useMemo(
    () => Math.min(MIN_PX_PER_MS, fitPxPerMs(totalMs, viewportSize.w, padLeft + padRight)),
    [totalMs, viewportSize.w, padLeft, padRight],
  )
  const sliderVal = useMemo(
    () => sliderFromZoom(pxPerMs, minZoom, MAX_PX_PER_MS),
    [pxPerMs, minZoom],
  )

  const captionData = useMemo(
    () =>
      captions
        ? buildCaptionChunks(captions.words, captions.max_words, pxPerMs)
        : { mode: 'words' as const, chunks: [] as CaptionChunk[], boxes: [] },
    [captions, pxPerMs],
  )

  const [isPlaying, setIsPlaying] = useState(() => clock.playing)
  const isPlayingRef = useRef(clock.playing)

  const thumbCache = useMemo(
    () => createThumbCache(api, reelId, () => clock.playing),
    [api, reelId, clock],
  )
  useEffect(() => () => thumbCache.dispose(), [thumbCache])
  useEffect(() => {
    if (copies > 0) thumbCache.renew()
  }, [thumbCache, copies])

  const [addOpen, setAddOpen] = useState(false)
  const addOpenRef = useRef(false)
  addOpenRef.current = addOpen
  const [packStickers, setPackStickers] = useState<{ packId: string; asset: PackAsset }[]>([])
  const packsFetchedRef = useRef(false)

  useEffect(() => {
    if (!addOpen) return
    const onDown = (ev: PointerEvent) => {
      const target = ev.target as Node
      if (
        (!addWrapRef.current || !addWrapRef.current.contains(target)) &&
        (!addMenuRef.current || !addMenuRef.current.contains(target))
      ) {
        setAddOpen(false)
      }
    }
    window.addEventListener('pointerdown', onDown)
    if (!packsFetchedRef.current && typeof api?.packs === 'function') {
      packsFetchedRef.current = true
      let alive = true
      api
        .packs()
        .then((res) => {
          if (!alive) return
          const collected: { packId: string; asset: PackAsset }[] = []
          for (const p of res.packs) {
            if (p.state === 'none') continue
            for (const a of p.assets) {
              if (a.kind === 'sticker') collected.push({ packId: p.id, asset: a })
              if (collected.length >= 24) break
            }
            if (collected.length >= 24) break
          }
          setPackStickers(collected)
        })
        .catch(() => {})
      return () => {
        alive = false
        window.removeEventListener('pointerdown', onDown)
      }
    }
    return () => window.removeEventListener('pointerdown', onDown)
  }, [addOpen, api])

  const [editingWordIdx, setEditingWordIdx] = useState<number | null>(null)
  const [editingText, setEditingText] = useState('')
  const editCancelledRef = useRef(false)
  const editInputRef = useRef<HTMLInputElement>(null)

  // Virtual window kept with generous overscan so scrolling stays render-free inside the buffer.
  const scrollLeftRef = useRef(0)
  const programmaticScrollRef = useRef(false)
  const userTouchingRef = useRef(false)
  const [renderWindow, setRenderWindow] = useState<VirtualWindow>(() =>
    visibleTimeWindow({
      scrollLeft: 0,
      viewportWidth: viewportSize.w,
      pxPerMs: DEFAULT_PX_PER_MS,
      padLeft,
      totalMs,
      overscanPx: computeOverscan(viewportSize.w),
    }),
  )
  const renderWindowRef = useRef(renderWindow)
  renderWindowRef.current = renderWindow

  const scrollRafRef = useRef(0)
  const dragRafRef = useRef(0)
  const pinchRafRef = useRef(0)
  const shuttleRafRef = useRef(0)
  const shuttleSpeedRef = useRef(0)
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wheelSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const liveZoomRef = useRef(DEFAULT_PX_PER_MS)
  const pinchStateRef = useRef<{
    baseZ: number
    anchorMs: number
    pointerX: number
  } | null>(null)
  const pendingCommitScrollRef = useRef<number | null>(null)

  const latestRef = useRef({
    doc: docSnapshot,
    main,
    mainLayout,
    cuts,
    captions,
    captionData,
    selection,
    ripple,
    fps,
    totalMs,
    pxPerMs,
    minZoom,
    isPhone,
    padLeft,
    padRight,
    hasOverlays,
    hasTexts,
    viewportW: viewportSize.w,
    editingWordIdx,
    overlayLayout,
    textLayout,
    audioLayout,
  })
  latestRef.current = {
    doc: docSnapshot,
    main,
    mainLayout,
    cuts,
    captions,
    captionData,
    selection,
    ripple,
    fps,
    totalMs,
    pxPerMs,
    minZoom,
    isPhone,
    padLeft,
    padRight,
    hasOverlays,
    hasTexts,
    viewportW: viewportSize.w,
    editingWordIdx,
    overlayLayout,
    textLayout,
    audioLayout,
  }

  // Track vertical heights.
  const overlayTrackH = Math.max(ROW_H, overlayLayout.rowCount * (ROW_H + ROW_GAP) - ROW_GAP)
  const textTrackH = Math.max(ROW_H, textLayout.rowCount * (ROW_H + ROW_GAP) - ROW_GAP)
  const capsTrackH = ROW_H
  const audioTrackH = Math.max(ROW_H, audioLayout.rowCount * (ROW_H + ROW_GAP) - ROW_GAP)

  // Observe viewport width/height (with window resize fallback for jsdom tests).
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth > 0 ? el.clientWidth : window.innerWidth
      const h = el.clientHeight > 0 ? el.clientHeight : 240
      if (w > 0) {
        setViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }))
      }
    }
    measure()
    window.addEventListener('resize', measure)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => {
      window.removeEventListener('resize', measure)
      ro?.disconnect()
    }
  }, [])

  // Recompute virtual window when zoom, viewport, or total duration changes.
  const refreshWindow = useCallback((immediate = false) => {
    const scroller = scrollerRef.current
    const sl = scroller ? scroller.scrollLeft : scrollLeftRef.current
    const { viewportW, pxPerMs: z, padLeft: pL, totalMs: tot } = latestRef.current
    const overscan = computeOverscan(viewportW)
    const next = visibleTimeWindow({
      scrollLeft: sl,
      viewportWidth: viewportW,
      pxPerMs: z,
      padLeft: pL,
      totalMs: tot,
      overscanPx: overscan,
    })
    if (immediate) {
      setRenderWindow((cur) =>
        cur.startMs === next.startMs &&
        cur.endMs === next.endMs &&
        cur.startPx === next.startPx &&
        cur.endPx === next.endPx
          ? cur
          : next,
      )
      return
    }
    const cur = renderWindowRef.current
    const visStartPx = sl - pL
    const visEndPx = visStartPx + viewportW
    const margin = Math.max(60, Math.round(overscan * 0.4))
    const needUpdate =
      (cur.startMs > 0 && visStartPx < cur.startPx + margin) ||
      (cur.endMs < tot && visEndPx > cur.endPx - margin)
    if (needUpdate) {
      setRenderWindow((prev) =>
        prev.startMs === next.startMs &&
        prev.endMs === next.endMs &&
        prev.startPx === next.startPx &&
        prev.endPx === next.endPx
          ? prev
          : next,
      )
    }
  }, [])

  useEffect(() => {
    refreshWindow(true)
  }, [viewportSize.w, padLeft, totalMs, refreshWindow])

  // Updates playhead transform, timecode text, and active caption chip directly on DOM refs.
  const syncPlayheadDom = useCallback(
    (rawMs: number) => {
      const { totalMs: tot, pxPerMs: z, padLeft: pL, isPhone: phone, viewportW } = latestRef.current
      const ms = clamp(rawMs, 0, Math.max(0, tot))

      if (timecodeRef.current) {
        const formatted = formatTimecode(ms)
        if (timecodeRef.current.textContent !== formatted) {
          timecodeRef.current.textContent = formatted
        }
      }

      if (rulerRef.current) {
        const rounded = String(Math.round(ms))
        if (rulerRef.current.getAttribute('aria-valuenow') !== rounded) {
          rulerRef.current.setAttribute('aria-valuenow', rounded)
        }
      }

      if (playheadRef.current && !phone) {
        const x = pL + ms * z
        playheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`
      }

      const scroller = scrollerRef.current
      if (scroller) {
        if (phone) {
          if (!userTouchingRef.current) {
            const targetScroll = Math.max(0, ms * z)
            if (Math.abs(scroller.scrollLeft - targetScroll) > 0.5) {
              programmaticScrollRef.current = true
              scroller.scrollLeft = targetScroll
              scrollLeftRef.current = targetScroll
              requestAnimationFrame(() => {
                programmaticScrollRef.current = false
              })
            }
          }
        } else if (clock.playing) {
          const x = pL + ms * z
          const leftBound = scroller.scrollLeft + 16
          const rightBound = scroller.scrollLeft + viewportW - 36
          if (x > rightBound || x < leftBound) {
            programmaticScrollRef.current = true
            const targetScroll = Math.max(0, x - viewportW * 0.25)
            scroller.scrollLeft = targetScroll
            scrollLeftRef.current = targetScroll
            requestAnimationFrame(() => {
              programmaticScrollRef.current = false
            })
            refreshWindow(false)
          }
        }
      }

      // Highlight only the active caption chunk/word physically under the playhead (size stays fixed).
      const activeChunks = latestRef.current.captionData.chunks
      const nextLit = activeChunks.length > 0 ? findSpanUnderPlayhead(activeChunks, ms) : -1
      const prevLit = litChipIndexRef.current
      if (prevLit !== nextLit) {
        if (prevLit >= 0) {
          chipRefs.current.get(prevLit)?.removeAttribute('data-lit')
        }
        if (nextLit >= 0) {
          chipRefs.current.get(nextLit)?.setAttribute('data-lit', 'true')
        }
        litChipIndexRef.current = nextLit
      }
    },
    [clock, refreshWindow],
  )

  // Subscribe to ReelClock without triggering React re-renders per frame.
  useEffect(() => {
    syncPlayheadDom(clock.ms)
    const unsub = clock.subscribe((ms) => {
      if (clock.playing !== isPlayingRef.current) {
        isPlayingRef.current = clock.playing
        thumbCache.setPlaying(clock.playing)
        setIsPlaying(clock.playing)
      }
      if (clock.playing && ms >= latestRef.current.totalMs && latestRef.current.totalMs > 0) {
        clock.pause()
        clock.seek(latestRef.current.totalMs)
        return
      }
      syncPlayheadDom(ms)
    })
    return () => {
      unsub()
    }
  }, [clock, syncPlayheadDom, thumbCache])

  // Clear temporary pinch scale transform and align scrollLeft cleanly after zoom commits.
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (canvas) {
      canvas.style.transform = ''
      canvas.style.transformOrigin = ''
    }
    const scroller = scrollerRef.current
    if (scroller && pendingCommitScrollRef.current !== null) {
      const target = pendingCommitScrollRef.current
      pendingCommitScrollRef.current = null
      programmaticScrollRef.current = true
      scroller.scrollLeft = target
      scrollLeftRef.current = target
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false
      })
    }
    litChipIndexRef.current = -1
    syncPlayheadDom(clock.ms)
  }, [pxPerMs, padLeft, captions, captionData.mode, main, syncPlayheadDom, clock])

  // Reverse shuttle (`J`) helper using rAF while paused, cleanly stopped on K/L/Space/unmount.
  const stopShuttle = useCallback(() => {
    shuttleSpeedRef.current = 0
    if (shuttleRafRef.current) {
      cancelAnimationFrame(shuttleRafRef.current)
      shuttleRafRef.current = 0
    }
  }, [])

  const startReverseShuttle = useCallback(
    (speed: number) => {
      stopShuttle()
      clock.pause()
      shuttleSpeedRef.current = speed
      let last = performance.now()
      const step = (now: number) => {
        if (shuttleSpeedRef.current <= 0) return
        const dt = Math.min(100, Math.max(0, now - last))
        last = now
        const nextMs = Math.max(0, clock.ms - dt * shuttleSpeedRef.current)
        clock.seek(nextMs)
        if (nextMs <= 0) {
          shuttleSpeedRef.current = 0
          shuttleRafRef.current = 0
          return
        }
        shuttleRafRef.current = requestAnimationFrame(step)
      }
      shuttleRafRef.current = requestAnimationFrame(step)
    },
    [clock, stopShuttle],
  )

  useEffect(() => {
    return () => {
      stopShuttle()
      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current)
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current)
      if (pinchRafRef.current) cancelAnimationFrame(pinchRafRef.current)
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current)
      if (wheelSettleTimerRef.current) clearTimeout(wheelSettleTimerRef.current)
    }
  }, [stopShuttle])

  const applyEdit = useCallback(
    (fn: (doc: ReelDoc) => EditResult): EditResult => {
      const res = store.getState().apply(fn)
      if (!res.ok) say(res.reason)
      return res
    },
    [store, say],
  )

  const handleAddText = useCallback(() => {
    let addedId: string | null = null
    const res = applyEdit((d) => {
      const out = addTextAtPlayhead(d, clock.ms)
      addedId = out.addedId
      return out.res
    })
    if (res.ok && addedId) store.getState().select({ kind: 'text', id: addedId })
    setAddOpen(false)
  }, [applyEdit, clock, store])

  const handleAddSticker = useCallback(
    (pick?: { packId: string; asset: PackAsset }) => {
      const entry = pick ?? packStickers[0]
      if (!entry) {
        say('Install a sticker pack in Stickers first.')
        setAddOpen(false)
        return
      }
      let addedId: string | null = null
      const res = applyEdit((d) => {
        const out = addStickerAtPlayhead(
          d,
          { kind: 'pack', ref: `${entry.packId}/${entry.asset.path}` },
          clock.ms,
          entry.asset,
        )
        addedId = out.addedId
        return out.res
      })
      if (res.ok && addedId) store.getState().select({ kind: 'overlay', id: addedId })
      setAddOpen(false)
    },
    [applyEdit, clock, packStickers, say, store],
  )

  const togglePlayback = useCallback(() => {
    if (shuttleSpeedRef.current > 0) {
      stopShuttle()
      return
    }
    if (clock.playing) {
      clock.pause()
    } else {
      clock.rate(1)
      if (clock.ms >= latestRef.current.totalMs && latestRef.current.totalMs > 0) {
        clock.seek(0)
      }
      clock.play()
    }
  }, [clock, stopShuttle])

  const commitZoomState = useCallback((nextZ: number, nextScrollRaw: number | null) => {
    const nextScroll = nextScrollRaw === null ? null : Math.max(0, Math.round(nextScrollRaw))
    const { viewportW, padLeft: pL, totalMs: tot } = latestRef.current
    const scrollForWin = nextScroll ?? scrollLeftRef.current
    const nextWin = visibleTimeWindow({
      scrollLeft: scrollForWin,
      viewportWidth: viewportW,
      pxPerMs: nextZ,
      padLeft: pL,
      totalMs: tot,
      overscanPx: computeOverscan(viewportW),
    })
    pendingCommitScrollRef.current = nextScroll
    setRenderWindow((cur) =>
      cur.startMs === nextWin.startMs &&
      cur.endMs === nextWin.endMs &&
      cur.startPx === nextWin.startPx &&
      cur.endPx === nextWin.endPx
        ? cur
        : nextWin,
    )
    setPxPerMs(nextZ)
  }, [])

  // Immediate React zoom commit (for Fit, +/- buttons, zoom slider, and end of pinch).
  const applyZoom = useCallback(
    (nextZoomRaw: number, clientX?: number) => {
      if (wheelSettleTimerRef.current) {
        clearTimeout(wheelSettleTimerRef.current)
        wheelSettleTimerRef.current = null
      }
      if (pinchRafRef.current) {
        cancelAnimationFrame(pinchRafRef.current)
        pinchRafRef.current = 0
      }
      pinchStateRef.current = null

      const {
        pxPerMs: oldZ,
        minZoom: minZ,
        isPhone: phone,
        padLeft: pL,
        viewportW,
      } = latestRef.current
      const nextZ = clampZoom(nextZoomRaw, minZ, MAX_PX_PER_MS)
      liveZoomRef.current = nextZ
      if (Math.abs(nextZ - oldZ) < 1e-6) {
        if (canvasRef.current) {
          canvasRef.current.style.transform = ''
          canvasRef.current.style.transformOrigin = ''
        }
        return
      }
      const scroller = scrollerRef.current
      let nextScroll: number | null = null
      if (scroller) {
        if (phone) {
          nextScroll = Math.max(0, clock.ms * nextZ)
        } else {
          const rect = scroller.getBoundingClientRect()
          const pointerX =
            clientX !== undefined
              ? clientX - rect.left
              : clamp(pL + clock.ms * oldZ - scroller.scrollLeft, 0, viewportW)
          nextScroll = zoomAroundPoint({
            oldPxPerMs: oldZ,
            newPxPerMs: nextZ,
            pointerX,
            scrollLeft: scroller.scrollLeft,
            padLeft: pL,
          })
        }
      }
      commitZoomState(nextZ, nextScroll)
    },
    [clock, commitZoomState],
  )

  // GPU-composited zero-render zoom preview used during active touch pinch and trackpad wheel zoom.
  const previewZoom = useCallback(
    (nextZoomRaw: number, clientX?: number) => {
      const {
        pxPerMs: z0,
        minZoom: minZ,
        isPhone: phone,
        padLeft: pL,
        viewportW,
      } = latestRef.current
      const scroller = scrollerRef.current
      const canvas = canvasRef.current
      if (!scroller || !canvas) {
        applyZoom(nextZoomRaw, clientX)
        return
      }
      const nextZ = clampZoom(nextZoomRaw, minZ, MAX_PX_PER_MS)
      liveZoomRef.current = nextZ

      if (!pinchStateRef.current) {
        const rect = scroller.getBoundingClientRect()
        const pointerX = phone
          ? viewportW / 2
          : clientX !== undefined
            ? clientX - rect.left
            : clamp(pL + clock.ms * z0 - scroller.scrollLeft, 0, viewportW)
        const anchorMs = phone ? clock.ms : Math.max(0, (scroller.scrollLeft + pointerX - pL) / z0)
        pinchStateRef.current = { baseZ: z0, anchorMs, pointerX }
      }

      const st = pinchStateRef.current
      if (pinchRafRef.current) cancelAnimationFrame(pinchRafRef.current)
      pinchRafRef.current = requestAnimationFrame(() => {
        pinchRafRef.current = 0
        const ratio = liveZoomRef.current / st.baseZ
        const tx = scroller.scrollLeft + st.pointerX - (pL + st.anchorMs * st.baseZ) * ratio
        canvas.style.transformOrigin = '0 0'
        canvas.style.transform = `translate3d(${tx}px, 0, 0) scaleX(${ratio})`
      })
    },
    [applyZoom, clock],
  )

  const commitPinchZoom = useCallback(() => {
    if (wheelSettleTimerRef.current) {
      clearTimeout(wheelSettleTimerRef.current)
      wheelSettleTimerRef.current = null
    }
    if (pinchRafRef.current) {
      cancelAnimationFrame(pinchRafRef.current)
      pinchRafRef.current = 0
    }
    const st = pinchStateRef.current
    pinchStateRef.current = null
    const z1 = clampZoom(liveZoomRef.current, latestRef.current.minZoom, MAX_PX_PER_MS)
    const nextScroll = st
      ? Math.max(0, latestRef.current.padLeft + st.anchorMs * z1 - st.pointerX)
      : null
    if (Math.abs(z1 - latestRef.current.pxPerMs) < 1e-6) {
      if (canvasRef.current) {
        canvasRef.current.style.transform = ''
        canvasRef.current.style.transformOrigin = ''
      }
      pendingCommitScrollRef.current = null
      return
    }
    commitZoomState(z1, nextScroll)
  }, [commitZoomState])

  const handleFit = useCallback(() => {
    if (wheelSettleTimerRef.current) {
      clearTimeout(wheelSettleTimerRef.current)
      wheelSettleTimerRef.current = null
    }
    if (pinchRafRef.current) {
      cancelAnimationFrame(pinchRafRef.current)
      pinchRafRef.current = 0
    }
    pinchStateRef.current = null
    const { totalMs: tot, viewportW, padLeft: pL, padRight: pR, isPhone: phone } = latestRef.current
    const targetZ = fitPxPerMs(tot, viewportW, pL + pR)
    liveZoomRef.current = targetZ
    const nextScroll = phone ? Math.max(0, clock.ms * targetZ) : 0
    commitZoomState(targetZ, nextScroll)
  }, [clock, commitZoomState])

  // Wheel zoom (`Cmd/Ctrl+wheel`) & horizontal wheel/trackpad scroll.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const baseZ = pinchStateRef.current ? liveZoomRef.current : latestRef.current.pxPerMs
        const factor = Math.exp(-e.deltaY * 0.005)
        previewZoom(baseZ * factor, e.clientX)
        if (wheelSettleTimerRef.current) clearTimeout(wheelSettleTimerRef.current)
        wheelSettleTimerRef.current = setTimeout(() => {
          commitPinchZoom()
        }, WHEEL_SETTLE_MS)
        return
      }
      if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault()
        scroller.scrollLeft += e.deltaY
        return
      }
      if (
        Math.abs(e.deltaY) > Math.abs(e.deltaX) &&
        scroller.scrollHeight <= scroller.clientHeight + 1
      ) {
        e.preventDefault()
        scroller.scrollLeft += e.deltaY
      }
    }
    scroller.addEventListener('wheel', onWheel, { passive: false })
    return () => scroller.removeEventListener('wheel', onWheel)
  }, [commitPinchZoom, previewZoom])

  // Two-finger pinch zoom (`touchstart`/`touchmove`) for touchscreens & phone.
  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    let pinchStartDist = 0
    let pinchStartZoom = DEFAULT_PX_PER_MS

    const distOf = (t0: Touch, t1: Touch) =>
      Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1 && latestRef.current.isPhone) {
        userTouchingRef.current = true
        if (clock.playing) clock.pause()
      } else if (e.touches.length === 2) {
        userTouchingRef.current = true
        pinchStartDist = Math.max(10, distOf(e.touches[0]!, e.touches[1]!))
        pinchStartZoom = pinchStateRef.current ? liveZoomRef.current : latestRef.current.pxPerMs
      }
    }
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault()
        const curDist = distOf(e.touches[0]!, e.touches[1]!)
        const midX = (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2
        previewZoom(pinchStartZoom * (curDist / pinchStartDist), midX)
      }
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2 && pinchStartDist > 0) {
        pinchStartDist = 0
        commitPinchZoom()
      }
      if (e.touches.length === 0) userTouchingRef.current = false
    }

    scroller.addEventListener('touchstart', onTouchStart, { passive: true })
    scroller.addEventListener('touchmove', onTouchMove, { passive: false })
    scroller.addEventListener('touchend', onTouchEnd, { passive: true })
    scroller.addEventListener('touchcancel', onTouchEnd, { passive: true })
    return () => {
      scroller.removeEventListener('touchstart', onTouchStart)
      scroller.removeEventListener('touchmove', onTouchMove)
      scroller.removeEventListener('touchend', onTouchEnd)
      scroller.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [clock, commitPinchZoom, previewZoom])

  // Focus inline caption editor when opened.
  useEffect(() => {
    if (editingWordIdx !== null) {
      editInputRef.current?.focus()
      editInputRef.current?.select()
    }
  }, [editingWordIdx])

  const startEditWord = useCallback((index: number) => {
    const w = latestRef.current.captions?.words[index]
    if (!w) return
    editCancelledRef.current = false
    setEditingWordIdx(index)
    setEditingText(w.text)
  }, [])

  const commitEditWord = useCallback(() => {
    if (editingWordIdx === null) return
    if (editCancelledRef.current) {
      editCancelledRef.current = false
      setEditingWordIdx(null)
      return
    }
    const idx = editingWordIdx
    const trimmed = editingText.trim()
    setEditingWordIdx(null)
    if (!trimmed) {
      say('A caption word has no text or no time.')
      return
    }
    const res = store.getState().apply((d) => {
      if (!d.captions?.words[idx]) return { ok: false, reason: "That word isn't in the captions." }
      const next = structuredClone(d)
      next.captions!.words[idx] = { ...next.captions!.words[idx]!, text: trimmed }
      return { ok: true, doc: next }
    })
    if (!res.ok) say(res.reason)
  }, [editingWordIdx, editingText, store, say])

  // Helper to resolve focused SelectionItem if focus sits on a `[data-tl-kind]` button.
  const focusedTimelineItem = (target: EventTarget | null): SelectionItem | null => {
    if (!(target instanceof HTMLElement)) return null
    const btn = target.closest<HTMLElement>('[data-tl-kind]')
    if (!btn) return null
    const kind = btn.dataset.tlKind as SelectionItem['kind'] | undefined
    if (!kind) return null
    if (kind === 'word') {
      const index = Number(btn.dataset.tlIndex)
      return Number.isInteger(index) ? { kind: 'word', index } : null
    }
    if (kind === 'transition') {
      const segmentId = btn.dataset.tlSegId
      return segmentId ? { kind: 'transition', segmentId } : null
    }
    if (kind === 'zoom') {
      const segmentId = btn.dataset.tlSegId
      const index = Number(btn.dataset.tlIndex)
      return segmentId && Number.isInteger(index) ? { kind: 'zoom', segmentId, index } : null
    }
    const id = btn.dataset.tlId
    return id ? { kind, id } : null
  }

  // Global & timeline keyboard handler (ignores input/textarea/select/contenteditable & dialogs).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const {
        cuts: cutList,
        selection: sel,
        ripple: rip,
        fps: curFps,
        totalMs: tot,
      } = latestRef.current

      const targetEl = e.target as HTMLElement | null
      const inRoot = !!rootRef.current && !!targetEl && rootRef.current.contains(targetEl)
      const onToolbarButton = !!targetEl?.closest('.tl-bar, .tl-selbar')
      const focusedItem = inRoot ? focusedTimelineItem(targetEl) : null

      const mod = e.metaKey || e.ctrlKey
      const code = e.code
      const key = e.key

      if (key === 'm' || key === 'M') {
        return
      }

      if (mod && (key === 'z' || key === 'Z')) {
        e.preventDefault()
        if (e.shiftKey) store.getState().redo()
        else store.getState().undo()
        return
      }

      if (mod && (key === 'y' || key === 'Y')) {
        e.preventDefault()
        store.getState().redo()
        return
      }

      if (mod && (key === 'd' || key === 'D')) {
        e.preventDefault()
        const activeSel = sel.length > 0 ? sel : focusedItem ? [focusedItem] : []
        let created: SelectionItem[] = []
        const res = applyEdit((d) => {
          const dup = duplicateSelected(d, activeSel, rip)
          created = dup.created
          return dup.res
        })
        if (res.ok && created.length > 0) store.getState().select(created)
        return
      }

      if (key === 'Escape') {
        if (addOpenRef.current) {
          e.preventDefault()
          setAddOpen(false)
          return
        }
        if (sel.length > 0) {
          e.preventDefault()
          store.getState().clearSelection()
        }
        return
      }

      if (
        code === 'Space' &&
        !onToolbarButton &&
        // Anywhere but on a control that Space presses itself; the page has focus at first.
        (inRoot || !targetEl?.closest?.('button, a, summary, [role=dialog], [tabindex="0"]'))
      ) {
        e.preventDefault()
        togglePlayback()
        return
      }

      if (key === 'k' || key === 'K') {
        e.preventDefault()
        stopShuttle()
        clock.pause()
        clock.rate(1)
        return
      }

      if (key === 'l' || key === 'L') {
        e.preventDefault()
        stopShuttle()
        if (!clock.playing) {
          clock.rate(1)
          if (clock.ms >= tot && tot > 0) clock.seek(0)
          clock.play()
        } else {
          const nextRate = clock.speed < 2 ? 2 : clock.speed < 4 ? 4 : 1
          clock.rate(nextRate)
        }
        return
      }

      if (key === 'j' || key === 'J') {
        e.preventDefault()
        const nextRev =
          shuttleSpeedRef.current === 0
            ? 1
            : shuttleSpeedRef.current < 2
              ? 2
              : shuttleSpeedRef.current < 4
                ? 4
                : 1
        startReverseShuttle(nextRev)
        return
      }

      if ((key === 's' || key === 'S') && !mod) {
        e.preventDefault()
        applyEdit((d) => splitSelectedAtPlayhead(d, sel, clock.ms))
        return
      }

      if (key === 'Delete' || key === 'Backspace') {
        const activeSel = sel.length > 0 ? sel : focusedItem ? [focusedItem] : []
        if (activeSel.length === 0) return
        e.preventDefault()
        applyEdit((d) => deleteSelected(d, activeSel, rip))
        return
      }

      if (key === '[' || key === ']') {
        const item = focusedItem ?? (sel.length === 1 ? sel[0]! : null)
        if (!item) return
        e.preventDefault()
        applyEdit((d) => trimItemToPlayhead(d, item, key === '[' ? 'start' : 'end', clock.ms, rip))
        return
      }

      if (key === 'Home') {
        e.preventDefault()
        stopShuttle()
        clock.seek(0)
        return
      }

      if (key === 'End') {
        e.preventDefault()
        stopShuttle()
        clock.seek(tot)
        return
      }

      if (key === 'ArrowUp' || key === 'ArrowDown') {
        if (
          focusedItem &&
          e.altKey &&
          (focusedItem.kind === 'overlay' ||
            focusedItem.kind === 'text' ||
            focusedItem.kind === 'audio')
        ) {
          e.preventDefault()
          const delta = key === 'ArrowUp' ? -1 : 1
          applyEdit((d) => {
            if (focusedItem.kind === 'overlay') {
              const cur = d.overlays.find((o) => o.id === focusedItem.id)
              return cur
                ? moveOverlay(d, cur.id, { lane: cur.lane + delta })
                : { ok: false, reason: "That overlay isn't in this reel." }
            }
            if (focusedItem.kind === 'text') {
              const cur = d.texts.find((t) => t.id === focusedItem.id)
              return cur
                ? moveText(d, cur.id, { lane: cur.lane + delta })
                : { ok: false, reason: "That text isn't in this reel." }
            }
            const cur = d.audio.find((a) => a.id === focusedItem.id)
            return cur
              ? moveAudio(d, cur.id, { lane: cur.lane + delta })
              : { ok: false, reason: "That sound isn't in this reel." }
          })
          return
        }
        e.preventDefault()
        stopShuttle()
        const targetCut = adjacentCut(
          cutList,
          clock.ms,
          key === 'ArrowUp' ? 'prev' : 'next',
          clock.playing,
        )
        if (targetCut !== null) clock.seek(targetCut)
        return
      }

      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (focusedItem) {
          e.preventDefault()
          const frames = (e.shiftKey ? 10 : 1) * (key === 'ArrowLeft' ? -1 : 1)
          applyEdit((d) => moveItemByFrames(d, focusedItem, frames))
          return
        }
        if (onToolbarButton) return
        e.preventDefault()
        stopShuttle()
        if (e.shiftKey) {
          const next = clamp(clock.ms + (key === 'ArrowLeft' ? -1000 : 1000), 0, tot)
          clock.seek(roundToFrame(next, curFps))
        } else {
          const nextFrame = Math.max(0, frameAt(clock.ms, curFps) + (key === 'ArrowLeft' ? -1 : 1))
          clock.seek(clamp(msAtFrame(nextFrame, curFps), 0, tot))
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [applyEdit, clock, startReverseShuttle, stopShuttle, store, togglePlayback])

  // Track scroller scroll changes and phone scrubbing.
  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    scrollLeftRef.current = scroller.scrollLeft
    if (latestRef.current.isPhone && !programmaticScrollRef.current && !clock.playing) {
      const nextMs = clamp(
        pxToMs(scroller.scrollLeft, latestRef.current.pxPerMs),
        0,
        latestRef.current.totalMs,
      )
      clock.seek(nextMs)
    }
    if (!scrollRafRef.current) {
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = 0
        refreshWindow(false)
      })
    }
  }, [clock, refreshWindow])

  // Helper to get coordinates inside `.tl-canvas`.
  const canvasCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return { x: clientX - rect.left, y: clientY - rect.top }
  }

  // Ruler scrubbing (cached canvas rect left + single rAF update per frame).
  const handleRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || latestRef.current.isPhone) return
    e.preventDefault()
    e.stopPropagation()
    stopShuttle()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const snapTargets = collectSnapTargets(latestRef.current.doc, {})
    const canvasLeft = canvasRef.current?.getBoundingClientRect().left ?? 0
    let pendingMs: number | null = null
    let pendingSnap: Ms | null = null

    const computeScrub = (clientX: number, altKey: boolean) => {
      const x = clientX - canvasLeft
      const rawMs = clamp(
        pxToMs(x - latestRef.current.padLeft, latestRef.current.pxPerMs),
        0,
        latestRef.current.totalMs,
      )
      if (altKey) {
        pendingSnap = null
        pendingMs = roundToFrame(rawMs, latestRef.current.fps)
      } else {
        const res = snapTime(rawMs, snapTargets, {
          pxPerMs: latestRef.current.pxPerMs,
          fps: latestRef.current.fps,
          minMs: 0,
          maxMs: latestRef.current.totalMs,
        })
        pendingSnap = res.snapped ? res.time : null
        pendingMs = res.time
      }
    }

    const paintScrub = () => {
      if (pendingMs === null) return
      if (snapGuideRef.current) {
        if (pendingSnap !== null) {
          snapGuideRef.current.style.transform = `translateX(${latestRef.current.padLeft + pendingSnap * latestRef.current.pxPerMs}px)`
          snapGuideRef.current.style.opacity = '1'
        } else {
          snapGuideRef.current.style.opacity = '0'
        }
      }
      clock.seek(pendingMs)
    }

    computeScrub(e.clientX, e.altKey)
    paintScrub()

    const onMove = (ev: PointerEvent) => {
      computeScrub(ev.clientX, ev.altKey)
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current)
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = 0
        paintScrub()
      })
    }
    const onUp = (ev: PointerEvent) => {
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = 0
      }
      computeScrub(ev.clientX, ev.altKey)
      if (pendingMs !== null) clock.seek(pendingMs)
      if (snapGuideRef.current) snapGuideRef.current.style.opacity = '0'
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Compute all item boxes for marquee hit-testing matching collapsed track heights.
  const computeAllItemBoxes = (): MarqueeBox[] => {
    const {
      doc,
      mainLayout: ml,
      pxPerMs: z,
      padLeft: pL,
      hasOverlays: showOv,
      hasTexts: showTx,
      overlayLayout: ovL,
      textLayout: txL,
      audioLayout: auL,
      captionData: capsData,
    } = latestRef.current
    const boxes: MarqueeBox[] = []
    let yCursor = 4 + RULER_H
    const oY0 = yCursor
    if (showOv) {
      const oH = Math.max(ROW_H, ovL.rowCount * (ROW_H + ROW_GAP) - ROW_GAP)
      yCursor += oH + TRACK_GAP
    }
    const tY0 = yCursor
    if (showTx) {
      const tH = Math.max(ROW_H, txL.rowCount * (ROW_H + ROW_GAP) - ROW_GAP)
      yCursor += tH + TRACK_GAP
    }
    const cY0 = yCursor
    yCursor += ROW_H + TRACK_GAP
    const mY0 = yCursor
    const aY0 = mY0 + MAIN_H + TRACK_GAP

    for (const lo of ovL.items) {
      const top = oY0 + lo.row * (ROW_H + ROW_GAP)
      boxes.push({
        items: [{ kind: 'overlay', id: lo.item.id }],
        leftPx: pL + lo.startMs * z,
        rightPx: pL + lo.endMs * z,
        topY: top,
        bottomY: top + ROW_H,
      })
    }
    for (const lt of txL.items) {
      const top = tY0 + lt.row * (ROW_H + ROW_GAP)
      boxes.push({
        items: [{ kind: 'text', id: lt.item.id }],
        leftPx: pL + lt.startMs * z,
        rightPx: pL + lt.endMs * z,
        topY: top,
        bottomY: top + ROW_H,
      })
    }
    if (doc.captions) {
      for (let ci = 0; ci < capsData.chunks.length; ci++) {
        const ch = capsData.chunks[ci]!
        const bx = capsData.boxes[ci]!
        const wordItems: SelectionItem[] = []
        for (let wi = ch.startWord; wi <= ch.endWord; wi++) {
          wordItems.push({ kind: 'word', index: wi })
        }
        boxes.push({
          items: wordItems,
          leftPx: pL + bx.leftPx,
          rightPx: pL + bx.leftPx + bx.widthPx,
          topY: cY0,
          bottomY: cY0 + ROW_H,
        })
      }
    }
    doc.main.forEach((seg, i) => {
      const start = ml.starts[i]!
      const end = start + segmentLen(seg)
      boxes.push({
        items: [{ kind: 'segment', id: seg.id }],
        leftPx: pL + start * z,
        rightPx: pL + end * z,
        topY: mY0,
        bottomY: mY0 + MAIN_H,
      })
    })
    for (const la of auL.items) {
      const top = aY0 + la.row * (ROW_H + ROW_GAP)
      boxes.push({
        items: [{ kind: 'audio', id: la.item.id }],
        leftPx: pL + la.startMs * z,
        rightPx: pL + la.endMs * z,
        topY: top,
        bottomY: top + ROW_H,
      })
    }
    return boxes
  }

  // Empty canvas click (seek + clear) or marquee box selection.
  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('[data-tl-kind], [data-trim], .tl-ruler, .tl-selbar, .tl-chip-input')) return
    if (e.pointerType === 'touch' || latestRef.current.isPhone) {
      return
    }
    e.preventDefault()
    const start = canvasCoords(e.clientX, e.clientY)
    let moved = false
    let box = { x: start.x, y: start.y, w: 0, h: 0 }

    const onMove = (ev: PointerEvent) => {
      const cur = canvasCoords(ev.clientX, ev.clientY)
      const dx = cur.x - start.x
      const dy = cur.y - start.y
      if (!moved && Math.hypot(dx, dy) >= 5) moved = true
      if (!moved) return
      box = {
        x: Math.min(start.x, cur.x),
        y: Math.min(start.y, cur.y),
        w: Math.abs(dx),
        h: Math.abs(dy),
      }
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current)
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = 0
        const m = marqueeRef.current
        if (!m) return
        m.style.transform = `translate3d(${box.x}px, ${box.y}px, 0)`
        m.style.width = `${box.w}px`
        m.style.height = `${box.h}px`
        m.style.opacity = '1'
      })
    }

    const onUp = (ev: PointerEvent) => {
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = 0
      }
      if (marqueeRef.current) marqueeRef.current.style.opacity = '0'
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)

      if (!moved) {
        store.getState().clearSelection()
        const seekMs = clamp(
          pxToMs(start.x - latestRef.current.padLeft, latestRef.current.pxPerMs),
          0,
          latestRef.current.totalMs,
        )
        clock.seek(seekMs)
        return
      }

      const x0 = box.x
      const x1 = box.x + box.w
      const y0 = box.y
      const y1 = box.y + box.h
      const hits = computeAllItemBoxes()
        .filter((b) => b.rightPx >= x0 && b.leftPx <= x1 && b.bottomY >= y0 && b.topY <= y1)
        .flatMap((b) => b.items)

      if (ev.shiftKey) {
        store.getState().select([...latestRef.current.selection, ...hits])
      } else {
        store.getState().select(hits)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Click selection helper (including Shift range selection for caption words).
  const selectWithShift = (item: SelectionItem, shiftKey: boolean) => {
    if (!shiftKey) {
      store.getState().select(item)
      return
    }
    const cur = latestRef.current.selection
    if (item.kind === 'word') {
      const wordSels = cur.filter(
        (s): s is Extract<SelectionItem, { kind: 'word' }> => s.kind === 'word',
      )
      if (wordSels.length > 0 && cur.length === wordSels.length) {
        const anchor = wordSels[0]!.index
        if (anchor !== item.index) {
          const lo = Math.min(anchor, item.index)
          const hi = Math.max(anchor, item.index)
          const range: SelectionItem[] = []
          for (let i = lo; i <= hi; i++) range.push({ kind: 'word', index: i })
          store.getState().select(range)
          return
        }
      }
    }
    store.getState().toggleSelection(item)
  }

  // Drag overlay / text / audio item in time and between lanes (zero React re-renders during drag).
  const startLaneItemDrag = (
    e: ReactPointerEvent<HTMLButtonElement>,
    kind: 'overlay' | 'text' | 'audio',
    id: string,
    origAt: Ms,
    origDur: Ms,
    origLane: number,
    origRow: number,
    laneBands: readonly LaneBand[],
    rowCount: number,
  ) => {
    if (e.button !== 0) return
    const wrap = e.currentTarget.closest<HTMLElement>('.tl-item-wrap')
    if (!wrap) return
    const isTouch = e.pointerType === 'touch' || latestRef.current.isPhone
    const startClientX = e.clientX
    const startClientY = e.clientY

    let picked = !isTouch
    let dragged = false
    let curAt = origAt
    let curLane = origLane
    let snapTargetTime: Ms | null = null

    const dropEl =
      kind === 'overlay'
        ? overlayDropRef.current
        : kind === 'text'
          ? textDropRef.current
          : audioDropRef.current

    const targets = collectSnapTargets(latestRef.current.doc, {
      playheadMs: clock.ms,
      excludeIds: new Set([id]),
    })

    const computeState = (dx: number, dy: number, altKey: boolean) => {
      const { pxPerMs: z, fps: curFps, totalMs: tot } = latestRef.current
      const rawAt = Math.max(0, origAt + dx / z)
      if (altKey) {
        curAt = clamp(roundToFrame(rawAt, curFps), 0, Math.max(0, tot - 1))
        snapTargetTime = null
      } else {
        const snap = snapSpan(rawAt, origDur, targets, {
          pxPerMs: z,
          fps: curFps,
          minMs: 0,
          maxMs: Math.max(tot, origDur),
        })
        curAt = clamp(snap.at, 0, Math.max(0, tot - 1))
        snapTargetTime = snap.snapped && snap.target ? snap.target.time : null
      }

      const localY = origRow * (ROW_H + ROW_GAP) + ROW_H / 2 + dy
      curLane = laneAtOffsetY(laneBands, localY, ROW_H, ROW_GAP)
    }

    const paintDrag = (dy: number) => {
      const { pxPerMs: z, padLeft: pL } = latestRef.current
      const visualDx = (curAt - origAt) * z
      wrap.setAttribute('data-dragging', 'true')
      wrap.style.transform = `translate3d(${visualDx}px, ${dy}px, 0)`

      if (snapGuideRef.current) {
        if (snapTargetTime !== null) {
          snapGuideRef.current.style.transform = `translateX(${pL + snapTargetTime * z}px)`
          snapGuideRef.current.style.opacity = '1'
        } else {
          snapGuideRef.current.style.opacity = '0'
        }
      }

      if (dropEl) {
        const bandRow = laneBands.find((b) => b.lane === curLane)?.startRow ?? rowCount
        dropEl.style.transform = `translateY(${bandRow * (ROW_H + ROW_GAP)}px)`
        dropEl.setAttribute('data-active', 'true')
      }
    }

    const cleanup = () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current)
        longPressTimerRef.current = null
      }
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = 0
      }
      wrap.removeAttribute('data-dragging')
      wrap.removeAttribute('data-picked')
      scrollerRef.current?.removeAttribute('data-drag-picked')
      wrap.style.transform = ''
      if (snapGuideRef.current) snapGuideRef.current.style.opacity = '0'
      if (dropEl) dropEl.removeAttribute('data-active')
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }

    const onTouchMove = (ev: TouchEvent) => {
      if (picked && ev.cancelable) ev.preventDefault()
    }

    if (isTouch) {
      window.addEventListener('touchmove', onTouchMove, { passive: false })
      longPressTimerRef.current = setTimeout(() => {
        picked = true
        suppressClickRef.current = true
        wrap.setAttribute('data-picked', 'true')
        scrollerRef.current?.setAttribute('data-drag-picked', 'true')
        wrap.style.transform = 'scale(1.03)'
        store.getState().select({ kind, id })
      }, LONG_PRESS_MS)
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startClientX
      const dy = ev.clientY - startClientY
      if (!picked) {
        if (Math.hypot(dx, dy) >= 8 && longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current)
          longPressTimerRef.current = null
        }
        return
      }
      if (!dragged && Math.hypot(dx, dy) >= 4) {
        dragged = true
        suppressClickRef.current = true
      }
      if (!dragged) return
      ev.preventDefault()
      computeState(dx, dy, ev.altKey)
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current)
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = 0
        paintDrag(dy)
      })
    }

    const onUp = (ev: PointerEvent) => {
      const wasDragged = dragged
      if (wasDragged) {
        computeState(ev.clientX - startClientX, ev.clientY - startClientY, ev.altKey)
      }
      cleanup()
      if (wasDragged) {
        requestAnimationFrame(() => {
          suppressClickRef.current = false
        })
        if (!latestRef.current.selection.some((s) => isSameSelectionItem(s, { kind, id }))) {
          store.getState().select({ kind, id })
        }
        if (curAt !== origAt || curLane !== origLane) {
          applyEdit((d) => {
            if (kind === 'overlay') return moveOverlay(d, id, { at: curAt, lane: curLane })
            if (kind === 'text') return moveText(d, id, { at: curAt, lane: curLane })
            return moveAudio(d, id, { at: curAt, lane: curLane })
          })
        }
      }
    }

    const onCancel = () => {
      suppressClickRef.current = false
      cleanup()
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  // Drag main segment horizontally to reorder on the magnetic main track.
  const startSegmentDrag = (
    e: ReactPointerEvent<HTMLButtonElement>,
    segId: string,
    fromIndex: number,
  ) => {
    if (e.button !== 0) return
    const wrap = e.currentTarget.closest<HTMLElement>('.tl-seg-wrap')
    if (!wrap) return
    const isTouch = e.pointerType === 'touch' || latestRef.current.isPhone
    const startClientX = e.clientX
    const startClientY = e.clientY

    let picked = !isTouch
    let dragged = false
    let toIndex = fromIndex
    let guideMs = latestRef.current.mainLayout.starts[fromIndex] ?? 0

    const computeDropTarget = (dx: number) => {
      const { main: m, mainLayout: ml, pxPerMs: z } = latestRef.current
      const segStart = ml.starts[fromIndex]!
      const segWidthMs = segmentLen(m[fromIndex]!)
      const centerMs = segStart + segWidthMs / 2 + dx / z

      let targetIdx = fromIndex
      for (let i = 0; i < m.length; i++) {
        const s0 = ml.starts[i]!
        const sMid = s0 + segmentLen(m[i]!) / 2
        if (i < fromIndex && centerMs < sMid) {
          targetIdx = i
          break
        }
        if (i > fromIndex && centerMs > sMid) {
          targetIdx = i
        }
      }
      toIndex = targetIdx

      guideMs = segStart
      if (toIndex < fromIndex) {
        guideMs = ml.starts[toIndex]!
      } else if (toIndex > fromIndex) {
        guideMs = ml.starts[toIndex]! + segmentLen(m[toIndex]!)
      }
    }

    const paintDrop = (dx: number) => {
      const { pxPerMs: z, padLeft: pL } = latestRef.current
      wrap.setAttribute('data-dragging', 'true')
      wrap.style.transform = `translate3d(${dx}px, -4px, 0)`
      if (dropGuideRef.current) {
        if (toIndex !== fromIndex) {
          dropGuideRef.current.style.transform = `translateX(${pL + guideMs * z}px)`
          dropGuideRef.current.style.opacity = '1'
        } else {
          dropGuideRef.current.style.opacity = '0'
        }
      }
    }

    const cleanup = () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current)
        longPressTimerRef.current = null
      }
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = 0
      }
      wrap.removeAttribute('data-dragging')
      wrap.removeAttribute('data-picked')
      scrollerRef.current?.removeAttribute('data-drag-picked')
      wrap.style.transform = ''
      if (dropGuideRef.current) dropGuideRef.current.style.opacity = '0'
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }

    const onTouchMove = (ev: TouchEvent) => {
      if (picked && ev.cancelable) ev.preventDefault()
    }

    if (isTouch) {
      window.addEventListener('touchmove', onTouchMove, { passive: false })
      longPressTimerRef.current = setTimeout(() => {
        picked = true
        suppressClickRef.current = true
        wrap.setAttribute('data-picked', 'true')
        scrollerRef.current?.setAttribute('data-drag-picked', 'true')
        wrap.style.transform = 'scale(1.03)'
        store.getState().select({ kind: 'segment', id: segId })
      }, LONG_PRESS_MS)
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startClientX
      const dy = ev.clientY - startClientY
      if (!picked) {
        if (Math.hypot(dx, dy) >= 8 && longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current)
          longPressTimerRef.current = null
        }
        return
      }
      if (!dragged && Math.abs(dx) >= 6) {
        dragged = true
        suppressClickRef.current = true
      }
      if (!dragged) return
      ev.preventDefault()
      computeDropTarget(dx)
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current)
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = 0
        paintDrop(dx)
      })
    }

    const onUp = (ev: PointerEvent) => {
      const wasDragged = dragged
      if (wasDragged) {
        computeDropTarget(ev.clientX - startClientX)
      }
      cleanup()
      if (wasDragged) {
        requestAnimationFrame(() => {
          suppressClickRef.current = false
        })
        if (
          !latestRef.current.selection.some((s) =>
            isSameSelectionItem(s, { kind: 'segment', id: segId }),
          )
        ) {
          store.getState().select({ kind: 'segment', id: segId })
        }
        if (toIndex !== fromIndex) {
          applyEdit((d) => moveSegment(d, segId, toIndex))
        }
      }
    }

    const onCancel = () => {
      suppressClickRef.current = false
      cleanup()
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  // Trim left/right edge for segments, overlays, texts, audio, and caption words.
  const startEdgeTrim = (
    e: ReactPointerEvent<HTMLDivElement>,
    spec:
      | { kind: 'segment'; id: string; origIn: Ms; origOut: Ms; speed: number; startMs: Ms }
      | { kind: 'overlay' | 'text' | 'audio'; id: string; origAt: Ms; origDur: Ms }
      | { kind: 'word'; index: number; origAt: Ms; origEnd: Ms; minAt: Ms; maxEnd: Ms },
    edge: 'start' | 'end',
  ) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()

    const wrap = e.currentTarget.parentElement as HTMLElement | null
    if (!wrap) return
    e.currentTarget.setPointerCapture?.(e.pointerId)

    const startClientX = e.clientX
    const excludeId = spec.kind === 'word' ? undefined : spec.id
    const targets = collectSnapTargets(latestRef.current.doc, {
      playheadMs: clock.ms,
      ...(excludeId ? { excludeIds: new Set([excludeId]) } : {}),
    })

    const origStartMs = spec.kind === 'segment' ? spec.startMs : spec.origAt
    const origEndMs =
      spec.kind === 'segment'
        ? spec.startMs + segmentLen({ in: spec.origIn, out: spec.origOut, speed: spec.speed })
        : spec.kind === 'word'
          ? spec.origEnd
          : spec.origAt + spec.origDur
    const origWidthPx = Math.max(2, (origEndMs - origStartMs) * latestRef.current.pxPerMs)
    let finalBoundaryMs = edge === 'start' ? origStartMs : origEndMs
    let snapTargetTime: Ms | null = null

    const computeTrim = (dx: number, altKey: boolean) => {
      const { pxPerMs: z, fps: curFps, totalMs: tot } = latestRef.current
      const rawBoundary = (edge === 'start' ? origStartMs : origEndMs) + dx / z

      let minB: number
      let maxB: number
      if (spec.kind === 'segment') {
        const minLen = 100
        if (edge === 'start') {
          minB = Math.max(0, origStartMs - spec.origIn / spec.speed)
          maxB = origEndMs - minLen
        } else {
          minB = origStartMs + minLen
          maxB = Math.max(minB, tot + 60_000)
        }
      } else if (spec.kind === 'word') {
        if (edge === 'start') {
          minB = spec.minAt
          maxB = origEndMs - 20
        } else {
          minB = origStartMs + 20
          maxB = spec.maxEnd
        }
      } else {
        if (edge === 'start') {
          minB = 0
          maxB = origEndMs - 50
        } else {
          minB = origStartMs + 50
          maxB = Math.max(tot, origEndMs + 10_000)
        }
      }

      if (altKey) {
        finalBoundaryMs = clamp(roundToFrame(rawBoundary, curFps), minB, maxB)
        snapTargetTime = null
      } else {
        const snap = snapTime(rawBoundary, targets, {
          pxPerMs: z,
          fps: curFps,
          minMs: minB,
          maxMs: maxB,
        })
        finalBoundaryMs = snap.time
        snapTargetTime = snap.snapped ? snap.time : null
      }
    }

    const paintTrim = () => {
      const { pxPerMs: z, padLeft: pL } = latestRef.current
      if (snapGuideRef.current) {
        if (snapTargetTime !== null) {
          snapGuideRef.current.style.transform = `translateX(${pL + snapTargetTime * z}px)`
          snapGuideRef.current.style.opacity = '1'
        } else {
          snapGuideRef.current.style.opacity = '0'
        }
      }

      if (edge === 'start') {
        const shiftPx = (finalBoundaryMs - origStartMs) * z
        const nextW = Math.max(4, origWidthPx - shiftPx)
        wrap.style.transform = `translateX(${shiftPx}px)`
        wrap.style.width = `${nextW}px`
      } else {
        const nextW = Math.max(4, (finalBoundaryMs - origStartMs) * z)
        wrap.style.width = `${nextW}px`
      }
    }

    const cleanup = () => {
      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = 0
      }
      wrap.style.transform = ''
      wrap.style.width = `${origWidthPx}px`
      if (snapGuideRef.current) snapGuideRef.current.style.opacity = '0'
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
    }

    const onMove = (ev: PointerEvent) => {
      computeTrim(ev.clientX - startClientX, ev.altKey)
      if (dragRafRef.current) cancelAnimationFrame(dragRafRef.current)
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = 0
        paintTrim()
      })
    }

    const onUp = (ev: PointerEvent) => {
      computeTrim(ev.clientX - startClientX, ev.altKey)
      cleanup()
      const origB = edge === 'start' ? origStartMs : origEndMs
      if (Math.round(finalBoundaryMs) === Math.round(origB)) return
      const rip = latestRef.current.ripple

      if (spec.kind === 'segment') {
        const sourceMs = Math.round(spec.origIn + (finalBoundaryMs - spec.startMs) * spec.speed)
        applyEdit((d) =>
          trimSegment(d, spec.id, edge === 'start' ? 'in' : 'out', sourceMs, { ripple: rip }),
        )
      } else if (spec.kind === 'overlay') {
        applyEdit((d) => trimOverlay(d, spec.id, edge, finalBoundaryMs))
      } else if (spec.kind === 'text') {
        applyEdit((d) => trimText(d, spec.id, edge, finalBoundaryMs))
      } else if (spec.kind === 'audio') {
        applyEdit((d) => trimAudio(d, spec.id, edge, finalBoundaryMs))
      } else if (spec.kind === 'word') {
        const wSpec = spec
        applyEdit((d) =>
          setCaptionWordTime(
            d,
            wSpec.index,
            edge === 'start' ? finalBoundaryMs : wSpec.origAt,
            edge === 'end' ? finalBoundaryMs : wSpec.origEnd,
          ),
        )
      }
    }

    const onCancel = () => cleanup()

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
  }

  // Selection lookups & virtual slicing.
  const selectedKeys = useMemo(() => new Set(selection.map(selectionKey)), [selection])
  const selectedWordSet = useMemo(() => {
    const s = new Set<number>()
    for (const item of selection) if (item.kind === 'word') s.add(item.index)
    if (editingWordIdx !== null) s.add(editingWordIdx)
    return s
  }, [selection, editingWordIdx])

  const {
    startMs: winStartMs,
    endMs: winEndMs,
    startPx: winStartPx,
    endPx: winEndPx,
  } = renderWindow
  const ticks = useMemo(
    () => computeRulerTicks(winStartMs, Math.max(winEndMs, Math.min(totalMs, winEndMs)), pxPerMs),
    [winStartMs, winEndMs, totalMs, pxPerMs],
  )

  const visibleOverlays = useMemo(
    () =>
      overlayLayout.items.filter(
        (it) =>
          selectedKeys.has(`overlay:${it.item.id}`) ||
          (it.endMs >= winStartMs && it.startMs <= winEndMs),
      ),
    [overlayLayout.items, winStartMs, winEndMs, selectedKeys],
  )

  const visibleTexts = useMemo(
    () =>
      textLayout.items.filter(
        (it) =>
          selectedKeys.has(`text:${it.item.id}`) ||
          (it.endMs >= winStartMs && it.startMs <= winEndMs),
      ),
    [textLayout.items, winStartMs, winEndMs, selectedKeys],
  )

  const visibleAudio = useMemo(
    () =>
      audioLayout.items.filter(
        (it) =>
          selectedKeys.has(`audio:${it.item.id}`) ||
          (it.endMs >= winStartMs && it.startMs <= winEndMs),
      ),
    [audioLayout.items, winStartMs, winEndMs, selectedKeys],
  )

  const visibleChunkIdxs = useMemo(
    () => visibleSpanIndices(captionData.chunks, winStartMs, winEndMs),
    [captionData.chunks, winStartMs, winEndMs],
  )

  const selectCaptionChunk = (ch: CaptionChunk, shiftKey: boolean) => {
    if (ch.startWord === ch.endWord) {
      selectWithShift({ kind: 'word', index: ch.startWord }, shiftKey)
      return
    }
    const cur = latestRef.current.selection
    if (shiftKey) {
      const wordSels = cur.filter(
        (s): s is Extract<SelectionItem, { kind: 'word' }> => s.kind === 'word',
      )
      if (wordSels.length > 0 && cur.length === wordSels.length) {
        const anchor = wordSels[0]!.index
        const lo = Math.min(anchor, ch.startWord)
        const hi = Math.max(anchor, ch.endWord)
        const range: SelectionItem[] = []
        for (let i = lo; i <= hi; i++) range.push({ kind: 'word', index: i })
        store.getState().select(range)
        return
      }
    }
    const chunkItems: SelectionItem[] = []
    for (let i = ch.startWord; i <= ch.endWord; i++) chunkItems.push({ kind: 'word', index: i })
    store.getState().select(chunkItems)
  }

  const zoomToChunkWords = (ch: CaptionChunk, clientX?: number) => {
    const words = latestRef.current.captions?.words
    if (!words || words.length === 0) return
    const med = Math.max(80, medianWordDurationMs(words))
    const target = Math.max(pxPerMs * 1.6, (CAPTION_WORD_MIN_PX + 8) / med)
    applyZoom(target, clientX)
  }

  const trackWidthPx = Math.max(120, Math.ceil(totalMs * pxPerMs))
  const canvasWidthPx = isPhone
    ? trackWidthPx + padLeft + padRight
    : Math.max(viewportSize.w, trackWidthPx + padLeft + padRight)

  const renderInvalidState =
    main.length === 0 ? (
      <div className="tl-state" role="status">
        No parts in this reel
      </div>
    ) : totalMs <= 0 ? (
      <div className="tl-state" role="alert" data-tone="error">
        Timeline duration is invalid
      </div>
    ) : null

  return (
    <section
      ref={rootRef}
      className={cx('tl-root', className)}
      aria-label="Reel timeline"
      data-phone={isPhone ? 'true' : undefined}
    >
      {/* Top transport, add menu, selection bar, and zoom control */}
      <div className="tl-bar">
        <div ref={addWrapRef} className="tl-add-wrap">
          <button
            type="button"
            className="tl-add-btn"
            aria-label="Add text or sticker"
            title="Add text or sticker"
            aria-haspopup="menu"
            aria-expanded={addOpen}
            disabled={main.length === 0}
            onClick={() => setAddOpen((o) => !o)}
          >
            <Plus size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="tl-play"
          aria-label={isPlaying ? 'Pause' : 'Play'}
          title={isPlaying ? 'Pause' : 'Play'}
          disabled={main.length === 0}
          onClick={togglePlayback}
        >
          {isPlaying ? (
            <Pause size={18} weight="fill" aria-hidden="true" />
          ) : (
            <Play size={18} weight="fill" aria-hidden="true" />
          )}
        </button>

        <div className="tl-tc-group">
          <time ref={timecodeRef} className="tl-tc">
            {formatTimecode(clock.ms)}
          </time>
          <span className="tl-dur">{formatDuration(totalMs)}</span>
        </div>

        <div className="tl-bar-mid">
          {selection.length === 0 ? (
            <button
              type="button"
              className="tl-bar-btn"
              aria-label="Split"
              title="Split"
              disabled={main.length === 0}
              onClick={() => applyEdit((d) => splitSelectedAtPlayhead(d, [], clock.ms))}
            >
              <SplitHorizontal size={17} aria-hidden="true" />
              <span className="tl-bar-label">Split</span>
            </button>
          ) : (
            editingWordIdx === null && (
              <SelectionBar
                key={selection.map(selectionKey).join(',')}
                doc={docSnapshot}
                selection={selection}
                ripple={ripple}
                store={store}
                getPlayheadMs={() => clock.ms}
                say={say}
                onEditWord={startEditWord}
              />
            )
          )}
        </div>

        <button
          type="button"
          className="tl-bar-btn"
          aria-label="Fit timeline"
          title="Fit timeline"
          disabled={totalMs <= 0}
          onClick={handleFit}
        >
          <ArrowsOutLineHorizontal size={17} aria-hidden="true" />
          <span className="tl-bar-label">Fit</span>
        </button>

        <div className="tl-zoom-wrap">
          <button
            type="button"
            className="tl-bar-ib"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => applyZoom(pxPerMs / 1.35)}
          >
            <MagnifyingGlassMinus size={17} aria-hidden="true" />
          </button>
          <input
            type="range"
            className="tl-zoom-slider"
            aria-label="Timeline zoom"
            min={0}
            max={100}
            step={1}
            value={sliderVal}
            style={{ '--fill': `${sliderVal}%` } as CSSProperties}
            onChange={(e) =>
              applyZoom(zoomFromSlider(Number(e.target.value), minZoom, MAX_PX_PER_MS))
            }
          />
          <button
            type="button"
            className="tl-bar-ib"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => applyZoom(pxPerMs * 1.35)}
          >
            <MagnifyingGlassPlus size={17} aria-hidden="true" />
          </button>
        </div>
      </div>

      {addOpen && (
        <div ref={addMenuRef} className="tl-add-menu" role="menu" aria-label="Add to timeline">
          <button type="button" role="menuitem" className="tl-add-item" onClick={handleAddText}>
            <TextT size={16} aria-hidden="true" />
            <span>Add text</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="tl-add-item"
            onClick={() => handleAddSticker()}
          >
            <StickerIcon size={16} aria-hidden="true" />
            <span>Add sticker</span>
          </button>
          {packStickers.length > 0 && (
            <div className="tl-add-stickers" role="group" aria-label="Stickers">
              {packStickers.slice(0, 8).map((entry) => {
                const url = api.packUrl(entry.packId, entry.asset.path)
                return (
                  <button
                    key={`${entry.packId}/${entry.asset.path}`}
                    type="button"
                    className="tl-add-sticker"
                    aria-label={`Add ${entry.asset.title}`}
                    title={entry.asset.title}
                    onClick={() => handleAddSticker(entry)}
                  >
                    {entry.asset.sprite ? (
                      <span
                        className="tl-add-sprite"
                        aria-hidden="true"
                        style={{
                          backgroundImage: `url(${url})`,
                          backgroundSize: `${entry.asset.sprite.cols * 100}% auto`,
                        }}
                      />
                    ) : (
                      <img src={url} alt="" loading="lazy" />
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Main scrollable timeline viewport */}
      <div ref={viewportRef} className="tl-viewport">
        {renderInvalidState ?? (
          <>
            <div
              ref={scrollerRef}
              className="tl-scroller"
              tabIndex={0}
              aria-label="Timeline tracks"
              onScroll={handleScroll}
            >
              <div
                ref={canvasRef}
                className="tl-canvas"
                style={{
                  width: `${canvasWidthPx}px`,
                  paddingLeft: `${padLeft}px`,
                  paddingRight: `${padRight}px`,
                }}
                onPointerDown={handleCanvasPointerDown}
              >
                {/* 1. Time ruler */}
                <div
                  ref={rulerRef}
                  className="tl-ruler"
                  role="slider"
                  tabIndex={-1}
                  aria-label="Time ruler"
                  aria-valuemin={0}
                  aria-valuemax={totalMs}
                  aria-valuenow={Math.round(clock.ms)}
                  style={{ width: `${trackWidthPx}px` }}
                  onPointerDown={handleRulerPointerDown}
                >
                  {ticks.map((t) => (
                    <div
                      key={t.ms}
                      className="tl-tick"
                      data-major={t.major ? 'true' : undefined}
                      style={{ transform: `translateX(${t.x}px)` }}
                    >
                      <span className="tl-tick-line" />
                      {t.label && <span className="tl-tick-label">{t.label}</span>}
                    </div>
                  ))}
                </div>

                {/* 2. Overlays track (collapsed to nothing when empty) */}
                {hasOverlays && (
                  <div
                    className="tl-track"
                    role="region"
                    aria-label="Overlays"
                    style={{ width: `${trackWidthPx}px`, height: `${overlayTrackH}px` }}
                  >
                    <div
                      ref={overlayDropRef}
                      className="tl-lane-drop"
                      style={{ height: `${ROW_H}px` }}
                      aria-hidden="true"
                    />
                    {visibleOverlays.map((lo) => {
                      const o = lo.item
                      const leftPx = lo.startMs * pxPerMs
                      const widthPx = Math.max(6, (lo.endMs - lo.startMs) * pxPerMs)
                      const topPx = lo.row * (ROW_H + ROW_GAP)
                      const selected = selectedKeys.has(`overlay:${o.id}`)
                      return (
                        <div
                          key={o.id}
                          className="tl-item-wrap"
                          data-selected={selected ? 'true' : undefined}
                          style={{ left: `${leftPx}px`, top: `${topPx}px`, width: `${widthPx}px` }}
                        >
                          <button
                            type="button"
                            className="tl-item-btn"
                            data-kind="overlay"
                            data-tl-kind="overlay"
                            data-tl-id={o.id}
                            aria-label={overlayAriaLabel(docSnapshot, o, names)}
                            aria-pressed={selected}
                            onClick={(e) => {
                              if (suppressClickRef.current) {
                                suppressClickRef.current = false
                                return
                              }
                              selectWithShift({ kind: 'overlay', id: o.id }, e.shiftKey)
                            }}
                            onPointerDown={(e) =>
                              startLaneItemDrag(
                                e,
                                'overlay',
                                o.id,
                                o.at,
                                o.dur,
                                o.lane,
                                lo.row,
                                overlayLayout.laneBands,
                                overlayLayout.rowCount,
                              )
                            }
                          >
                            <ImageIcon size={14} aria-hidden="true" />
                            <span className="tl-item-text">
                              {mediaShortName(docSnapshot, o.media, names)}
                            </span>
                          </button>
                          <div
                            className="tl-handle tl-handle-l"
                            data-trim="start"
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startEdgeTrim(
                                e,
                                { kind: 'overlay', id: o.id, origAt: o.at, origDur: o.dur },
                                'start',
                              )
                            }
                          />
                          <div
                            className="tl-handle tl-handle-r"
                            data-trim="end"
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startEdgeTrim(
                                e,
                                { kind: 'overlay', id: o.id, origAt: o.at, origDur: o.dur },
                                'end',
                              )
                            }
                          />
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* 3. Texts track (collapsed to nothing when empty) */}
                {hasTexts && (
                  <div
                    className="tl-track"
                    role="region"
                    aria-label="Texts"
                    style={{ width: `${trackWidthPx}px`, height: `${textTrackH}px` }}
                  >
                    <div
                      ref={textDropRef}
                      className="tl-lane-drop"
                      style={{ height: `${ROW_H}px` }}
                      aria-hidden="true"
                    />
                    {visibleTexts.map((lt) => {
                      const t = lt.item
                      const leftPx = lt.startMs * pxPerMs
                      const widthPx = Math.max(6, (lt.endMs - lt.startMs) * pxPerMs)
                      const topPx = lt.row * (ROW_H + ROW_GAP)
                      const selected = selectedKeys.has(`text:${t.id}`)
                      return (
                        <div
                          key={t.id}
                          className="tl-item-wrap"
                          data-selected={selected ? 'true' : undefined}
                          style={{ left: `${leftPx}px`, top: `${topPx}px`, width: `${widthPx}px` }}
                        >
                          <button
                            type="button"
                            className="tl-item-btn"
                            data-kind="text"
                            data-tl-kind="text"
                            data-tl-id={t.id}
                            aria-label={textAriaLabel(t)}
                            aria-pressed={selected}
                            onClick={(e) => {
                              if (suppressClickRef.current) {
                                suppressClickRef.current = false
                                return
                              }
                              selectWithShift({ kind: 'text', id: t.id }, e.shiftKey)
                            }}
                            onPointerDown={(e) =>
                              startLaneItemDrag(
                                e,
                                'text',
                                t.id,
                                t.at,
                                t.dur,
                                t.lane,
                                lt.row,
                                textLayout.laneBands,
                                textLayout.rowCount,
                              )
                            }
                          >
                            <TextT size={14} aria-hidden="true" />
                            <span className="tl-item-text">{t.text}</span>
                          </button>
                          <div
                            className="tl-handle tl-handle-l"
                            data-trim="start"
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startEdgeTrim(
                                e,
                                { kind: 'text', id: t.id, origAt: t.at, origDur: t.dur },
                                'start',
                              )
                            }
                          />
                          <div
                            className="tl-handle tl-handle-r"
                            data-trim="end"
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startEdgeTrim(
                                e,
                                { kind: 'text', id: t.id, origAt: t.at, origDur: t.dur },
                                'end',
                              )
                            }
                          />
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* 4. Captions track (phrases when zoomed out, individual words zoomed in) */}
                <div
                  className="tl-track tl-caps"
                  role="region"
                  aria-label="Captions"
                  data-mode={captionData.mode}
                  data-off={captions && !captions.on ? 'true' : undefined}
                  style={{ width: `${trackWidthPx}px`, height: `${capsTrackH}px` }}
                >
                  {!captions || captions.words.length === 0 ? (
                    <div className="tl-track-empty">
                      <span className="tl-track-label">Captions</span>
                    </div>
                  ) : (
                    visibleChunkIdxs.map((ci) => {
                      const ch = captionData.chunks[ci]!
                      const box = captionData.boxes[ci]!
                      const isSingleWord = ch.startWord === ch.endWord
                      const wordIdx = ch.startWord
                      let allSelected = true
                      let anySelected = false
                      for (let wi = ch.startWord; wi <= ch.endWord; wi++) {
                        if (selectedWordSet.has(wi)) anySelected = true
                        else allSelected = false
                      }
                      const isEditing = isSingleWord && editingWordIdx === wordIdx
                      const w = captions.words[wordIdx]!
                      const prevW = captions.words[wordIdx - 1]
                      const nextW = captions.words[wordIdx + 1]
                      const minAt = prevW ? prevW.at : 0
                      const maxEnd = nextW ? nextW.end : Math.max(totalMs, w.end)
                      const compact = box.widthPx < COMPACT_CHIP_LABEL_PX

                      return (
                        <div
                          key={`${captionData.mode}:${ch.startWord}:${ch.endWord}`}
                          className="tl-chip-wrap"
                          data-selected={anySelected ? 'true' : undefined}
                          style={{ left: `${box.leftPx}px`, width: `${box.widthPx}px` }}
                        >
                          {isEditing ? (
                            <input
                              ref={editInputRef}
                              type="text"
                              className="tl-chip-input"
                              aria-label="Edit caption word"
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitEditWord()
                                } else if (e.key === 'Escape') {
                                  e.preventDefault()
                                  editCancelledRef.current = true
                                  setEditingWordIdx(null)
                                }
                              }}
                              onBlur={commitEditWord}
                            />
                          ) : (
                            <>
                              <button
                                ref={(el) => {
                                  if (el) chipRefs.current.set(ci, el)
                                  else chipRefs.current.delete(ci)
                                }}
                                type="button"
                                className="tl-chip"
                                data-tl-kind={isSingleWord ? 'word' : 'phrase'}
                                data-tl-index={ch.startWord}
                                data-key={ch.hasKey ? 'true' : undefined}
                                data-compact={compact ? 'true' : undefined}
                                data-partial={!allSelected && anySelected ? 'true' : undefined}
                                aria-label={
                                  isSingleWord
                                    ? wordAriaLabel(w)
                                    : phraseAriaLabel(ch.text, ch.at, ch.end)
                                }
                                aria-pressed={allSelected}
                                title={ch.text}
                                onClick={(e) => selectCaptionChunk(ch, e.shiftKey)}
                                onDoubleClick={(e) => {
                                  e.stopPropagation()
                                  if (isSingleWord) startEditWord(wordIdx)
                                  else zoomToChunkWords(ch, e.clientX)
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault()
                                    if (isSingleWord) startEditWord(wordIdx)
                                    else zoomToChunkWords(ch)
                                  }
                                }}
                              >
                                {!compact && <span className="tl-chip-text">{ch.text}</span>}
                              </button>
                              {isSingleWord && (
                                <>
                                  <div
                                    className="tl-handle tl-handle-l"
                                    data-trim="start"
                                    aria-hidden="true"
                                    onPointerDown={(e) =>
                                      startEdgeTrim(
                                        e,
                                        {
                                          kind: 'word',
                                          index: wordIdx,
                                          origAt: w.at,
                                          origEnd: w.end,
                                          minAt,
                                          maxEnd,
                                        },
                                        'start',
                                      )
                                    }
                                  />
                                  <div
                                    className="tl-handle tl-handle-r"
                                    data-trim="end"
                                    aria-hidden="true"
                                    onPointerDown={(e) =>
                                      startEdgeTrim(
                                        e,
                                        {
                                          kind: 'word',
                                          index: wordIdx,
                                          origAt: w.at,
                                          origEnd: w.end,
                                          minAt,
                                          maxEnd,
                                        },
                                        'end',
                                      )
                                    }
                                  />
                                </>
                              )}
                            </>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>

                {/* 5. Main track */}
                <div
                  className="tl-track tl-main"
                  role="region"
                  aria-label="Main video"
                  style={{ width: `${trackWidthPx}px` }}
                >
                  {main.map((seg, i) => {
                    const start = mainLayout.starts[i]!
                    const len = segmentLen(seg)
                    const end = start + len
                    const leftPx = start * pxPerMs
                    const widthPx = Math.max(8, len * pxPerMs)
                    const selected = selectedKeys.has(`segment:${seg.id}`)
                    const isVisible = selected || (end >= winStartMs && start <= winEndMs)
                    const visLocalLeft = Math.max(0, winStartPx - leftPx)
                    const visLocalRight = Math.min(widthPx, winEndPx - leftPx)
                    const segTitle = mediaShortName(docSnapshot, seg.media, names)

                    return (
                      <div
                        key={seg.id}
                        className="tl-seg-wrap"
                        data-selected={selected ? 'true' : undefined}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      >
                        <button
                          type="button"
                          className="tl-seg"
                          data-tl-kind="segment"
                          data-tl-id={seg.id}
                          aria-label={segmentAriaLabel(docSnapshot, seg, i, start, names)}
                          aria-pressed={selected}
                          onClick={(e) => {
                            if (suppressClickRef.current) {
                              suppressClickRef.current = false
                              return
                            }
                            selectWithShift({ kind: 'segment', id: seg.id }, e.shiftKey)
                          }}
                          onPointerDown={(e) => startSegmentDrag(e, seg.id, i)}
                        >
                          {isVisible && (
                            <ThumbStrip
                              cache={thumbCache}
                              media={seg.media}
                              widthPx={widthPx}
                              heightPx={MAIN_H}
                              pxPerMs={pxPerMs}
                              visLeftPx={visLocalLeft}
                              visRightPx={visLocalRight}
                              inMs={seg.in}
                              outMs={seg.out}
                              speed={seg.speed}
                            />
                          )}
                          <div className="tl-seg-head">
                            <span className="tl-seg-name">{segTitle}</span>
                            {seg.speed !== 1 && <span className="tl-seg-meta">{seg.speed}x</span>}
                          </div>
                          {isVisible && (
                            <WaveformStrip
                              peaks={peaks[seg.media]}
                              widthPx={widthPx}
                              heightPx={28}
                              pxPerMs={pxPerMs}
                              visLeftPx={visLocalLeft}
                              visRightPx={visLocalRight}
                              selected={selected}
                              kind="segment"
                              inMs={seg.in}
                              outMs={seg.out}
                              speed={seg.speed}
                            />
                          )}
                        </button>

                        {/* Zoom marks (sibling buttons so buttons are never nested) */}
                        {isVisible &&
                          seg.zooms.map((z, zi) => {
                            const zLeft = z.at * pxPerMs
                            const zW = Math.max(24, z.dur * pxPerMs)
                            const zSel = selectedKeys.has(`zoom:${seg.id}:${zi}`)
                            return (
                              <button
                                key={`${zi}:${z.at}`}
                                type="button"
                                className="tl-zoom-mark"
                                data-tl-kind="zoom"
                                data-tl-seg-id={seg.id}
                                data-tl-index={zi}
                                aria-label={zoomAriaLabel(i, start, z.at, z.dur, z.scale)}
                                aria-pressed={zSel}
                                style={{ left: `${zLeft}px`, width: `${zW}px` }}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  selectWithShift(
                                    { kind: 'zoom', segmentId: seg.id, index: zi },
                                    e.shiftKey,
                                  )
                                }}
                              >
                                <MagnifyingGlassPlus size={10} aria-hidden="true" />
                                <span>{z.scale.toFixed(1)}x</span>
                              </button>
                            )
                          })}

                        <div
                          className="tl-handle tl-handle-l"
                          data-trim="start"
                          aria-hidden="true"
                          onPointerDown={(e) =>
                            startEdgeTrim(
                              e,
                              {
                                kind: 'segment',
                                id: seg.id,
                                origIn: seg.in,
                                origOut: seg.out,
                                speed: seg.speed,
                                startMs: start,
                              },
                              'start',
                            )
                          }
                        />
                        <div
                          className="tl-handle tl-handle-r"
                          data-trim="end"
                          aria-hidden="true"
                          onPointerDown={(e) =>
                            startEdgeTrim(
                              e,
                              {
                                kind: 'segment',
                                id: seg.id,
                                origIn: seg.in,
                                origOut: seg.out,
                                speed: seg.speed,
                                startMs: start,
                              },
                              'end',
                            )
                          }
                        />
                      </div>
                    )
                  })}

                  {/* Transition handles between adjacent main segments */}
                  {main.slice(1).map((seg, offset) => {
                    const idx = offset + 1
                    const prev = main[idx - 1]!
                    const start = mainLayout.starts[idx]!
                    const centerMs = start + (seg.transition ? seg.transition.dur / 2 : 0)
                    const trSelected = selectedKeys.has(`transition:${seg.id}`)
                    const room = Math.floor(Math.min(segmentLen(prev), segmentLen(seg)) / 2)
                    return (
                      <button
                        key={`tr:${seg.id}`}
                        type="button"
                        className="tl-tr"
                        data-tl-kind="transition"
                        data-tl-seg-id={seg.id}
                        data-active={seg.transition ? 'true' : undefined}
                        aria-label={transitionAriaLabel(seg, idx)}
                        aria-pressed={trSelected}
                        style={{ left: `${centerMs * pxPerMs}px` }}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (seg.transition) {
                            selectWithShift({ kind: 'transition', segmentId: seg.id }, e.shiftKey)
                          } else {
                            const dur = Math.min(400, Math.max(MIN_TRANSITION_MS, room))
                            const res = applyEdit((d) =>
                              setTransition(d, seg.id, { kind: 'fade', dur }, { ripple }),
                            )
                            if (res.ok) {
                              store.getState().select({ kind: 'transition', segmentId: seg.id })
                            }
                          }
                        }}
                      >
                        <CaretDoubleRight size={12} aria-hidden="true" />
                      </button>
                    )
                  })}

                  <div ref={dropGuideRef} className="tl-drop-guide" aria-hidden="true" />
                </div>

                {/* 6. Audio lanes */}
                <div
                  className="tl-track"
                  role="region"
                  aria-label="Audio"
                  style={{ width: `${trackWidthPx}px`, height: `${audioTrackH}px` }}
                >
                  <div
                    ref={audioDropRef}
                    className="tl-lane-drop"
                    style={{ height: `${ROW_H}px` }}
                    aria-hidden="true"
                  />
                  {audio.length === 0 ? (
                    <div className="tl-track-empty">
                      <span className="tl-track-label">Audio</span>
                    </div>
                  ) : (
                    visibleAudio.map((la) => {
                      const a = la.item
                      const leftPx = la.startMs * pxPerMs
                      const widthPx = Math.max(8, (la.endMs - la.startMs) * pxPerMs)
                      const topPx = la.row * (ROW_H + ROW_GAP)
                      const selected = selectedKeys.has(`audio:${a.id}`)
                      const visLocalLeft = Math.max(0, winStartPx - leftPx)
                      const visLocalRight = Math.min(widthPx, winEndPx - leftPx)

                      return (
                        <div
                          key={a.id}
                          className="tl-item-wrap"
                          data-selected={selected ? 'true' : undefined}
                          style={{ left: `${leftPx}px`, top: `${topPx}px`, width: `${widthPx}px` }}
                        >
                          <button
                            type="button"
                            className="tl-item-btn"
                            data-kind="audio"
                            data-tl-kind="audio"
                            data-tl-id={a.id}
                            aria-label={audioAriaLabel(docSnapshot, a, names)}
                            aria-pressed={selected}
                            onClick={(e) => {
                              if (suppressClickRef.current) {
                                suppressClickRef.current = false
                                return
                              }
                              selectWithShift({ kind: 'audio', id: a.id }, e.shiftKey)
                            }}
                            onPointerDown={(e) =>
                              startLaneItemDrag(
                                e,
                                'audio',
                                a.id,
                                a.at,
                                a.dur,
                                a.lane,
                                la.row,
                                audioLayout.laneBands,
                                audioLayout.rowCount,
                              )
                            }
                          >
                            <WaveformStrip
                              peaks={peaks[a.media]}
                              widthPx={widthPx}
                              heightPx={ROW_H}
                              pxPerMs={pxPerMs}
                              visLeftPx={visLocalLeft}
                              visRightPx={visLocalRight}
                              selected={selected}
                              kind="audio"
                              inMs={a.in}
                              durMs={a.dur}
                              loop={a.loop}
                              loopOffsetMs={a.loop_offset}
                              volume={a.volume}
                            />
                            <span className="tl-audio-label">
                              <MusicNotes size={13} aria-hidden="true" />
                              <span>{mediaShortName(docSnapshot, a.media, names)}</span>
                            </span>
                          </button>
                          <div
                            className="tl-handle tl-handle-l"
                            data-trim="start"
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startEdgeTrim(
                                e,
                                { kind: 'audio', id: a.id, origAt: a.at, origDur: a.dur },
                                'start',
                              )
                            }
                          />
                          <div
                            className="tl-handle tl-handle-r"
                            data-trim="end"
                            aria-hidden="true"
                            onPointerDown={(e) =>
                              startEdgeTrim(
                                e,
                                { kind: 'audio', id: a.id, origAt: a.at, origDur: a.dur },
                                'end',
                              )
                            }
                          />
                        </div>
                      )
                    })
                  )}
                </div>

                <div ref={snapGuideRef} className="tl-snap-guide" aria-hidden="true" />
                <div ref={marqueeRef} className="tl-marquee" aria-hidden="true" />
                {!isPhone && (
                  <div ref={playheadRef} className="tl-playhead" aria-hidden="true">
                    <span className="tl-playhead-cap" />
                  </div>
                )}
              </div>
            </div>

            {/* Phone: fixed center playhead */}
            {isPhone && (
              <div ref={playheadRef} className="tl-playhead" aria-hidden="true">
                <span className="tl-playhead-cap" />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
