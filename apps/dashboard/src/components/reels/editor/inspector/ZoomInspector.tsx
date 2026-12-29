import { Crosshair, Trash } from '@phosphor-icons/react'
import type { Ease, ReelDoc } from '@ferrocast/api'
import { segmentLen } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { removeZoom, updateZoom } from '../../core/ops'
import { InspectorSection } from '../ui/InspectorSection'
import { NumericScrub } from '../ui/NumericScrub'
import { EASE_OPTIONS, SegmentedRow, type ApplyFn } from './shared'

export function ZoomInspector({
  doc,
  segmentId,
  zoomIndex,
  pickingZoom,
  onStartPickZoomCenter,
  apply,
}: {
  doc: ReelDoc
  segmentId: string
  zoomIndex: number
  pickingZoom?: { segmentId: string; zoomIndex: number } | null | undefined
  onStartPickZoomCenter?: ((segmentId: string, zoomIndex: number) => void) | undefined
  apply: ApplyFn
}) {
  const seg = doc.main.find((s) => s.id === segmentId)
  const zoom = seg?.zooms[zoomIndex]
  if (!seg || !zoom) {
    return <p className="re-ins-empty">Pick a zoom on the timeline.</p>
  }

  const segDur = segmentLen(seg)
  const isPicking = pickingZoom?.segmentId === seg.id && pickingZoom.zoomIndex === zoomIndex

  return (
    <div className="re-ins-stack">
      <InspectorSection
        id="zoom.motion"
        title="Zoom"
        dirty={zoom.scale !== 1.3 || zoom.ease !== 'in_out'}
        onReset={() =>
          apply((d) =>
            updateZoom(d, seg.id, zoomIndex, { scale: 1.3, ease: 'in_out', cx: 0.5, cy: 0.5 }),
          )
        }
      >
        <NumericScrub
          label="Strength"
          min={105}
          max={400}
          step={5}
          bigStep={20}
          unit="%"
          defaultValue={130}
          value={Math.round(zoom.scale * 100)}
          dragLabel="Zoom strength"
          onChange={(pct) => apply((d) => updateZoom(d, seg.id, zoomIndex, { scale: pct / 100 }))}
        />
        <SegmentedRow
          label="Ease"
          value={zoom.ease}
          options={EASE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          onChange={(ease) =>
            apply((d) => updateZoom(d, seg.id, zoomIndex, { ease: ease as Ease }))
          }
        />
        <NumericScrub
          label="Start"
          min={0}
          max={Math.max(0, segDur - zoom.dur)}
          step={50}
          bigStep={250}
          unit="ms"
          value={zoom.at}
          dragLabel="Zoom start"
          onChange={(at) => apply((d) => updateZoom(d, seg.id, zoomIndex, { at }))}
        />
        <NumericScrub
          label="Duration"
          min={200}
          max={Math.max(200, segDur - zoom.at)}
          step={50}
          bigStep={250}
          unit="ms"
          value={zoom.dur}
          dragLabel="Zoom duration"
          onChange={(dur) => apply((d) => updateZoom(d, seg.id, zoomIndex, { dur }))}
        />
        <NumericScrub
          label="Ease in"
          min={0}
          max={Math.max(0, zoom.dur - zoom.out_dur)}
          step={25}
          bigStep={100}
          unit="ms"
          defaultValue={300}
          value={zoom.in_dur}
          dragLabel="Zoom in duration"
          onChange={(in_dur) => apply((d) => updateZoom(d, seg.id, zoomIndex, { in_dur }))}
        />
        <NumericScrub
          label="Ease out"
          min={0}
          max={Math.max(0, zoom.dur - zoom.in_dur)}
          step={25}
          bigStep={100}
          unit="ms"
          defaultValue={300}
          value={zoom.out_dur}
          dragLabel="Zoom out duration"
          onChange={(out_dur) => apply((d) => updateZoom(d, seg.id, zoomIndex, { out_dur }))}
        />
      </InspectorSection>

      <InspectorSection
        id="zoom.centre"
        title="Centre"
        dirty={Math.abs(zoom.cx - 0.5) > 0.01 || Math.abs(zoom.cy - 0.5) > 0.01}
        onReset={() => apply((d) => updateZoom(d, seg.id, zoomIndex, { cx: 0.5, cy: 0.5 }))}
      >
        <div className="re-pair-grid">
          <NumericScrub
            compact
            showSlider={false}
            label="X"
            min={0}
            max={100}
            step={1}
            unit="%"
            defaultValue={50}
            value={Math.round(zoom.cx * 100)}
            dragLabel="Zoom centre X"
            onChange={(cxPct) =>
              apply((d) => updateZoom(d, seg.id, zoomIndex, { cx: cxPct / 100 }))
            }
          />
          <NumericScrub
            compact
            showSlider={false}
            label="Y"
            min={0}
            max={100}
            step={1}
            unit="%"
            defaultValue={50}
            value={Math.round(zoom.cy * 100)}
            dragLabel="Zoom centre Y"
            onChange={(cyPct) =>
              apply((d) => updateZoom(d, seg.id, zoomIndex, { cy: cyPct / 100 }))
            }
          />
        </div>
        {onStartPickZoomCenter && (
          <Button
            variant={isPicking ? 'secondary' : 'outline'}
            size="sm"
            icon={<Crosshair size={14} />}
            aria-pressed={isPicking}
            onClick={() => onStartPickZoomCenter(seg.id, zoomIndex)}
          >
            {isPicking ? 'Click the picture…' : 'Set centre on picture'}
          </Button>
        )}
      </InspectorSection>

      <div className="re-ins-footer">
        <Button
          variant="danger-ghost"
          size="sm"
          icon={<Trash size={14} />}
          onClick={() => apply((d) => removeZoom(d, seg.id, zoomIndex))}
        >
          Remove zoom
        </Button>
      </div>
    </div>
  )
}
