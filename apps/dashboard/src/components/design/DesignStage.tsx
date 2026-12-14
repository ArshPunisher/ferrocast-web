import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
} from 'react'
import { useReducedMotion } from 'motion/react'
import { buildDesignAlert, playBuiltin, type DesignAlert } from '@ferrocast/overlays'
import { motionPlan, type RenderedAlert } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { CanvasBackdropLayer, type CanvasBackdropId } from '../stage/backdrop'
import { DEFAULT_PREVIEW_SCENE, normalizePreviewScene } from '../../lib/preview-prefs'

export type Scene = CanvasBackdropId | 'colour' | 'game' | 'light'

export interface StageTick {
  phase: 'idle' | 'in' | 'hold' | 'out'
  t: number
  total: number
}

export interface StageHandle {
  /** Plays the alert once from the start. */
  play: () => void
}

/** The scene the real overlay page draws (1080p) and the alert box OBS gives an alert (800 x 360, as the default overlay),
 * centred in the preview so the picture reads well. */
const SCENE_W = 1920
const SCENE_H = 1080
/** Below this width the stage frames the alert box, not the whole scene. */
/** Whether this browser has the CSS `zoom` property (Firefox before 126 does not). */
const canZoom = (): boolean =>
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('zoom', '1')

const NARROW_PX = 480
/** How often, and how long, a measure taken before its card's web font was in waits for it. */
const FONT_POLL_MS = 200
const FONT_WAIT_MS = 15_000
const ALERT_BOX = { x: 560, y: 360, w: 800, h: 360 } as const
/** Fit: how much of the stage the alert's card fills, and the most it is magnified (drawn large, not stretched). */
const FIT_FILL = 0.85
const FIT_MAX_ZOOM = 3
/** Zoomed (the editor's default): the card is about this share of the stage width, centred. */
const ZOOM_FILL = 0.55
/** How long the alert on stage fades while a replay takes its place (never a blank stage). */
const REPLAY_FADE_MS = 160
/** A held alert that is about to play in waits this long (a quick burst of edits plays once). */
const HELD_PLAY_DELAY_MS = 120

/** A backdrop that reads like a game behind the alert, so contrast looks like it will on stream. */
function Backdrop({
  scene,
  shot,
  colour,
}: {
  scene: Scene
  shot?: string | null
  colour?: string | undefined
}) {
  if (shot)
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[#0d1016] bg-cover bg-center"
        style={{ backgroundImage: `url("${shot.replace(/["\\]/g, '')}")` }}
      />
    )
  const resolved = normalizePreviewScene(scene)
  if (resolved === 'colour')
    return (
      <div
        aria-hidden="true"
        data-testid="backdrop-colour"
        className="absolute inset-0"
        style={{ backgroundColor: colour ?? '#181818' }}
      />
    )
  return <CanvasBackdropLayer backdrop={resolved} showGrid={resolved === 'checker'} />
}

/**
 * The real overlay renderer drawing one alert design (what OBS will show), 16:9, scaled to
 * fit. Static until `play`; `autoplay` plays it again a moment after each change, `loop`
 * replays it; `onTick` drives a timeline playhead. Turning `sound` on plays it with sound.
 */
export function DesignStage({
  alert,
  scene = DEFAULT_PREVIEW_SCENE,
  colour,
  shot = null,
  autoplay = false,
  loop = false,
  hold = false,
  identity,
  sound = false,
  onTick,
  onPart,
  className,
  label = 'Alert preview',
  handle,
  mediaUrl,
  fill = false,
  refresh = 0,
  still = false,
  real = false,
  framing = 'fit',
  defer = false,
  children,
}: {
  alert: RenderedAlert | null
  scene?: Scene
  /** The flat colour behind the alert when `scene` is `colour`. */
  colour?: string | undefined
  /** A screenshot of the streamer's scene to preview over (an object URL). */
  shot?: string | null
  autoplay?: boolean
  loop?: boolean
  /**
   * Play in, then stay on screen: no exit, no empty stage. (The editor wants this, so a look is
   * always seen; `loop` and the exit are for a preview that should behave like the stream.)
   */
  hold?: boolean
  /**
   * Which alert this is (the event and look). With `hold`, an edit to the same alert redraws it in
   * place within a moment, with no replay; a different one (another event or look) plays in.
   */
  identity?: string
  sound?: boolean
  onTick?: (t: StageTick) => void
  /** Clicking the picture or the text on the stage (the designer opens that section). */
  onPart?: (part: 'media' | 'text') => void
  className?: string
  label?: string
  handle?: Ref<StageHandle>
  /** Turns a library media id into a URL the dashboard can load. */
  mediaUrl?: (id: string) => string | null
  /** Fill the parent (letterboxed) instead of sizing itself at 16:9. */
  fill?: boolean
  /** Redraws when this changes (the media library finished loading). */
  refresh?: number
  /** At rest, show the alert at its fullest (a thumbnail), not the empty first frame. */
  still?: boolean
  /**
   * Draw it as OBS does: the alert box at its real size inside a real 1920x1080 scene, and the
   * whole scene shrunk to fit with one transform. The picture is only ever made smaller, so the
   * text stays sharp (stretching a small picture up is what blurred the old preview).
   */
  real?: boolean
  /**
   * With `real`: `fit` frames the alert box as large as the stage allows (never past its real
   * size), `scene` shows the whole 1920x1080 scene as OBS does. A narrow stage always frames.
   */
  framing?: 'zoom' | 'fit' | 'scene'
  /** Defer initial static shadow DOM mount so heavy thumbnail grids do not stall first paint. */
  defer?: boolean | undefined
  children?: React.ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const current = useRef<DesignAlert | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const raf = useRef(0)
  const sounding = useRef<HTMLAudioElement | null>(null)
  const latest = useRef({
    alert,
    loop,
    hold,
    identity,
    sound,
    onTick,
    onPart,
    mediaUrl,
    still,
    real,
  })
  latest.current = {
    alert,
    loop,
    hold,
    identity,
    sound,
    onTick,
    onPart,
    mediaUrl,
    still,
    real,
  }
  // The alert that has played in and is being held (an edit to it redraws in place).
  const settled = useRef<string | null>(null)
  // When the alert on stage began to play: an edit redraws it at the same moment of its loops.
  const startedAt = useRef<number | null>(null)
  // Alerts a replay is fading out (they go when the fade is over).
  const leaving = useRef(new Set<{ d: DesignAlert; t: ReturnType<typeof setTimeout> }>())
  const frame = useRef<HTMLDivElement>(null)
  // The scene's size on screen (real mode): how far the 1920x1080 scene is scaled, where it sits, and whether
  // it is laid out at its final size with `zoom` (magnified, so the text is drawn large and crisp) or shrunk
  // with one transform.
  const fontWait = useRef(0)
  const measureAgain = useRef<(a: RenderedAlert, hostCss: string) => void>(() => {})
  const [fit, setFit] = useState({ k: 0.4, x: 0, y: 0, zoom: false })
  // Where the alert card sits in the scene (1920x1080 pixels), measured when it is drawn at rest.
  const [content, setContent] = useState<{ cx: number; cy: number; w: number; h: number } | null>(
    null,
  )
  useLayoutEffect(() => {
    const el = frame.current
    if (!real || !el) return
    const measure = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      // Fit frames the alert's card, as large as the stage allows. A phone-width stage frames the
      // alert box (a 1080p scene would shrink to a speck). Real size shows the whole scene.
      const framed = framing !== 'scene' || w < NARROW_PX
      const boxK = Math.min(w / (ALERT_BOX.w * 1.05), h / (ALERT_BOX.h * 1.15), 1)
      let k = framed ? boxK : Math.min(w / SCENE_W, h / SCENE_H, 1)
      let cx = SCENE_W / 2
      let cy = ALERT_BOX.y + ALERT_BOX.h / 2
      if (framing !== 'scene' && content) {
        const fill = framing === 'fit' ? FIT_FILL : ZOOM_FILL
        // Fit: shrink or grow the card to fill about 85% of the stage (up to 3x), never letting
        // wide headlines or tall characters overflow the tile. Zoomed: keep the card around 55%
        // of the stage width, capped to fit safely inside the frame even at phone widths.
        const fitMax = Math.min(
          (FIT_FILL * w) / content.w,
          (FIT_FILL * h) / content.h,
          FIT_MAX_ZOOM,
        )
        const zoomTarget = Math.min((fill * w) / content.w, fitMax)
        k =
          framing === 'fit'
            ? fitMax
            : w < NARROW_PX
              ? Math.min(Math.max(boxK, zoomTarget), fitMax)
              : zoomTarget
        cx = content.cx
        cy = content.cy
      }
      // `zoom` lays the scene out at its final size; a browser without it scales it instead.
      const zoom = framing !== 'scene' && k > 1 && canZoom()
      setFit((f) => {
        const next = framed
          ? { k, x: w / 2 - cx * k, y: h / 2 - cy * k, zoom }
          : { k, x: (w - SCENE_W * k) / 2, y: (h - SCENE_H * k) / 2, zoom: false }
        return Math.abs(f.k - next.k) < 1e-4 &&
          f.x === next.x &&
          f.y === next.y &&
          f.zoom === next.zoom
          ? f
          : next
      })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [real, fill, framing, content])
  const reduce = useReducedMotion() ?? false
  const [playing, setPlaying] = useState(false)
  const previewScale = String(Math.max(0.05, real ? fit.k : 1))
  const previewScaleRef = useRef(previewScale)
  previewScaleRef.current = previewScale
  useLayoutEffect(() => {
    current.current?.host.style.setProperty('--fc-preview-scale', previewScale)
  }, [previewScale])

  const clear = useCallback(() => {
    sounding.current?.pause()
    sounding.current = null
    for (const t of timers.current) clearTimeout(t)
    timers.current = []
    cancelAnimationFrame(raf.current)
    current.current?.destroy()
    current.current = null
  }, [])
  const dropLeaving = useCallback(() => {
    for (const l of leaving.current) {
      clearTimeout(l.t)
      l.d.destroy()
    }
    leaving.current.clear()
  }, [])

  // Where the alert's card sits once it has played in (its resting place, not its first frame, which
  // is moved off by the entrance): a hidden copy is drawn at real size, to its final frame, in a plain
  // 1920x1080 box (no zoom or transform to read through) and measured.
  const measureCard = useCallback((a: RenderedAlert, hostCss: string) => {
    let probe: DesignAlert | null = null
    const scene = document.createElement('div')
    scene.setAttribute('aria-hidden', 'true')
    scene.style.cssText = `position:fixed;left:0;top:0;width:${SCENE_W}px;height:${SCENE_H}px;visibility:hidden;pointer-events:none;overflow:hidden`
    try {
      const toUrl = latest.current.mediaUrl
      probe = buildDesignAlert(
        a,
        toUrl ? { lowMotion: true, mediaUrl: toUrl } : { lowMotion: true },
      )
      probe.host.style.cssText = hostCss
      scene.appendChild(probe.host)
      document.body.appendChild(scene)
      probe.still()
      const shadowRoot = probe.host.shadowRoot
      const card = shadowRoot?.querySelector<HTMLElement>('.fa')
      if (!card) {
        setContent(null)
        return
      }
      const rc = card.getBoundingClientRect()
      // Measure .fa and its layout slots/text, not inner SVGs: sparky-peeks uses 220x240 SVGs
      // inside a 220x152 .peek box clipped at bottom 0, so raw SVG rects pull cy downward.
      const parts = [
        card,
        ...Array.from(
          shadowRoot?.querySelectorAll<Element>('.fa-media, .fa-text, .fa-title, .fa-body') ?? [],
        ),
      ]
      let minL = Infinity
      let minT = Infinity
      let maxR = -Infinity
      let maxB = -Infinity
      const stageEl = shadowRoot?.querySelector<HTMLElement>('.fa-stage')
      const stageScale = stageEl ? stageEl.getBoundingClientRect().width / 800 : 1
      for (const el of parts) {
        const r = el.getBoundingClientRect()
        if (r.width <= 0 && r.height <= 0) continue
        let padL = 0
        let padR = 0
        let padT = 0
        let padB = 0
        if (el.classList.contains('fa-body')) {
          const cs = getComputedStyle(el)
          const ml = parseFloat(cs.marginLeft) || 0
          const mr = parseFloat(cs.marginRight) || 0
          const mb = parseFloat(cs.marginBottom) || 0
          if (ml < 0) padL = Math.min(parseFloat(cs.paddingLeft) || 0, -ml) * stageScale
          if (mr < 0) padR = Math.min(parseFloat(cs.paddingRight) || 0, -mr) * stageScale
          if (mb < 0) padB = Math.min(parseFloat(cs.paddingBottom) || 0, -mb) * stageScale
          padT = padB
        }
        if (r.left + padL < minL) minL = r.left + padL
        if (r.top + padT < minT) minT = r.top + padT
        if (r.right - padR > maxR) maxR = r.right - padR
        if (r.bottom - padB > maxB) maxB = r.bottom - padB
      }
      const look = a.design?.look
      const outlineBleed = Math.max(0, look?.outline ?? 0) * 0.5
      const graphicBleed =
        look?.media.kind === 'graphic' ? Math.ceil((look.font?.size ?? 56) * 0.04) : 0
      const bleed = Math.max(outlineBleed, graphicBleed) * stageScale
      const w = Number.isFinite(minL) ? maxR - minL + bleed * 2 : rc.width
      const h = Number.isFinite(minT) ? maxB - minT + bleed * 2 : rc.height
      if (w > 4 && h > 4) {
        const next = {
          cx: Number.isFinite(minL) ? (minL + maxR) / 2 : rc.left + rc.width / 2,
          cy: Number.isFinite(minT) ? (minT + maxB) / 2 : rc.top + rc.height / 2,
          w,
          h,
        }
        // The same place again changes nothing (a font that finishes loading measures again).
        setContent((prev) =>
          prev &&
          Math.abs(prev.cx - next.cx) < 0.5 &&
          Math.abs(prev.cy - next.cy) < 0.5 &&
          Math.abs(prev.w - next.w) < 0.5 &&
          Math.abs(prev.h - next.h) < 0.5
            ? prev
            : next,
        )
      } else setContent(null)
      // The card's web font may not be usable yet, so this measure used the fallback font. On CI
      // WebKit its FontFace read "error" here and "loaded" a little later with no event at all,
      // and the Zoomed card stayed a sixth too big (10 Dec). Watch the face itself and measure
      // once more when it is in.
      const words = shadowRoot?.querySelector<HTMLElement>('.fa-title, .fa-text')
      const family = words
        ? getComputedStyle(words)
            .fontFamily.split(',')[0]
            ?.trim()
            .replace(/^["']|["']$/g, '')
        : ''
      const faces =
        family && typeof document !== 'undefined' && document.fonts
          ? Array.from(document.fonts).filter(
              (f) => f.family.replace(/^["']|["']$/g, '') === family,
            )
          : []
      window.clearInterval(fontWait.current)
      if (faces.length && !faces.some((f) => f.status === 'loaded')) {
        const started = Date.now()
        fontWait.current = window.setInterval(() => {
          const ready = faces.some((f) => f.status === 'loaded')
          if (!ready && Date.now() - started < FONT_WAIT_MS) return
          window.clearInterval(fontWait.current)
          const now = latest.current.alert
          if (ready && now?.design && latest.current.real) measureAgain.current(now, hostCss)
        }, FONT_POLL_MS)
      }
    } catch {
      // No measure: Fit frames the alert box instead (not the last alert's card).
      setContent(null)
    } finally {
      probe?.destroy()
      scene.remove()
    }
  }, [])

  measureAgain.current = measureCard
  useEffect(() => () => window.clearInterval(fontWait.current), [])

  const hostCss = useCallback(
    () =>
      latest.current.real
        ? `position:absolute;left:${ALERT_BOX.x}px;top:${ALERT_BOX.y}px;width:${ALERT_BOX.w}px;height:${ALERT_BOX.h}px`
        : 'position:absolute;inset:0;width:100%;height:100%',
    [],
  )

  const mount = useCallback(
    (animate: boolean) => {
      clear()
      // Whatever was running has just been cut off (its exit timer went with it).
      setPlaying(false)
      const el = box.current
      const a = latest.current.alert
      if (!el || !a?.design) return null
      let d: DesignAlert
      try {
        const toUrl = latest.current.mediaUrl
        // Impact hits sound only with the preview's sound on, like the alert's own sound.
        const sound = latest.current.sound
        d = buildDesignAlert(
          a,
          toUrl
            ? { lowMotion: reduce, mediaUrl: toUrl, impactSound: sound }
            : { lowMotion: reduce, impactSound: sound },
        )
      } catch {
        return null
      }
      d.host.style.cssText = hostCss()
      d.host.style.setProperty('--fc-preview-scale', previewScaleRef.current)
      el.appendChild(d.host)
      current.current = d
      const root = d.host.shadowRoot
      if (latest.current.onPart && root) {
        const media = root.querySelector<HTMLElement>('.fa-media')
        const text = root.querySelector<HTMLElement>('.fa-text')
        for (const [node, part] of [
          [media, 'media'],
          [text, 'text'],
        ] as const) {
          if (!node) continue
          node.style.cursor = 'pointer'
          node.addEventListener('click', () => latest.current.onPart?.(part))
        }
      }
      if (!animate && (latest.current.still || latest.current.hold)) {
        // Held (the Live preview): the alert is drawn at rest but still alive, at the point of
        // its loops it had reached, so an edit never freezes it. Otherwise a still picture.
        if (latest.current.hold) {
          const t = startedAt.current === null ? undefined : performance.now() - startedAt.current
          d.rest(t === undefined ? undefined : Math.max(t, 600))
        } else d.still()
      }
      if (!animate && latest.current.real) measureCard(a, d.host.style.cssText)
      if (!animate) latest.current.onTick?.({ phase: 'idle', t: 0, total: a.duration_ms })
      return d
    },
    [clear, reduce, measureCard, hostCss],
  )

  // The replay an edit has queued: a Replay (or the timeline's own) first takes its place.
  const queued = useRef<ReturnType<typeof setTimeout> | null>(null)
  // A replay an edit asked for stays wanted across other redraws (a headline typed 100 ms later
  // must not cancel it) until a play starts.
  const wanted = useRef(false)
  const play = useCallback(() => {
    if (queued.current) clearTimeout(queued.current)
    queued.current = null
    wanted.current = false
    settled.current = latest.current.hold ? (latest.current.identity ?? null) : null
    // A replay never cuts the alert on stage to a blank: the old one fades out under the new one,
    // which starts at its own first frame.
    const prev = current.current
    if (prev && !reduce) {
      current.current = null
      prev.host.style.pointerEvents = 'none'
      try {
        prev.host.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: REPLAY_FADE_MS,
          easing: 'ease-out',
          fill: 'forwards',
        })
      } catch {
        /* no fade: it goes with the next draw */
      }
      const gone = {
        d: prev,
        t: setTimeout(() => {
          prev.destroy()
          leaving.current.delete(gone)
        }, REPLAY_FADE_MS + 30),
      }
      leaving.current.add(gone)
    }
    startedAt.current = performance.now()
    const d = mount(true)
    const a = latest.current.alert
    if (!d || !a?.design) return
    const look = a.design.look
    const total = Math.min(Math.max(a.duration_ms, 1000), 60_000)
    const plan = motionPlan(look, { reduced: reduce })
    const outMs = look.anim.out === 'none' ? 0 : Math.min(3000, Math.max(0, Math.round(plan.exit)))
    d.start()
    setPlaying(true)
    if (latest.current.sound) {
      const url = a.sound ? latest.current.mediaUrl?.(a.sound) : null
      if (url) {
        try {
          const au = new Audio(url)
          au.volume = Math.min(1, Math.max(0, look.sound.volume / 100))
          sounding.current = au
          void au.play().catch(() => undefined)
        } catch {
          /* no sound in this browser */
        }
      } else if (look.sound.builtin !== 'none') playBuiltin(look.sound.builtin, look.sound.volume)
    }
    // Held: the alert stays as it is after it has played in. Only Replay or a change moves it.
    if (!latest.current.hold)
      timers.current.push(
        setTimeout(
          () => {
            const ms = d.exit()
            timers.current.push(
              setTimeout(() => {
                setPlaying(false)
                if (latest.current.loop && !reduce) timers.current.push(setTimeout(play, 900))
                else mount(false)
              }, ms + 60),
            )
          },
          Math.max(200, total - outMs),
        ),
      )
    const start = performance.now()
    const inMs =
      look.anim.in === 'none' ? 0 : Math.min(3000, Math.max(0, Math.round(plan.delay + plan.enter)))
    const tick = () => {
      const t = performance.now() - start
      const phase =
        t < inMs ? 'in' : latest.current.hold || outMs <= 0 || t < total - outMs ? 'hold' : 'out'
      latest.current.onTick?.({ phase, t, total })
      if (t < total + 60) raf.current = requestAnimationFrame(tick)
      else latest.current.onTick?.({ phase: 'idle', t: 0, total })
    }
    if (latest.current.onTick) raf.current = requestAnimationFrame(tick)
  }, [mount, reduce])

  useImperativeHandle(handle, () => ({ play }), [play])

  // A changed look shows at once; with autoplay or loop it replays a moment later.
  const key =
    JSON.stringify(alert?.design ?? null) + (alert?.title ?? '') + (alert?.body ?? '') + refresh
  // What an edit to the motion (entrances, exits, text effects, loops, effects), to the picture
  // (a different character, icon or file) or the sound changes: held at rest it would show
  // nothing new until Replay, so these play it in again from the entrance.
  const look = alert?.design?.look
  const motionKey = JSON.stringify([
    look?.anim ?? null,
    look?.motion ?? null,
    look?.media ?? null,
    alert?.duration_ms,
  ])
  const soundKey = JSON.stringify(look?.sound ?? null)
  const seen = useRef({ motionKey, soundKey })
  useEffect(() => {
    const was = seen.current
    seen.current = { motionKey, soundKey }
    if (was.motionKey !== motionKey || (was.soundKey !== soundKey && latest.current.sound))
      wanted.current = true
    if (!(autoplay || loop) || reduce) {
      // Nothing will play it: a later, unrelated edit must not inherit this one's replay.
      wanted.current = false
      if (defer) return
      mount(false)
      return
    }
    // Held and already on screen: the edit is drawn at once, in place; only a change you would
    // otherwise have to press Replay to see (motion, or a sound you can hear) plays it again.
    if (hold && identity !== undefined && settled.current === identity && !wanted.current) {
      mount(false)
      return
    }
    // Held and about to play in: no still picture first (it showed as a frozen frame for a moment
    // before the entrance). What is on stage stays until the replay fades it out; the card's place
    // is measured so the framing is right from the first frame.
    const next = latest.current.alert
    if (hold && next?.design) {
      let rafId = 0
      if (latest.current.real) {
        rafId = requestAnimationFrame(() => {
          if (latest.current.real) measureCard(next, hostCss())
        })
      }
      const t = setTimeout(play, HELD_PLAY_DELAY_MS)
      queued.current = t
      return () => {
        cancelAnimationFrame(rafId)
        clearTimeout(t)
      }
    }
    mount(false)
    const t = setTimeout(play, 500)
    queued.current = t
    return () => clearTimeout(t)
  }, [
    key,
    autoplay,
    loop,
    hold,
    identity,
    mount,
    play,
    reduce,
    motionKey,
    soundKey,
    measureCard,
    hostCss,
    defer,
  ])
  useEffect(() => clear, [clear])
  // A web font that arrives after the card was measured makes the words wider: the card is
  // measured again, or the framing stays sized for the narrow fallback font (the preview came out
  // about a sixth too big when the font was slow to load, 8 Dec).
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts
    if (!real || defer || !fonts?.addEventListener) return
    let alive = true
    const again = () => {
      if (!alive) return
      const a = latest.current.alert
      if (a?.design && latest.current.real) measureCard(a, hostCss())
    }
    fonts.addEventListener('loadingdone', again)
    // Skip duplicate full-stage re-measure when all document fonts already settled cleanly.
    if ((fonts as { status?: string }).status !== 'loaded') {
      void fonts.ready?.then(again)
    }
    return () => {
      alive = false
      fonts.removeEventListener('loadingdone', again)
    }
  }, [real, defer, measureCard, hostCss])
  useEffect(() => dropLeaving, [dropLeaving])
  // Sound switched on: play it now, so the click is heard. Off: stop what's playing.
  const wasSound = useRef(sound)
  useEffect(() => {
    if (sound === wasSound.current) return
    wasSound.current = sound
    if (sound) play()
    else {
      sounding.current?.pause()
      sounding.current = null
    }
  }, [sound, play])

  const clsTokens = (className ?? '').trim().split(/\s+/).filter(Boolean)
  const hasRadius = clsTokens.some((t) => /^rounded(?:-|$)/.test(t))
  const hasBorder = clsTokens.some(
    (t) => t === 'border-0' || t === 'border-none' || /^border-[0248]$/.test(t),
  )
  const hasBg = clsTokens.some((t) => /^bg-/.test(t))

  return (
    <figure
      className={cx(
        'relative m-0 overflow-hidden',
        !hasRadius && 'rounded-panel',
        !hasBorder && 'border border-line',
        !hasBg && 'bg-surface-2',
        className,
      )}
      aria-label={label}
    >
      <div ref={frame} className={fill ? 'absolute inset-0' : 'relative aspect-video w-full'}>
        <Backdrop scene={scene} shot={shot} colour={colour} />
        <div
          ref={box}
          className={real ? 'absolute top-0 left-0 origin-top-left' : 'absolute inset-0'}
          style={
            {
              ...(real
                ? fit.zoom
                  ? {
                      // Magnified: laid out at its final size, so the text is drawn large, not stretched.
                      width: SCENE_W,
                      height: SCENE_H,
                      zoom: fit.k,
                      left: fit.x / fit.k,
                      top: fit.y / fit.k,
                    }
                  : {
                      width: SCENE_W,
                      height: SCENE_H,
                      transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.k})`,
                    }
                : undefined),
              '--fc-preview-scale': previewScale,
            } as React.CSSProperties & Record<'--fc-preview-scale', string>
          }
          data-playing={playing ? 'true' : undefined}
        />
        {!alert?.design && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <p className="m-0 rounded-full border border-white/25 bg-[#0b0f14]/90 px-4 py-1.5 text-center text-sm font-medium text-white shadow-sm">
              Nothing to preview for this event yet.
            </p>
          </div>
        )}
      </div>
      {children}
    </figure>
  )
}
