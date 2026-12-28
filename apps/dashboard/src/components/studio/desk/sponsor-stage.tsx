import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowCounterClockwise,
  Eye,
  EyeSlash,
  FrameCorners,
  ImageSquare,
} from '@phosphor-icons/react'
import { studioEngineApi, type SponsorInput, type SponsorsView } from '@ferrocast/api'
import { Button, cx, isSafeStillUrl } from '@ferrocast/ui'
import { useClient } from '../../../lib/hooks'
import { useDeskOptional } from './common'
import { GuideOverlay } from './preview-guides'
import { snapReach } from './snap'
import { SnapOverlay, clearHints, setHints } from './snap-overlay'
import { GRIPS, MOVE, type Box, type Frame, type Grip } from './stage-edit'
import {
  SPONSOR_CANVAS,
  cardBoxFromSponsor,
  clampAspect,
  clampSponsorBox,
  dragSponsorBox,
  frameFromBox,
  placeFromBox,
} from './sponsor-place'

const PROGRAM_STILL_POLL_MS = 2500
const CORNER_HANDLES = [
  { key: 'nw', grip: GRIPS[0]!, label: 'Resize from top left' },
  { key: 'ne', grip: GRIPS[1]!, label: 'Resize from top right' },
  { key: 'se', grip: GRIPS[2]!, label: 'Resize from bottom right' },
  { key: 'sw', grip: GRIPS[3]!, label: 'Resize from bottom left' },
] as const satisfies readonly { key: string; grip: Grip; label: string }[]

function formatCountdown(remainingSec: number): string {
  const s = Math.max(0, Math.ceil(remainingSec))
  const min = Math.floor(s / 60)
  const rem = s % 60
  return `${min}:${String(rem).padStart(2, '0')}`
}

/** Loads the real Studio program scene picture when available, returning null otherwise. */
function useProgramPicture(active: boolean, bumpKey: string): string | null {
  const desk = useDeskOptional()
  const client = useClient()
  const [url, setUrl] = useState<string | null>(null)
  const deskScene = desk?.scenes.data?.current ?? null
  const deskApi = desk?.api ?? null

  useEffect(() => {
    if (!active) return
    let alive = true
    const engine = deskApi ?? studioEngineApi(client)

    const pull = async () => {
      try {
        const scene = deskScene ?? (await engine.scenes()).current
        if (!alive || !scene) {
          if (alive) setUrl(null)
          return
        }
        const res = await engine.thumbnail(scene, 640)
        if (!alive) return
        if (res && isSafeStillUrl(res.image)) {
          setUrl(res.image)
        } else {
          setUrl(null)
        }
      } catch {
        if (alive) setUrl(null)
      }
    }

    void pull()
    const timer = window.setInterval(() => void pull(), PROGRAM_STILL_POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [active, bumpKey, client, deskApi, deskScene])

  return url
}

export interface SponsorStageProps {
  draft: SponsorInput
  sponsorId: string | 'new' | null
  sponsorName: string
  hasImage: boolean
  imageUrl: string | null
  disclosureText: string
  view: SponsorsView | null
  busy: boolean
  serverSupportsPlace: boolean
  onResetPlacement: () => void
  onCommitBox: (box: Box, reason: 'move' | 'resize' | 'nudge') => void
  onShowNow: (id: string) => void
  onHide: () => void
  onAspectMeasured?: (aspect: number) => void
}

export function SponsorStage({
  draft,
  sponsorId,
  sponsorName,
  hasImage,
  imageUrl,
  disclosureText,
  view,
  busy,
  serverSupportsPlace,
  onResetPlacement,
  onCommitBox,
  onShowNow,
  onHide,
  onAspectMeasured,
}: SponsorStageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const desk = useDeskOptional()
  const [safeGuides, setSafeGuides] = useState(false)
  const [natural, setNatural] = useState<{ url: string; w: number; h: number } | null>(null)
  const [liveBox, setLiveBox] = useState<Box | null>(null)
  const [dragging, setDragging] = useState(false)
  const [hudText, setHudText] = useState<string | null>(null)
  const hudTimerRef = useRef<number | null>(null)

  const [nowMs, setNowMs] = useState(() => Date.now())
  const showing = view?.showing ?? null
  const isShowingThis = sponsorId !== null && sponsorId !== 'new' && showing?.id === sponsorId
  const showingSponsor = showing ? view?.sponsors.find((s) => s.id === showing.id) : null

  useEffect(() => {
    if (!showing) return
    setNowMs(Date.now())
    const id = window.setInterval(() => setNowMs(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [showing])

  const known =
    natural && natural.url === imageUrl && natural.w > 0 && natural.h > 0 ? natural : null
  const imageAspect = useMemo(() => (known ? clampAspect(known.w / known.h) : 16 / 9), [known])

  useEffect(() => {
    onAspectMeasured?.(imageAspect)
  }, [imageAspect, onAspectMeasured])

  const committedBox = useMemo(
    () => cardBoxFromSponsor(serverSupportsPlace ? draft : { ...draft, place: null }, imageAspect),
    [draft, imageAspect, serverSupportsPlace],
  )
  const box = liveBox ?? committedBox

  // Clear optimistic preview box when draft updates from store or selection changes.
  useEffect(() => {
    setLiveBox(null)
  }, [sponsorId, draft.place?.x, draft.place?.y, draft.place?.w, draft.position, draft.size])

  useEffect(() => () => clearHints(), [])

  const showHud = useCallback((b: Box) => {
    const p = placeFromBox(b)
    setHudText(
      `${Math.round(p.x * 100)}% × ${Math.round(p.y * 100)}% · ${Math.round(p.w * 100)}% w`,
    )
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current)
    hudTimerRef.current = window.setTimeout(() => setHudText(null), 1100)
  }, [])

  const dragOpRef = useRef<{
    pointerId: number
    grip: Grip
    startFrame: Frame
    startX: number
    startY: number
    scaleX: number
    scaleY: number
    rectW: number
    rectH: number
    lastBox: Box
  } | null>(null)

  const beginDrag = (e: React.PointerEvent, grip: Grip) => {
    const stage = stageRef.current
    if (!stage) return
    const rect = stage.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    e.preventDefault()
    e.stopPropagation()
    const cardEl = e.currentTarget.closest<HTMLElement>('.fc-sponsor-card')
    cardEl?.focus?.({ preventScroll: true })
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)

    const startBox = box
    setDragging(true)
    setLiveBox(startBox)
    dragOpRef.current = {
      pointerId: e.pointerId,
      grip,
      startFrame: frameFromBox(startBox),
      startX: e.clientX,
      startY: e.clientY,
      scaleX: SPONSOR_CANVAS.width / rect.width,
      scaleY: SPONSOR_CANVAS.height / rect.height,
      rectW: rect.width,
      rectH: rect.height,
      lastBox: startBox,
    }
  }

  useEffect(() => {
    const snappingEnabled = desk?.prefs.data?.snapping !== false
    const snapScreenPx = desk?.prefs.data?.snap_px ?? 10

    const onMove = (e: PointerEvent) => {
      const op = dragOpRef.current
      if (!op || e.pointerId !== op.pointerId) return
      const dx = (e.clientX - op.startX) * op.scaleX
      const dy = (e.clientY - op.startY) * op.scaleY
      const scaleToScreen = op.rectW / SPONSOR_CANVAS.width
      const snapCanvasPx =
        e.shiftKey || !snappingEnabled ? 0 : snapReach(snapScreenPx, scaleToScreen)
      const { box: next, guides } = dragSponsorBox({
        startFrame: op.startFrame,
        grip: op.grip,
        delta: { x: dx, y: dy },
        snapPx: snapCanvasPx,
        imageAspect,
        language: draft.language,
        label: draft.label,
      })
      op.lastBox = next
      setLiveBox(next)
      showHud(next)
      if (snapCanvasPx > 0 && guides.length > 0) {
        setHints({ owner: stageRef.current, guides, gaps: [], marquee: null })
      } else {
        clearHints()
      }
    }

    const endDrag = (e: PointerEvent) => {
      const op = dragOpRef.current
      if (!op || e.pointerId !== op.pointerId) return
      dragOpRef.current = null
      setDragging(false)
      clearHints()
      const finalBox = op.lastBox
      setLiveBox(null)
      if (
        finalBox.x !== committedBox.x ||
        finalBox.y !== committedBox.y ||
        finalBox.w !== committedBox.w
      ) {
        onCommitBox(finalBox, op.grip.u < 0 ? 'move' : 'resize')
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
    }
  }, [
    committedBox,
    desk?.prefs.data,
    draft.label,
    draft.language,
    imageAspect,
    onCommitBox,
    showHud,
  ])

  const handleCardKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 24 : 4
    const delta = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }[e.key]
    if (!delta) return
    e.preventDefault()
    const next = clampSponsorBox(
      { ...box, x: box.x + delta.x, y: box.y + delta.y },
      imageAspect,
      draft.language,
      draft.label,
    )
    setLiveBox(next)
    showHud(next)
    onCommitBox(next, 'nudge')
  }

  const programBg = useProgramPicture(true, `${sponsorId ?? ''}:${showing?.id ?? ''}`)
  const canShowNow = sponsorId !== null && sponsorId !== 'new' && (hasImage || Boolean(imageUrl))
  const remainingSec = showing ? Math.max(0, Math.ceil((showing.until - nowMs) / 1000)) : 0

  const leftPct = (box.x / SPONSOR_CANVAS.width) * 100
  const topPct = (box.y / SPONSOR_CANVAS.height) * 100
  const widthPct = (box.w / SPONSOR_CANVAS.width) * 100
  const heightPct = (box.h / SPONSOR_CANVAS.height) * 100

  return (
    <section className="fc-sp-prev-col" aria-label="Program picture preview">
      <div className="fc-sp-prev-bar">
        <Button
          type="button"
          size="sm"
          variant={safeGuides ? 'secondary' : 'ghost'}
          aria-pressed={safeGuides}
          icon={<FrameCorners size={14} aria-hidden="true" />}
          onClick={() => setSafeGuides((s) => !s)}
        >
          Safe area
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy || !draft.place}
          icon={<ArrowCounterClockwise size={14} aria-hidden="true" />}
          onClick={onResetPlacement}
        >
          Reset
        </Button>

        <div className="ml-auto flex items-center gap-2">
          {showing ? (
            <>
              <span
                data-testid="sponsor-countdown"
                className="fc-sp-live-pill tabular-nums"
                role="status"
                aria-live="polite"
              >
                <span className="fc-sp-pulse" aria-hidden="true" />
                <span>
                  {showingSponsor ? showingSponsor.name : 'On stream'}{' '}
                  {formatCountdown(remainingSec)}
                </span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                icon={<EyeSlash size={14} aria-hidden="true" />}
                onClick={onHide}
              >
                Hide
              </Button>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={busy || !canShowNow}
              icon={<Eye size={14} aria-hidden="true" />}
              onClick={() => {
                if (sponsorId && sponsorId !== 'new') onShowNow(sponsorId)
              }}
            >
              Show now
            </Button>
          )}
        </div>
      </div>

      <div className="fc-sp-stage-wrap">
        <div
          ref={stageRef}
          className="fc-sponsor-stage rounded-lg border border-line bg-stage"
          data-has-program={programBg ? 'true' : 'false'}
        >
          {programBg ? (
            <img
              data-testid="sponsor-program-bg"
              src={programBg}
              alt=""
              className="fc-sponsor-stage-bg"
              draggable={false}
            />
          ) : (
            <div className="fc-sponsor-stage-neutral" aria-hidden="true" />
          )}

          <GuideOverlay safe={{ action: safeGuides, title: false, cross: false }} />
          <SnapOverlay boxRef={stageRef} canvas={SPONSOR_CANVAS} />

          {hudText && (
            <div data-testid="sponsor-stage-hud" className="fc-sp-hud" aria-live="off">
              {hudText}
            </div>
          )}

          <div
            role="region"
            tabIndex={0}
            aria-label={`Sponsor card ${sponsorName || 'preview'}`}
            onKeyDown={handleCardKeyDown}
            onPointerDown={(e) => beginDrag(e, MOVE)}
            className={cx(
              'fc-sponsor-card',
              dragging && 'is-dragging',
              isShowingThis && 'is-live',
              !draft.enabled && !isShowingThis && 'is-disabled-card',
            )}
            data-corner={draft.position}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
            }}
          >
            <div className="fc-sp-sel-ring" aria-hidden="true" />
            {CORNER_HANDLES.map((h) => (
              <span
                key={h.key}
                role="slider"
                aria-label={h.label}
                aria-valuemin={1}
                aria-valuemax={60}
                aria-valuenow={Math.round((box.w / SPONSOR_CANVAS.width) * 100)}
                tabIndex={-1}
                data-sponsor-handle={h.key}
                className={`fc-sp-hdl fc-sp-hdl-${h.key}`}
                onPointerDown={(e) => beginDrag(e, h.grip)}
              />
            ))}

            <div className="fc-sp-card-pic">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={sponsorName || 'Sponsor picture'}
                  draggable={false}
                  style={{ opacity: known || !imageUrl ? 1 : 0.85 }}
                  onLoad={(e) =>
                    setNatural({
                      url: imageUrl,
                      w: e.currentTarget.naturalWidth,
                      h: e.currentTarget.naturalHeight,
                    })
                  }
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-white/60">
                  <ImageSquare size={20} aria-hidden="true" />
                </div>
              )}
            </div>

            {isShowingThis && (
              <span className="fc-sp-live-badge" aria-hidden="true">
                {formatCountdown(remainingSec)}
              </span>
            )}

            <span className="fc-sp-disclosure" data-testid="sponsor-disclosure-label">
              {disclosureText}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
