import {
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowDown,
  ArrowUp,
  ClipboardText,
  Copy,
  Lock,
  Plus,
  Trash,
} from '@phosphor-icons/react'
import type { Ease, ReelDoc, ReelOverlay } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { deleteOverlay } from '../../core/ops'
import { useEditor } from '../context'
import { setOverlayProps } from '../ops'
import {
  addOverlayKeyframeAtPlayhead,
  alignOverlayToFrame,
  applyCopiedOverlayLook,
  copyOverlayLook,
  moveOverlayLane,
  removeOverlayKeyframe,
  updateOverlayKeyframe,
} from '../panel-ops'
import { InspectorSection } from '../ui/InspectorSection'
import { NumericScrub } from '../ui/NumericScrub'
import {
  EASE_OPTIONS,
  SegmentedRow,
  formatMsShort,
  setCopiedItemLook,
  useCopiedItemLook,
  type ApplyFn,
} from './shared'

export function OverlayInspector({
  doc,
  item,
  apply,
}: {
  doc: ReelDoc
  item: ReelOverlay
  apply: ApplyFn
}) {
  const { clock, store } = useEditor()
  const copied = useCopiedItemLook()
  const canPaste = copied?.kind === 'overlay'
  const pxW = Math.round(item.w * item.place.scale)
  const pxH = Math.round(item.h * item.place.scale)

  return (
    <div className="re-ins-stack">
      <InspectorSection id="overlay.arrange" title="Align & layer" badge={`L${item.lane + 1}`}>
        <div className="re-align-bar" role="group" aria-label="Align to frame">
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align left"
            title="Align left"
            onClick={() => apply((d) => alignOverlayToFrame(d, item.id, 'left'))}
          >
            <AlignLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align center"
            title="Align center"
            onClick={() => apply((d) => alignOverlayToFrame(d, item.id, 'center'))}
          >
            <AlignCenterHorizontal size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align right"
            title="Align right"
            onClick={() => apply((d) => alignOverlayToFrame(d, item.id, 'right'))}
          >
            <AlignRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align top"
            title="Align top"
            onClick={() => apply((d) => alignOverlayToFrame(d, item.id, undefined, 'top'))}
          >
            <AlignTop size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align middle"
            title="Align middle"
            onClick={() => apply((d) => alignOverlayToFrame(d, item.id, undefined, 'middle'))}
          >
            <AlignCenterVertical size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align bottom"
            title="Align bottom"
            onClick={() => apply((d) => alignOverlayToFrame(d, item.id, undefined, 'bottom'))}
          >
            <AlignBottom size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="re-pair-grid">
          <Button
            variant="outline"
            size="sm"
            icon={<ArrowUp size={13} />}
            onClick={() => apply((d) => moveOverlayLane(d, item.id, 1))}
          >
            Layer up
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<ArrowDown size={13} />}
            onClick={() => apply((d) => moveOverlayLane(d, item.id, -1))}
          >
            Layer down
          </Button>
        </div>

        <div className="re-pair-grid">
          <Button
            variant="outline"
            size="sm"
            icon={<Copy size={13} />}
            onClick={() => setCopiedItemLook(copyOverlayLook(item))}
          >
            Copy look
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<ClipboardText size={13} />}
            disabled={!canPaste}
            onClick={() => {
              if (copied?.kind === 'overlay') {
                apply((d) => applyCopiedOverlayLook(d, item.id, copied))
              }
            }}
          >
            Paste look
          </Button>
        </div>
      </InspectorSection>

      <InspectorSection
        id="overlay.transform"
        title="Place & size"
        dirty={
          item.place.scale !== 1 ||
          item.place.rotation !== 0 ||
          item.place.x !== Math.round(doc.canvas.w / 2) ||
          item.place.y !== Math.round(doc.canvas.h / 2)
        }
        onReset={() =>
          apply((d) =>
            setOverlayProps(d, item.id, {
              place: {
                x: Math.round(doc.canvas.w / 2),
                y: Math.round(doc.canvas.h / 2),
                scale: 1,
                rotation: 0,
              },
            }),
          )
        }
      >
        <div className="re-pair-grid">
          <NumericScrub
            compact
            showSlider={false}
            label="X"
            min={-500}
            max={doc.canvas.w + 500}
            step={2}
            unit="px"
            defaultValue={Math.round(doc.canvas.w / 2)}
            value={Math.round(item.place.x)}
            dragLabel="Overlay X"
            onChange={(x) => apply((d) => setOverlayProps(d, item.id, { place: { x } }))}
          />
          <NumericScrub
            compact
            showSlider={false}
            label="Y"
            min={-500}
            max={doc.canvas.h + 500}
            step={2}
            unit="px"
            defaultValue={Math.round(doc.canvas.h / 2)}
            value={Math.round(item.place.y)}
            dragLabel="Overlay Y"
            onChange={(y) => apply((d) => setOverlayProps(d, item.id, { place: { y } }))}
          />
        </div>
        <div className="re-ins-row">
          <span className="re-scrub-label">Dimensions</span>
          <span className="re-status-val">
            <Lock size={11} aria-hidden="true" style={{ display: 'inline', marginRight: 4 }} />
            {pxW} × {pxH} px
          </span>
        </div>
        <NumericScrub
          label="Overlay size"
          min={15}
          max={400}
          step={1}
          bigStep={10}
          unit="%"
          defaultValue={100}
          value={Math.round(item.place.scale * 100)}
          dragLabel="Overlay size"
          onChange={(pct) =>
            apply((d) =>
              setOverlayProps(d, item.id, { place: { scale: Math.max(0.1, pct / 100) } }),
            )
          }
        />
        <NumericScrub
          label="Overlay rotation"
          min={-180}
          max={180}
          step={1}
          bigStep={15}
          unit="°"
          defaultValue={0}
          value={Math.round(item.place.rotation)}
          dragLabel="Overlay rotation"
          onChange={(rotation) =>
            apply((d) => setOverlayProps(d, item.id, { place: { rotation } }))
          }
        />
      </InspectorSection>

      <InspectorSection
        id="overlay.opacity"
        title="Opacity & fades"
        dirty={item.opacity !== 100 || item.fade_in !== 0 || item.fade_out !== 0}
        onReset={() =>
          apply((d) => setOverlayProps(d, item.id, { opacity: 100, fade_in: 0, fade_out: 0 }))
        }
      >
        <NumericScrub
          label="Overlay opacity"
          min={0}
          max={100}
          step={1}
          bigStep={10}
          unit="%"
          defaultValue={100}
          value={item.opacity}
          dragLabel="Overlay opacity"
          onChange={(opacity) => apply((d) => setOverlayProps(d, item.id, { opacity }))}
        />
        <NumericScrub
          label="Fade in"
          min={0}
          max={item.dur}
          step={25}
          bigStep={100}
          unit="ms"
          defaultValue={0}
          value={item.fade_in}
          dragLabel="Overlay fade in"
          onChange={(fade_in) => apply((d) => setOverlayProps(d, item.id, { fade_in }))}
        />
        <NumericScrub
          label="Fade out"
          min={0}
          max={item.dur}
          step={25}
          bigStep={100}
          unit="ms"
          defaultValue={0}
          value={item.fade_out}
          dragLabel="Overlay fade out"
          onChange={(fade_out) => apply((d) => setOverlayProps(d, item.id, { fade_out }))}
        />
      </InspectorSection>

      <InspectorSection
        id="overlay.keys"
        title="Keyframes"
        badge={item.keys.length > 0 ? String(item.keys.length) : undefined}
      >
        <Button
          variant="outline"
          size="sm"
          icon={<Plus size={14} />}
          onClick={() =>
            apply((d) => addOverlayKeyframeAtPlayhead(d, item.id, store.getPlayhead()))
          }
        >
          Add keyframe
        </Button>
        {item.keys.length > 0 && (
          <div className="re-kf-list">
            {item.keys.map((k, ki) => (
              <div key={`${k.at}-${ki}`} className="re-sec-subcard">
                <div className="re-kf-row">
                  <button
                    type="button"
                    className="re-kf-time"
                    title="Jump to keyframe"
                    onClick={() => clock.seek(item.at + k.at)}
                  >
                    {formatMsShort(k.at)}
                  </button>
                  <span className="re-scrub-label">
                    {Math.round(k.x)},{Math.round(k.y)} · {Math.round(k.scale * 100)}%
                  </span>
                  <button
                    type="button"
                    className="re-mini-reset"
                    aria-label={`Delete keyframe ${ki + 1}`}
                    onClick={() => apply((d) => removeOverlayKeyframe(d, item.id, ki))}
                  >
                    <Trash size={12} aria-hidden="true" />
                  </button>
                </div>
                <SegmentedRow
                  label="Ease"
                  value={k.ease}
                  options={EASE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                  onChange={(ease) =>
                    apply((d) => updateOverlayKeyframe(d, item.id, ki, { ease: ease as Ease }))
                  }
                />
              </div>
            ))}
          </div>
        )}
      </InspectorSection>

      <div className="re-ins-footer">
        <Button
          variant="danger-ghost"
          size="sm"
          icon={<Trash size={14} />}
          onClick={() => apply((d) => deleteOverlay(d, item.id))}
        >
          Delete overlay
        </Button>
      </div>
    </div>
  )
}
