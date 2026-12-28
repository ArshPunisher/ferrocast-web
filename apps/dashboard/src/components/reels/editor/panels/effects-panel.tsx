import { useEffect, useRef, useState } from 'react'
import { MagnifyingGlassPlus, Sparkle } from '@phosphor-icons/react'
import { layoutMain, segmentLen, type TransitionKind } from '@ferrocast/api'
import { Button, cx } from '@ferrocast/ui'
import { addZoom, setTransition } from '../../core/ops'
import { useEditor } from '../context'
import { addOverlayAt, computeLoudestWordZooms } from '../ops'
import type { PacksState } from '../use-packs'
import { useApply, useClockSegmentId, useDocSelector, useReelSelector } from '../use-store'
import {
  PackInstallRow,
  PackSearchBar,
  PacksError,
  PacksLoading,
  usePackFilter,
} from './pack-browser'

const TRANSITIONS: { kind: TransitionKind | 'none'; label: string }[] = [
  { kind: 'none', label: 'None' },
  { kind: 'fade', label: 'Fade' },
  { kind: 'fade_black', label: 'Fade black' },
  { kind: 'fade_white', label: 'Flash' },
  { kind: 'slide_left', label: 'Slide left' },
  { kind: 'slide_right', label: 'Slide right' },
  { kind: 'slide_up', label: 'Slide up' },
  { kind: 'slide_down', label: 'Slide down' },
  { kind: 'wipe_left', label: 'Wipe left' },
  { kind: 'wipe_right', label: 'Wipe right' },
  { kind: 'wipe_up', label: 'Wipe up' },
  { kind: 'wipe_down', label: 'Wipe down' },
  { kind: 'circle_open', label: 'Circle open' },
  { kind: 'circle_close', label: 'Circle close' },
  { kind: 'zoom_in', label: 'Zoom' },
]

export function EffectsPanel({ packs }: { packs: PacksState }) {
  const { api, clock, peaks, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [playingFx, setPlayingFx] = useState<string | null>(null)
  const playTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { installed, items, tags, uninstalled } = usePackFilter(packs, 'overlay', query, tag)

  useEffect(
    () => () => {
      if (playTimerRef.current) clearTimeout(playTimerRef.current)
    },
    [],
  )

  const clockSegId = useClockSegmentId(clock, doc.main)
  const selectedSegId =
    selection.find((s) => s.kind === 'segment')?.id ??
    selection.find((s) => s.kind === 'transition')?.segmentId
  const targetSeg =
    (selectedSegId ? doc.main.find((s) => s.id === selectedSegId) : undefined) ??
    doc.main.find((s) => s.id === clockSegId) ??
    doc.main[0]

  const { starts } = layoutMain(doc.main)
  const targetIdx = targetSeg ? doc.main.indexOf(targetSeg) : 0
  const targetStart = starts[targetIdx] ?? 0
  const activeTransition = targetSeg?.transition?.kind ?? 'none'

  const triggerZoomIn = () => {
    if (!targetSeg) return
    const segLen = segmentLen(targetSeg)
    const localAt = Math.min(
      Math.max(0, Math.round(clock.ms - targetStart)),
      Math.max(0, segLen - 200),
    )
    const dur = Math.min(1200, Math.max(100, segLen - localAt))
    apply((cur) =>
      addZoom(cur, targetSeg.id, {
        at: localAt,
        dur,
        in_dur: Math.min(300, Math.floor(dur / 3)),
        out_dur: Math.min(300, Math.floor(dur / 3)),
        scale: 1.3,
        cx: 0.5,
        cy: 0.5,
        ease: 'in_out',
      }),
    )
  }

  const triggerLoudestZooms = () => {
    if (!targetSeg) return
    apply((cur) => computeLoudestWordZooms(cur, targetSeg.id, peaks))
  }

  const addOverlayAsset = (
    packId: string,
    path: string,
    title: string,
    w?: number,
    h?: number,
    sprite?: { frames: number; cols: number; fps: number },
  ) => {
    let addedId: string | null = null
    const res = apply((cur) => {
      const out = addOverlayAt(cur, { kind: 'pack', ref: `${packId}/${path}` }, clock.ms, {
        w: w ?? 480,
        h: h ?? 480,
        sprite: sprite ?? null,
        hint: title,
      })
      addedId = out.addedId
      return out.res
    })
    if (res.ok && addedId) store.getState().select({ kind: 'overlay', id: addedId })
  }

  return (
    <section className="re-panel" data-panel="effects" aria-labelledby="re-h-effects">
      <header className="re-panel-head">
        <h2 id="re-h-effects">Effects</h2>
      </header>

      <div className="re-stack-actions">
        <Button
          variant="outline"
          icon={<MagnifyingGlassPlus size={17} aria-hidden="true" />}
          onClick={triggerZoomIn}
        >
          Zoom in
        </Button>
        <Button
          variant="outline"
          icon={<Sparkle size={17} aria-hidden="true" />}
          onClick={triggerLoudestZooms}
        >
          Zoom on loud words
        </Button>
      </div>

      <h3>Transitions</h3>
      <div className="re-grid2" role="group" aria-label="Transitions">
        {TRANSITIONS.map((t) => (
          <button
            key={t.kind}
            type="button"
            className="re-card re-fx"
            data-fx={t.kind}
            data-playing={playingFx === t.kind ? 'true' : undefined}
            aria-pressed={activeTransition === t.kind}
            onClick={() => {
              setPlayingFx(t.kind)
              if (playTimerRef.current) clearTimeout(playTimerRef.current)
              playTimerRef.current = setTimeout(() => setPlayingFx(null), 850)
              if (!targetSeg) return
              apply((cur) =>
                setTransition(
                  cur,
                  targetSeg.id,
                  t.kind === 'none' ? null : { kind: t.kind, dur: 400 },
                ),
              )
            }}
          >
            <span className={cx('re-fxm', t.kind === 'none' && 're-fxm-none')} aria-hidden="true">
              <i />
            </span>
            <span className="re-nm">{t.label}</span>
          </button>
        ))}
      </div>

      <h3>Overlays</h3>
      {packs.loading && packs.packs.length === 0 ? (
        <PacksLoading />
      ) : packs.error && packs.packs.length === 0 ? (
        <PacksError error={packs.error} onRetry={packs.reload} />
      ) : (
        <>
          {installed.length > 0 && (
            <PackSearchBar
              query={query}
              onQuery={setQuery}
              tags={tags}
              activeTag={tag}
              onTag={setTag}
              placeholder="Search overlays"
            />
          )}

          {items.length > 0 ? (
            <div className="re-grid2" role="list" aria-label="Overlays">
              {items.map(({ packId, asset }) => (
                <button
                  key={`${packId}/${asset.path}`}
                  type="button"
                  role="listitem"
                  draggable
                  className="re-card re-asset-card"
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy'
                    e.dataTransfer.setData(
                      'application/x-ferrocast-reel-asset',
                      JSON.stringify({
                        kind: 'overlay',
                        refKind: 'pack',
                        ref: `${packId}/${asset.path}`,
                        w: asset.w ?? 480,
                        h: asset.h ?? 480,
                        sprite: asset.sprite ?? null,
                        hint: asset.title,
                      }),
                    )
                  }}
                  onClick={() =>
                    addOverlayAsset(packId, asset.path, asset.title, asset.w, asset.h, asset.sprite)
                  }
                >
                  <span className="re-sticker-thumb" aria-hidden="true">
                    <img src={api.packUrl(packId, asset.path)} alt="" loading="lazy" />
                  </span>
                  <span className="re-nm">{asset.title}</span>
                </button>
              ))}
            </div>
          ) : installed.length > 0 ? (
            <p className="re-empty-msg">No matching overlays</p>
          ) : null}

          {uninstalled.length > 0 && (
            <div className="re-pack-list">
              {uninstalled.map((p) => (
                <PackInstallRow key={p.id} pack={p} kind="overlay" packs={packs} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
