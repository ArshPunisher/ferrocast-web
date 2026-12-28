import { Crop as CropIcon, SlidersHorizontal, Trash, X } from '@phosphor-icons/react'
import type { Colour, Ease, ReelTextAnim, Segment, TransitionKind } from '@ferrocast/api'
import { Button, IconButton, Input, Segmented, Select, Switch, Textarea } from '@ferrocast/ui'
import {
  deleteAudio,
  deleteCaptionWords,
  deleteOverlay,
  deleteSegment,
  deleteText,
  editCaptionWordText,
  removeZoom,
  setSegmentSpeed,
  setSegmentVolume,
  setTransition,
  updateZoom,
} from '../core/ops'
import { segmentLen } from '@ferrocast/api'
import { MIN_TRANSITION_MS } from '../core/validate'
import { useEditor } from './context'
import {
  setAudioProps,
  setCanvasShape,
  setCaptionsOn,
  setCaptionsProps,
  setOverlayProps,
  setPaneCrop,
  setPaneDst,
  setReelLoudness,
  setSegmentColour,
  setTextProps,
} from './ops'
import { RangeSlider } from './range-slider'
import type { StageFocus } from './stage-handles'
import { useApply, useDocSelector, useReelSelector } from './use-store'

const TRANSITION_OPTIONS: { value: string; label: string }[] = [
  { value: 'none', label: 'Cut' },
  { value: 'fade', label: 'Fade' },
  { value: 'fade_black', label: 'Fade black' },
  { value: 'fade_white', label: 'Fade white' },
  { value: 'slide_left', label: 'Slide left' },
  { value: 'slide_right', label: 'Slide right' },
  { value: 'slide_up', label: 'Slide up' },
  { value: 'slide_down', label: 'Slide down' },
  { value: 'wipe_left', label: 'Wipe left' },
  { value: 'wipe_right', label: 'Wipe right' },
  { value: 'wipe_up', label: 'Wipe up' },
  { value: 'wipe_down', label: 'Wipe down' },
  { value: 'circle_open', label: 'Circle open' },
]

const EASE_OPTIONS: { value: Ease; label: string }[] = [
  { value: 'in_out', label: 'Smooth' },
  { value: 'out', label: 'Ease out' },
  { value: 'linear', label: 'Linear' },
  { value: 'hold', label: 'Hold' },
]

const ENTER_OPTIONS: { value: ReelTextAnim; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'pop', label: 'Pop' },
  { value: 'fade', label: 'Fade' },
  { value: 'rise', label: 'Rise' },
  { value: 'drop', label: 'Drop' },
  { value: 'slide_left', label: 'Slide left' },
  { value: 'slide_right', label: 'Slide right' },
]

const EXIT_OPTIONS: { value: ReelTextAnim; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'rise', label: 'Rise' },
  { value: 'drop', label: 'Drop' },
  { value: 'slide_left', label: 'Slide left' },
  { value: 'slide_right', label: 'Slide right' },
]

const DEFAULT_COLOUR: Colour = {
  look: null,
  amount: 70,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
}

export function Inspector({
  stageFocus,
  onStageFocus,
  cropMode,
  onToggleCropMode,
  onClose,
  onOpenCaptions,
  compact = false,
}: {
  stageFocus: StageFocus
  onStageFocus: (focus: StageFocus) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
  onClose?: () => void
  onOpenCaptions?: () => void
  compact?: boolean
}) {
  const { store, sizes } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const primary = selection[0] ?? null
  const activePaneIdx =
    stageFocus?.kind === 'pane' &&
    primary?.kind === 'segment' &&
    stageFocus.segmentId === primary.id
      ? stageFocus.paneIndex
      : 0

  const headerTitle = (() => {
    if (selection.length > 1) return `${selection.length} selected`
    if (primary?.kind === 'segment') return 'Clip'
    if (primary?.kind === 'overlay') return 'Overlay'
    if (primary?.kind === 'audio') return 'Sound'
    if (primary?.kind === 'text') return 'Text'
    if (primary?.kind === 'transition') return 'Transition'
    if (primary?.kind === 'zoom') return 'Zoom'
    if (primary?.kind === 'word') return 'Word'
    if (stageFocus?.kind === 'captions') return 'Captions'
    return 'Reel'
  })()

  return (
    <aside
      className={compact ? 're-inspector re-inspector-drawer' : 're-inspector'}
      aria-label="Inspector"
      data-inspector
    >
      <header className="re-ins-head">
        <span className="re-ins-title">
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>{headerTitle}</span>
        </span>
        {onClose && (
          <IconButton size="sm" variant="ghost" label="Close inspector" onClick={onClose}>
            <X size={15} />
          </IconButton>
        )}
      </header>

      <div className="re-ins-body">
        {selection.length > 1 && (
          <div className="re-ins-empty">
            <p className="re-empty-label">{selection.length} items selected</p>
            <div className="re-row-actions">
              <Button variant="outline" size="sm" onClick={() => store.getState().clearSelection()}>
                Clear
              </Button>
            </div>
          </div>
        )}

        {selection.length <= 1 && !primary && stageFocus?.kind === 'captions' && doc.captions && (
          <div className="re-ins-stack">
            <div className="re-field">
              <span className="re-label">Size</span>
              <RangeSlider
                label="Caption size"
                min={36}
                max={220}
                step={2}
                value={doc.captions.style.size}
                unit="px"
                onChange={(size) => apply((d) => setCaptionsProps(d, { style: { size } }))}
              />
            </div>
            <div className="re-field">
              <span className="re-label">Vertical position</span>
              <RangeSlider
                label="Caption Y"
                min={Math.round(doc.canvas.h * 0.08)}
                max={Math.round(doc.canvas.h * 0.92)}
                step={4}
                value={doc.captions.y}
                unit="px"
                onChange={(y) => apply((d) => setCaptionsProps(d, { y }))}
              />
            </div>
            {onOpenCaptions && (
              <Button variant="outline" size="sm" onClick={onOpenCaptions}>
                Captions panel
              </Button>
            )}
          </div>
        )}

        {selection.length <= 1 &&
          !primary &&
          stageFocus?.kind !== 'captions' &&
          (() => {
            const shape =
              doc.canvas.w === doc.canvas.h
                ? '1:1'
                : doc.canvas.w > doc.canvas.h
                  ? '16:9'
                  : doc.canvas.h === 1350
                    ? '4:5'
                    : '9:16'
            return (
              <div className="re-ins-stack" data-reel-settings>
                <div className="re-check-row">
                  <span className="re-label">Captions</span>
                  <Switch
                    checked={!!doc.captions?.on}
                    hideLabel
                    label="Captions on"
                    onChange={(on) => apply((d) => setCaptionsOn(d, on))}
                  />
                </div>

                <div className="re-check-row">
                  <span className="re-label">Even loudness</span>
                  <Switch
                    checked={doc.loudness}
                    hideLabel
                    label="Even loudness"
                    onChange={(on) => apply((d) => setReelLoudness(d, on))}
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Shape</span>
                  <Segmented<'9:16' | '1:1' | '16:9' | '4:5'>
                    label="Shape"
                    size="sm"
                    value={shape}
                    onChange={(v) => {
                      const next =
                        v === '1:1'
                          ? [1080, 1080]
                          : v === '16:9'
                            ? [1920, 1080]
                            : v === '4:5'
                              ? [1080, 1350]
                              : [1080, 1920]
                      apply((d) => setCanvasShape(d, next[0]!, next[1]!, d.canvas.fps, sizes))
                    }}
                    options={[
                      { value: '9:16', label: '9:16' },
                      { value: '1:1', label: '1:1' },
                      { value: '16:9', label: '16:9' },
                      { value: '4:5', label: '4:5' },
                    ]}
                  />
                </div>
              </div>
            )
          })()}

        {selection.length === 1 && primary?.kind === 'segment' && (
          <SegmentInspector
            segment={doc.main.find((s) => s.id === primary.id) ?? null}
            segmentIndex={doc.main.findIndex((s) => s.id === primary.id)}
            prevSegment={(() => {
              const i = doc.main.findIndex((s) => s.id === primary.id)
              return i > 0 ? doc.main[i - 1]! : null
            })()}
            activePaneIdx={activePaneIdx}
            onSelectPane={(idx) =>
              onStageFocus({ kind: 'pane', segmentId: primary.id, paneIndex: idx })
            }
            cropMode={cropMode}
            onToggleCropMode={onToggleCropMode}
          />
        )}

        {selection.length === 1 &&
          primary?.kind === 'overlay' &&
          (() => {
            const item = doc.overlays.find((o) => o.id === primary.id)
            if (!item) return null
            return (
              <div className="re-ins-stack">
                <div className="re-field">
                  <span className="re-label">Size</span>
                  <RangeSlider
                    label="Overlay size"
                    min={15}
                    max={400}
                    step={1}
                    value={Math.round(item.place.scale * 100)}
                    unit="%"
                    onChange={(pct) =>
                      apply((d) =>
                        setOverlayProps(d, item.id, {
                          place: { scale: Math.max(0.1, pct / 100) },
                        }),
                      )
                    }
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Turn</span>
                  <RangeSlider
                    label="Overlay rotation"
                    min={-180}
                    max={180}
                    step={1}
                    value={Math.round(item.place.rotation)}
                    unit="°"
                    onChange={(rotation) =>
                      apply((d) => setOverlayProps(d, item.id, { place: { rotation } }))
                    }
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Opacity</span>
                  <RangeSlider
                    label="Overlay opacity"
                    min={0}
                    max={100}
                    step={1}
                    value={item.opacity}
                    unit="%"
                    onChange={(opacity) => apply((d) => setOverlayProps(d, item.id, { opacity }))}
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Fade in</span>
                  <RangeSlider
                    label="Overlay fade in"
                    min={0}
                    max={Math.min(2000, item.dur)}
                    step={20}
                    value={item.fade_in}
                    unit="ms"
                    onChange={(fade_in) => apply((d) => setOverlayProps(d, item.id, { fade_in }))}
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Fade out</span>
                  <RangeSlider
                    label="Overlay fade out"
                    min={0}
                    max={Math.min(2000, item.dur)}
                    step={20}
                    value={item.fade_out}
                    unit="ms"
                    onChange={(fade_out) => apply((d) => setOverlayProps(d, item.id, { fade_out }))}
                  />
                </div>

                <div className="re-ins-footer">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash size={14} />}
                    onClick={() => apply((d) => deleteOverlay(d, item.id))}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )
          })()}

        {selection.length === 1 &&
          primary?.kind === 'audio' &&
          (() => {
            const item = doc.audio.find((a) => a.id === primary.id)
            if (!item) return null
            return (
              <div className="re-ins-stack">
                <div className="re-field">
                  <span className="re-label">Volume</span>
                  <RangeSlider
                    label="Sound volume"
                    min={0}
                    max={200}
                    step={1}
                    value={item.volume}
                    unit="%"
                    onChange={(volume) => apply((d) => setAudioProps(d, item.id, { volume }))}
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Fade in</span>
                  <RangeSlider
                    label="Sound fade in"
                    min={0}
                    max={Math.min(4000, item.dur)}
                    step={50}
                    value={item.fade_in}
                    unit="ms"
                    onChange={(fade_in) => apply((d) => setAudioProps(d, item.id, { fade_in }))}
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Fade out</span>
                  <RangeSlider
                    label="Sound fade out"
                    min={0}
                    max={Math.min(4000, item.dur)}
                    step={50}
                    value={item.fade_out}
                    unit="ms"
                    onChange={(fade_out) => apply((d) => setAudioProps(d, item.id, { fade_out }))}
                  />
                </div>

                <div className="re-check-row">
                  <span className="re-label">Duck under speech</span>
                  <Switch
                    checked={item.duck}
                    hideLabel
                    label="Duck under speech"
                    onChange={(duck) => apply((d) => setAudioProps(d, item.id, { duck }))}
                  />
                </div>

                <div className="re-check-row">
                  <span className="re-label">Loop</span>
                  <Switch
                    checked={item.loop}
                    hideLabel
                    label="Loop sound"
                    onChange={(loop) => apply((d) => setAudioProps(d, item.id, { loop }))}
                  />
                </div>

                <div className="re-ins-footer">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash size={14} />}
                    onClick={() => apply((d) => deleteAudio(d, item.id))}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )
          })()}

        {selection.length === 1 &&
          primary?.kind === 'text' &&
          (() => {
            const item = doc.texts.find((t) => t.id === primary.id)
            if (!item) return null
            return (
              <div className="re-ins-stack">
                <label className="re-field">
                  <span className="re-label">Text</span>
                  <Textarea
                    value={item.text}
                    rows={2}
                    aria-label="Text content"
                    onChange={(e) =>
                      apply((d) => setTextProps(d, item.id, { text: e.target.value }))
                    }
                  />
                </label>

                <div className="re-field">
                  <span className="re-label">Size</span>
                  <RangeSlider
                    label="Text size"
                    min={24}
                    max={280}
                    step={2}
                    value={item.style.size}
                    unit="px"
                    onChange={(size) => apply((d) => setTextProps(d, item.id, { style: { size } }))}
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Turn</span>
                  <RangeSlider
                    label="Text rotation"
                    min={-180}
                    max={180}
                    step={1}
                    value={Math.round(item.place.rotation)}
                    unit="°"
                    onChange={(rotation) =>
                      apply((d) => setTextProps(d, item.id, { place: { rotation } }))
                    }
                  />
                </div>

                <div className="re-field">
                  <span className="re-label">Align</span>
                  <Segmented<'left' | 'center' | 'right'>
                    label="Text align"
                    size="sm"
                    value={item.align}
                    onChange={(align) => apply((d) => setTextProps(d, item.id, { align }))}
                    options={[
                      { value: 'left', label: 'Left' },
                      { value: 'center', label: 'Center' },
                      { value: 'right', label: 'Right' },
                    ]}
                  />
                </div>

                <div className="re-field-grid">
                  <label className="re-field">
                    <span className="re-label">In</span>
                    <Select
                      aria-label="Text in animation"
                      className="re-select-compact"
                      value={item.enter}
                      onChange={(e) => {
                        const enter = e.target.value as ReelTextAnim
                        apply((d) =>
                          setTextProps(d, item.id, {
                            enter,
                            ...(enter === 'none'
                              ? { enter_dur: 0 }
                              : item.enter_dur === 0
                                ? { enter_dur: Math.min(item.dur, 240) }
                                : {}),
                          }),
                        )
                      }}
                    >
                      {ENTER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="re-field">
                    <span className="re-label">Out</span>
                    <Select
                      aria-label="Text out animation"
                      className="re-select-compact"
                      value={item.exit}
                      onChange={(e) => {
                        const exit = e.target.value as ReelTextAnim
                        apply((d) =>
                          setTextProps(d, item.id, {
                            exit,
                            ...(exit === 'none'
                              ? { exit_dur: 0 }
                              : item.exit_dur === 0
                                ? { exit_dur: Math.min(item.dur, 240) }
                                : {}),
                          }),
                        )
                      }}
                    >
                      {EXIT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>

                <div className="re-ins-footer">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash size={14} />}
                    onClick={() => apply((d) => deleteText(d, item.id))}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )
          })()}

        {selection.length === 1 &&
          primary?.kind === 'transition' &&
          (() => {
            const idx = doc.main.findIndex((s) => s.id === primary.segmentId)
            const seg = idx >= 0 ? doc.main[idx]! : null
            const prev = idx > 0 ? doc.main[idx - 1]! : null
            if (!seg || !prev) return null
            const maxDur = Math.max(
              MIN_TRANSITION_MS,
              Math.floor(Math.min(segmentLen(prev), segmentLen(seg)) / 2),
            )
            const tr = seg.transition
            return (
              <div className="re-ins-stack">
                <label className="re-field">
                  <span className="re-label">Style</span>
                  <Select
                    aria-label="Transition style"
                    className="re-select-compact"
                    value={tr?.kind ?? 'none'}
                    onChange={(e) => {
                      const v = e.target.value
                      apply((d) =>
                        setTransition(
                          d,
                          seg.id,
                          v === 'none'
                            ? null
                            : {
                                kind: v as TransitionKind,
                                dur: Math.min(maxDur, tr?.dur ?? 300),
                              },
                        ),
                      )
                    }}
                  >
                    {TRANSITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </label>
                {tr && (
                  <div className="re-field">
                    <span className="re-label">Duration</span>
                    <RangeSlider
                      label="Transition duration"
                      min={MIN_TRANSITION_MS}
                      max={maxDur}
                      step={20}
                      value={tr.dur}
                      unit="ms"
                      onChange={(dur) =>
                        apply((d) => setTransition(d, seg.id, { kind: tr.kind, dur }))
                      }
                    />
                  </div>
                )}
                {tr && (
                  <div className="re-ins-footer">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash size={14} />}
                      onClick={() => apply((d) => setTransition(d, seg.id, null))}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            )
          })()}

        {selection.length === 1 &&
          primary?.kind === 'zoom' &&
          (() => {
            const seg = doc.main.find((s) => s.id === primary.segmentId)
            const zoom = seg?.zooms[primary.index]
            if (!seg || !zoom) return null
            return (
              <div className="re-ins-stack">
                <div className="re-field">
                  <span className="re-label">Scale</span>
                  <RangeSlider
                    label="Zoom scale"
                    min={1}
                    max={5}
                    step={0.05}
                    value={zoom.scale}
                    unit="x"
                    onChange={(scale) =>
                      apply((d) => updateZoom(d, seg.id, primary.index, { scale }))
                    }
                  />
                </div>
                <div className="re-field">
                  <span className="re-label">Center X</span>
                  <RangeSlider
                    label="Zoom center X"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(zoom.cx * 100)}
                    unit="%"
                    onChange={(pct) =>
                      apply((d) => updateZoom(d, seg.id, primary.index, { cx: pct / 100 }))
                    }
                  />
                </div>
                <div className="re-field">
                  <span className="re-label">Center Y</span>
                  <RangeSlider
                    label="Zoom center Y"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(zoom.cy * 100)}
                    unit="%"
                    onChange={(pct) =>
                      apply((d) => updateZoom(d, seg.id, primary.index, { cy: pct / 100 }))
                    }
                  />
                </div>
                <label className="re-field">
                  <span className="re-label">Ease</span>
                  <Select
                    aria-label="Zoom ease"
                    className="re-select-compact"
                    value={zoom.ease}
                    onChange={(e) =>
                      apply((d) =>
                        updateZoom(d, seg.id, primary.index, {
                          ease: e.target.value as Ease,
                        }),
                      )
                    }
                  >
                    {EASE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <div className="re-ins-footer">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash size={14} />}
                    onClick={() => apply((d) => removeZoom(d, seg.id, primary.index))}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )
          })()}

        {selection.length === 1 &&
          primary?.kind === 'word' &&
          (() => {
            const word = doc.captions?.words[primary.index]
            if (!word) return null
            return (
              <div className="re-ins-stack">
                <label className="re-field">
                  <span className="re-label">Word</span>
                  <Input
                    value={word.text}
                    aria-label="Caption word"
                    onChange={(e) =>
                      apply((d) => editCaptionWordText(d, primary.index, e.target.value))
                    }
                  />
                </label>
                <div className="re-row-actions">
                  {onOpenCaptions && (
                    <Button variant="outline" size="sm" onClick={onOpenCaptions}>
                      Captions
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash size={14} />}
                    onClick={() =>
                      apply((d) => deleteCaptionWords(d, [primary.index], { cutVideo: true }))
                    }
                  >
                    Cut word
                  </Button>
                </div>
              </div>
            )
          })()}
      </div>
    </aside>
  )
}

function SegmentInspector({
  segment,
  segmentIndex,
  prevSegment,
  activePaneIdx,
  onSelectPane,
  cropMode,
  onToggleCropMode,
}: {
  segment: Segment | null
  segmentIndex: number
  prevSegment: Segment | null
  activePaneIdx: number
  onSelectPane: (idx: number) => void
  cropMode: boolean
  onToggleCropMode: (on: boolean) => void
}) {
  const doc = useDocSelector((d) => d)
  const apply = useApply()
  if (!segment) return null

  const clampedPaneIdx = Math.min(activePaneIdx, Math.max(0, segment.layout.panes.length - 1))
  const pane = segment.layout.panes[clampedPaneIdx]
  const colour = segment.colour ?? DEFAULT_COLOUR
  const segLen = segmentLen(segment)
  const maxTransDur = prevSegment
    ? Math.max(MIN_TRANSITION_MS, Math.floor(Math.min(segmentLen(prevSegment), segLen) / 2))
    : 0
  const cropMaxX = pane ? Math.max(0, Math.round((1 - pane.crop.w) * 100)) : 0
  const cropMaxY = pane ? Math.max(0, Math.round((1 - pane.crop.h) * 100)) : 0

  return (
    <div className="re-ins-stack">
      <section className="re-ins-group" aria-label="Playback">
        <div className="re-field">
          <span className="re-label">Speed</span>
          <RangeSlider
            label="Clip speed"
            min={0.25}
            max={4}
            step={0.05}
            value={segment.speed}
            unit="x"
            onChange={(speed) => apply((d) => setSegmentSpeed(d, segment.id, speed))}
          />
        </div>
        <div className="re-field">
          <span className="re-label">Volume</span>
          <RangeSlider
            label="Clip volume"
            min={0}
            max={200}
            step={1}
            value={segment.volume}
            unit="%"
            onChange={(volume) => apply((d) => setSegmentVolume(d, segment.id, volume))}
          />
        </div>
      </section>

      {segmentIndex > 0 && prevSegment && (
        <section className="re-ins-group" aria-label="Fades">
          <label className="re-field">
            <span className="re-label">Transition</span>
            <Select
              aria-label="Clip transition"
              className="re-select-compact"
              value={segment.transition?.kind ?? 'none'}
              onChange={(e) => {
                const v = e.target.value
                apply((d) =>
                  setTransition(
                    d,
                    segment.id,
                    v === 'none'
                      ? null
                      : {
                          kind: v as TransitionKind,
                          dur: Math.min(maxTransDur, segment.transition?.dur ?? 300),
                        },
                  ),
                )
              }}
            >
              {TRANSITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </label>
          {segment.transition && (
            <div className="re-field">
              <span className="re-label">Duration</span>
              <RangeSlider
                label="Transition duration"
                min={MIN_TRANSITION_MS}
                max={maxTransDur}
                step={20}
                value={segment.transition.dur}
                unit="ms"
                onChange={(dur) =>
                  apply((d) =>
                    setTransition(d, segment.id, {
                      kind: segment.transition!.kind,
                      dur,
                    }),
                  )
                }
              />
            </div>
          )}
        </section>
      )}

      <section className="re-ins-group" aria-label="Picture">
        <div className="re-ins-subhead">
          <span className="re-label">Picture</span>
          <Button
            variant={cropMode ? 'primary' : 'ghost'}
            size="xs"
            icon={<CropIcon size={13} />}
            aria-pressed={cropMode}
            onClick={() => onToggleCropMode(!cropMode)}
          >
            {cropMode ? 'Done' : 'Crop picture'}
          </Button>
        </div>

        {segment.layout.panes.length > 1 && (
          <Segmented<string>
            label="Picture"
            size="sm"
            value={String(clampedPaneIdx)}
            onChange={(v) => onSelectPane(Number(v))}
            options={segment.layout.panes.map((p, idx) => ({
              value: String(idx),
              label: p.from === 'cam' ? 'Cam' : `Picture ${idx + 1}`,
            }))}
          />
        )}

        {pane && (
          <>
            {cropMaxX > 0 && (
              <div className="re-field">
                <span className="re-label">Crop X</span>
                <RangeSlider
                  label="Crop horizontal"
                  min={0}
                  max={cropMaxX}
                  step={1}
                  value={Math.round(pane.crop.x * 100)}
                  unit="%"
                  onChange={(pct) =>
                    apply((d) =>
                      setPaneCrop(d, segment.id, clampedPaneIdx, { ...pane.crop, x: pct / 100 }),
                    )
                  }
                />
              </div>
            )}

            {cropMaxY > 0 && (
              <div className="re-field">
                <span className="re-label">Crop Y</span>
                <RangeSlider
                  label="Crop vertical"
                  min={0}
                  max={cropMaxY}
                  step={1}
                  value={Math.round(pane.crop.y * 100)}
                  unit="%"
                  onChange={(pct) =>
                    apply((d) =>
                      setPaneCrop(d, segment.id, clampedPaneIdx, { ...pane.crop, y: pct / 100 }),
                    )
                  }
                />
              </div>
            )}

            <div className="re-field">
              <span className="re-label">Corners</span>
              <RangeSlider
                label="Corner radius"
                min={0}
                max={160}
                step={2}
                value={pane.radius}
                unit="px"
                onChange={(radius) =>
                  apply((d) => setPaneDst(d, segment.id, clampedPaneIdx, pane.dst, radius))
                }
              />
            </div>

            <div className="re-field">
              <span className="re-label">Size</span>
              <RangeSlider
                label="Picture size"
                min={80}
                max={doc.canvas.w * 2}
                step={4}
                value={pane.dst.w}
                unit="px"
                onChange={(w) => {
                  const ratio = pane.dst.w > 0 ? pane.dst.h / pane.dst.w : 1
                  apply((d) =>
                    setPaneDst(d, segment.id, clampedPaneIdx, {
                      ...pane.dst,
                      w,
                      h: Math.max(2, Math.round(w * ratio)),
                    }),
                  )
                }}
              />
            </div>
          </>
        )}
      </section>

      <section className="re-ins-group" aria-label="Colour">
        <div className="re-ins-subhead">
          <span className="re-label">Colour</span>
          {segment.colour && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => apply((d) => setSegmentColour(d, segment.id, null))}
            >
              Reset
            </Button>
          )}
        </div>
        {colour.look && (
          <div className="re-field">
            <span className="re-label">Look strength</span>
            <RangeSlider
              label="Look strength"
              min={0}
              max={100}
              step={1}
              value={colour.amount}
              unit="%"
              onChange={(amount) =>
                apply((d) => setSegmentColour(d, segment.id, { ...colour, amount }))
              }
            />
          </div>
        )}
        <div className="re-field">
          <span className="re-label">Brightness</span>
          <RangeSlider
            label="Brightness"
            min={-100}
            max={100}
            step={1}
            value={colour.brightness}
            onChange={(brightness) =>
              apply((d) => setSegmentColour(d, segment.id, { ...colour, brightness }))
            }
          />
        </div>
        <div className="re-field">
          <span className="re-label">Contrast</span>
          <RangeSlider
            label="Contrast"
            min={-100}
            max={100}
            step={1}
            value={colour.contrast}
            onChange={(contrast) =>
              apply((d) => setSegmentColour(d, segment.id, { ...colour, contrast }))
            }
          />
        </div>
        <div className="re-field">
          <span className="re-label">Saturation</span>
          <RangeSlider
            label="Saturation"
            min={-100}
            max={100}
            step={1}
            value={colour.saturation}
            onChange={(saturation) =>
              apply((d) => setSegmentColour(d, segment.id, { ...colour, saturation }))
            }
          />
        </div>
        <div className="re-field">
          <span className="re-label">Warmth</span>
          <RangeSlider
            label="Warmth"
            min={-100}
            max={100}
            step={1}
            value={colour.warmth}
            onChange={(warmth) =>
              apply((d) => setSegmentColour(d, segment.id, { ...colour, warmth }))
            }
          />
        </div>
      </section>

      <div className="re-ins-footer">
        <Button
          variant="ghost"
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
