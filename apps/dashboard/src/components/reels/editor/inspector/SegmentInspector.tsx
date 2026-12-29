import { Copy, Crop as CropIcon, Crosshair, Plus, Trash } from '@phosphor-icons/react'
import type { Colour, Ease, PackView, ReelDoc, Segment } from '@ferrocast/api'
import { layoutMain, segmentLen } from '@ferrocast/api'
import { Button, Segmented } from '@ferrocast/ui'
import {
  addZoom,
  deleteSegment,
  detachSegmentSound,
  duplicateSegment,
  removeZoom,
  setSegmentSpeed,
  setSegmentVolume,
  setTransition,
  updateZoom,
} from '../../core/ops'
import { MIN_TRANSITION_MS } from '../../core/validate'
import { useEditor } from '../context'
import {
  setPaneCrop,
  setPaneDst,
  setPaneRadius,
  setSegmentColour,
  setSegmentLayoutBack,
} from '../ops'
import {
  SPEED_PRESETS,
  coverCropForRect,
  dbToPercent,
  defaultPaneCrop,
  findCameraPaneIndexForSeg,
  formatDb,
  paneCropForZoom,
  paneSourceSize,
  paneZoomPercent,
  percentToDb,
} from '../panel-ops'
import { ColorControl } from '../ui/ColorControl'
import { InspectorSection } from '../ui/InspectorSection'
import { NumericScrub } from '../ui/NumericScrub'
import { TransitionPicker } from '../ui/TransitionPicker'
import {
  DEFAULT_COLOUR,
  EASE_OPTIONS,
  SegmentedRow,
  SwitchRow,
  formatMsShort,
  type ApplyFn,
} from './shared'

export function SegmentInspector({
  doc,
  segment,
  activePaneIdx,
  packs,
  cropMode,
  onToggleCropMode,
  onSelectPicture,
  pickingZoom,
  onStartPickZoomCenter,
  apply,
}: {
  doc: ReelDoc
  segment: Segment
  activePaneIdx: number
  packs: readonly PackView[]
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  onSelectPicture: (idx: number) => void
  pickingZoom?: { segmentId: string; zoomIndex: number } | null | undefined
  onStartPickZoomCenter?: ((segmentId: string, zoomIndex: number) => void) | undefined
  apply: ApplyFn
}) {
  const { clock, store, sizes } = useEditor()
  const segIndex = doc.main.findIndex((s) => s.id === segment.id)
  const prevSeg = segIndex > 0 ? doc.main[segIndex - 1] : null
  const segDur = segmentLen(segment)
  const clampedPicIdx = Math.min(
    Math.max(0, activePaneIdx),
    Math.max(0, segment.layout.panes.length - 1),
  )
  const pic = segment.layout.panes[clampedPicIdx]
  const colour = segment.colour ?? DEFAULT_COLOUR
  const dbVal = segment.volume <= 0 ? -60 : percentToDb(segment.volume)
  const maxCropX = pic ? Math.max(0, Math.round((1 - pic.crop.w) * 100)) : 100
  const maxCropY = pic ? Math.max(0, Math.round((1 - pic.crop.h) * 100)) : 100
  const picSize = pic ? paneSourceSize(doc, segment, pic, sizes) : { w: 1920, h: 1080 }
  const cropZoomPct = pic ? paneZoomPercent(pic, picSize) : 100
  const picIsCamera =
    (segment.cam !== null || !!segment.cam_area) &&
    clampedPicIdx === findCameraPaneIndexForSeg(segment)
  const picReset = pic ? defaultPaneCrop(doc, segment, pic, picIsCamera, sizes) : null
  const picCropped =
    !!pic &&
    !!picReset &&
    (['x', 'y', 'w', 'h'] as const).some(
      (k) => Math.abs(coverCropForRect(picSize, pic.dst, pic.crop)[k] - picReset[k]) > 0.01,
    )

  const installedLooks = packs.flatMap((p) =>
    p.state === 'installed' || p.state === 'update'
      ? p.assets.filter((a) => a.kind === 'look').map((a) => ({ packId: p.id, asset: a }))
      : [],
  )

  const addZoomAtPlayhead = () => {
    const { starts } = layoutMain(doc.main)
    const segStart = starts[segIndex] ?? 0
    const playhead = store.getPlayhead()
    const localAt = Math.min(Math.max(0, playhead - segStart), Math.max(0, segDur - 800))
    const dur = Math.min(1400, Math.max(300, segDur - localAt))
    const inDur = Math.min(300, Math.floor(dur / 3))
    apply((d) =>
      addZoom(d, segment.id, {
        at: Math.round(localAt),
        dur: Math.round(dur),
        in_dur: inDur,
        out_dur: inDur,
        scale: 1.35,
        cx: 0.5,
        cy: 0.5,
        ease: 'in_out',
      }),
    )
  }

  const updateColour = (patch: Partial<Colour>, allParts = false) => {
    apply((d) => setSegmentColour(d, segment.id, { ...colour, ...patch }, allParts))
  }

  return (
    <div className="re-ins-stack">
      <InspectorSection
        id="clip.playback"
        title="Speed & audio"
        dirty={segment.speed !== 1 || segment.volume !== 100}
        onReset={() =>
          apply((d) => {
            const sp = setSegmentSpeed(d, segment.id, 1)
            if (!sp.ok) return sp
            return setSegmentVolume(sp.doc, segment.id, 100)
          })
        }
      >
        <div className="re-pill-row" role="group" aria-label="Speed presets">
          {SPEED_PRESETS.filter((p) => [0.25, 0.5, 1, 1.5, 2, 4].includes(p)).map((p) => (
            <button
              key={p}
              type="button"
              className="re-pill-btn"
              aria-pressed={Math.abs(segment.speed - p) < 0.01}
              onClick={() => apply((d) => setSegmentSpeed(d, segment.id, p))}
            >
              {p}x
            </button>
          ))}
        </div>
        <NumericScrub
          label="Speed"
          min={0.25}
          max={4}
          step={0.05}
          bigStep={0.25}
          decimals={2}
          unit="x"
          defaultValue={1}
          value={segment.speed}
          dragLabel="Clip speed"
          onChange={(speed) => apply((d) => setSegmentSpeed(d, segment.id, speed))}
        />
        <SwitchRow
          label="Mute"
          ariaLabel="Mute clip audio"
          checked={segment.volume <= 0 || Boolean(segment.detached)}
          disabled={Boolean(segment.detached)}
          onChange={(muted) => apply((d) => setSegmentVolume(d, segment.id, muted ? 0 : 100))}
        />
        <NumericScrub
          label="Volume"
          min={-60}
          max={6}
          step={0.5}
          bigStep={3}
          decimals={1}
          unit="dB"
          defaultValue={0}
          disabled={Boolean(segment.detached)}
          value={dbVal}
          displayOverride={segment.detached ? 'Detached' : formatDb(segment.volume)}
          dragLabel="Clip volume"
          onChange={(db) => apply((d) => setSegmentVolume(d, segment.id, dbToPercent(db)))}
        />
        {!segment.detached && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => apply((d) => detachSegmentSound(d, segment.id))}
          >
            Detach sound
          </Button>
        )}
      </InspectorSection>

      {pic && (
        <InspectorSection
          id="clip.picture"
          title="Picture & crop"
          dirty={pic.radius > 0 || picCropped}
          onReset={() =>
            apply((d) => {
              const res = setPaneCrop(d, segment.id, clampedPicIdx, picReset!)
              if (!res.ok) return res
              return setPaneRadius(res.doc, segment.id, clampedPicIdx, 0)
            })
          }
        >
          {segment.layout.panes.length > 1 && (
            <Segmented
              label="Picture layer"
              size="sm"
              even
              value={String(clampedPicIdx)}
              options={segment.layout.panes.map((_, i) => ({
                value: String(i),
                label: `Picture ${i + 1}`,
              }))}
              onChange={(v) => onSelectPicture(Number(v))}
            />
          )}
          <Button
            variant={cropMode ? 'secondary' : 'outline'}
            size="sm"
            icon={<CropIcon size={14} />}
            aria-pressed={cropMode}
            onClick={() => onToggleCropMode(!cropMode)}
          >
            {cropMode ? 'Done cropping' : 'Crop picture'}
          </Button>
          <NumericScrub
            label="Corner radius"
            min={0}
            max={400}
            step={2}
            bigStep={20}
            unit="px"
            defaultValue={0}
            value={pic.radius}
            dragLabel="Corner radius"
            onChange={(radius) =>
              apply((d) => setPaneDst(d, segment.id, clampedPicIdx, pic.dst, radius))
            }
          />
          <NumericScrub
            label="Picture size"
            min={80}
            max={doc.canvas.w * 2}
            step={4}
            bigStep={40}
            unit="px"
            defaultValue={doc.canvas.w}
            value={pic.dst.w}
            dragLabel="Picture size"
            onChange={(w) => {
              const ratio = pic.dst.w > 0 ? pic.dst.h / pic.dst.w : 1
              apply((d) =>
                setPaneDst(d, segment.id, clampedPicIdx, {
                  ...pic.dst,
                  w,
                  h: Math.max(2, Math.round(w * ratio)),
                }),
              )
            }}
          />
          <NumericScrub
            label="Crop horizontal"
            min={0}
            max={Math.max(1, maxCropX)}
            step={1}
            bigStep={5}
            unit="%"
            defaultValue={0}
            value={Math.round(pic.crop.x * 100)}
            dragLabel="Crop horizontal"
            onChange={(pct) =>
              apply((d) =>
                setPaneCrop(d, segment.id, clampedPicIdx, {
                  ...pic.crop,
                  x: Math.min(Math.max(0, 1 - pic.crop.w), Math.max(0, pct / 100)),
                }),
              )
            }
          />
          <NumericScrub
            label="Crop vertical"
            min={0}
            max={Math.max(1, maxCropY)}
            step={1}
            bigStep={5}
            unit="%"
            defaultValue={0}
            value={Math.round(pic.crop.y * 100)}
            dragLabel="Crop vertical"
            onChange={(pct) =>
              apply((d) =>
                setPaneCrop(d, segment.id, clampedPicIdx, {
                  ...pic.crop,
                  y: Math.min(Math.max(0, 1 - pic.crop.h), Math.max(0, pct / 100)),
                }),
              )
            }
          />
          <NumericScrub
            label="Crop zoom"
            min={100}
            max={400}
            step={5}
            bigStep={20}
            unit="%"
            defaultValue={100}
            value={cropZoomPct}
            dragLabel="Crop zoom"
            onChange={(zPct) =>
              apply((d) =>
                setPaneCrop(d, segment.id, clampedPicIdx, paneCropForZoom(pic, picSize, zPct)),
              )
            }
          />
        </InspectorSection>
      )}

      <InspectorSection
        id="clip.background"
        title="Background"
        dirty={segment.layout.back.kind === 'color'}
        onReset={() => apply((d) => setSegmentLayoutBack(d, segment.id, { kind: 'blur' }))}
      >
        <SegmentedRow
          label="Fill"
          value={segment.layout.back.kind}
          options={[
            { value: 'blur', label: 'Blur' },
            { value: 'color', label: 'Colour' },
          ]}
          onChange={(kind) =>
            apply((d) =>
              setSegmentLayoutBack(
                d,
                segment.id,
                kind === 'blur'
                  ? { kind: 'blur' }
                  : {
                      kind: 'color',
                      color:
                        segment.layout.back.kind === 'color'
                          ? segment.layout.back.color
                          : '#0c1218',
                    },
              ),
            )
          }
        />
        {segment.layout.back.kind === 'color' && (
          <ColorControl
            label="Colour"
            value={segment.layout.back.color}
            defaultValue="#0c1218"
            onChange={(color) =>
              apply((d) => setSegmentLayoutBack(d, segment.id, { kind: 'color', color }))
            }
          />
        )}
      </InspectorSection>

      <InspectorSection
        id="clip.colour"
        title="Colour & look"
        dirty={segment.colour !== null}
        onReset={() => apply((d) => setSegmentColour(d, segment.id, null))}
      >
        {installedLooks.length > 0 && (
          <div className="re-pill-row" role="group" aria-label="Look filter">
            <button
              type="button"
              className="re-pill-btn"
              aria-pressed={!colour.look}
              onClick={() => updateColour({ look: null })}
            >
              None
            </button>
            {installedLooks.slice(0, 6).map(({ packId, asset }) => {
              const refStr = `${packId}/${asset.path}`
              const active = colour.look?.kind === 'pack' && colour.look.ref === refStr
              return (
                <button
                  key={refStr}
                  type="button"
                  className="re-pill-btn"
                  aria-pressed={active}
                  onClick={() => updateColour({ look: { kind: 'pack', ref: refStr } })}
                >
                  {asset.title}
                </button>
              )
            })}
          </div>
        )}
        {colour.look && (
          <NumericScrub
            label="Look amount"
            min={0}
            max={100}
            step={1}
            unit="%"
            defaultValue={70}
            value={colour.amount}
            dragLabel="Look strength"
            onChange={(amount) => updateColour({ amount })}
          />
        )}
        <NumericScrub
          label="Brightness"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.brightness}
          dragLabel="Brightness"
          onChange={(brightness) => updateColour({ brightness })}
        />
        <NumericScrub
          label="Contrast"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.contrast}
          dragLabel="Contrast"
          onChange={(contrast) => updateColour({ contrast })}
        />
        <NumericScrub
          label="Saturation"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.saturation}
          dragLabel="Saturation"
          onChange={(saturation) => updateColour({ saturation })}
        />
        <NumericScrub
          label="Warmth"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.warmth}
          dragLabel="Warmth"
          onChange={(warmth) => updateColour({ warmth })}
        />
        {doc.main.length > 1 && segment.colour && (
          <Button variant="outline" size="sm" onClick={() => updateColour({}, true)}>
            Apply look to all
          </Button>
        )}
      </InspectorSection>

      <InspectorSection
        id="clip.zooms"
        title="Zooms"
        badge={segment.zooms.length > 0 ? String(segment.zooms.length) : undefined}
      >
        <Button variant="outline" size="sm" icon={<Plus size={14} />} onClick={addZoomAtPlayhead}>
          Add zoom
        </Button>
        {segment.zooms.map((z, zi) => {
          const isPicking = pickingZoom?.segmentId === segment.id && pickingZoom.zoomIndex === zi
          const segStart = layoutMain(doc.main).starts[segIndex] ?? 0
          return (
            <div key={zi} className="re-sec-subcard">
              <div className="re-ins-subhead">
                <button
                  type="button"
                  className="re-kf-time"
                  onClick={() => clock.seek(segStart + z.at)}
                >
                  Zoom {zi + 1} · {formatMsShort(z.at)}
                </button>
                <div className="re-head-actions">
                  {onStartPickZoomCenter && (
                    <button
                      type="button"
                      className="re-mini-reset"
                      aria-label={`Set zoom ${zi + 1} centre on picture`}
                      aria-pressed={isPicking}
                      title="Set centre on picture"
                      onClick={() => onStartPickZoomCenter(segment.id, zi)}
                    >
                      <Crosshair size={13} aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="re-mini-reset"
                    aria-label={`Delete zoom ${zi + 1}`}
                    onClick={() => apply((d) => removeZoom(d, segment.id, zi))}
                  >
                    <Trash size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <NumericScrub
                label="Strength"
                min={105}
                max={400}
                step={5}
                unit="%"
                defaultValue={130}
                value={Math.round(z.scale * 100)}
                dragLabel="Zoom strength"
                onChange={(pct) =>
                  apply((d) => updateZoom(d, segment.id, zi, { scale: pct / 100 }))
                }
              />
              <div className="re-pair-grid">
                <NumericScrub
                  compact
                  showSlider={false}
                  label="At"
                  min={0}
                  max={Math.max(0, segDur - z.dur)}
                  step={50}
                  unit="ms"
                  value={z.at}
                  onChange={(at) => apply((d) => updateZoom(d, segment.id, zi, { at }))}
                />
                <NumericScrub
                  compact
                  showSlider={false}
                  label="Len"
                  min={200}
                  max={Math.max(200, segDur - z.at)}
                  step={50}
                  unit="ms"
                  value={z.dur}
                  onChange={(dur) => apply((d) => updateZoom(d, segment.id, zi, { dur }))}
                />
              </div>
              <SegmentedRow
                label="Ease"
                value={z.ease}
                options={EASE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                onChange={(ease) =>
                  apply((d) => updateZoom(d, segment.id, zi, { ease: ease as Ease }))
                }
              />
            </div>
          )
        })}
      </InspectorSection>

      {prevSeg && (
        <InspectorSection
          id="clip.transition"
          title="Transition in"
          dirty={segment.transition !== null}
          onReset={() => apply((d) => setTransition(d, segment.id, null))}
        >
          <TransitionPicker
            label="Transition in"
            value={segment.transition}
            room={Math.max(
              MIN_TRANSITION_MS,
              Math.floor(Math.min(segmentLen(prevSeg), segDur) / 2),
            )}
            onChange={(next) => apply((d) => setTransition(d, segment.id, next))}
          />
        </InspectorSection>
      )}

      <div className="re-ins-footer re-row-actions">
        <Button
          variant="outline"
          size="sm"
          icon={<Copy size={14} />}
          onClick={() => apply((d) => duplicateSegment(d, segment.id))}
        >
          Duplicate
        </Button>
        <Button
          variant="danger-ghost"
          size="sm"
          icon={<Trash size={14} />}
          onClick={() => apply((d) => deleteSegment(d, segment.id))}
        >
          Delete clip
        </Button>
      </div>
    </div>
  )
}
