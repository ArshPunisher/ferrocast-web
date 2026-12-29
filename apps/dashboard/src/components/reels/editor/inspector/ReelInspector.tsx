import type { ReelDoc } from '@ferrocast/api'
import { Button, Segmented } from '@ferrocast/ui'
import type { SourceSize } from '../../core/ops'
import { setCanvasShape, setCaptionsOn, setReelLoudness } from '../ops'
import { InspectorSection } from '../ui/InspectorSection'
import { SegmentedRow, SwitchRow, type ApplyFn } from './shared'

const CANVAS_PRESETS: { key: string; label: string; w: number; h: number }[] = [
  { key: '1080x1920', label: '9:16', w: 1080, h: 1920 },
  { key: '1080x1080', label: '1:1', w: 1080, h: 1080 },
  { key: '1080x1350', label: '4:5', w: 1080, h: 1350 },
  { key: '1920x1080', label: '16:9', w: 1920, h: 1080 },
]

export function ReelInspector({
  doc,
  sizes,
  apply,
  onOpenCaptions,
}: {
  doc: ReelDoc
  sizes: Readonly<Record<string, SourceSize>>
  apply: ApplyFn
  onOpenCaptions?: (() => void) | undefined
}) {
  const shapeKey = `${doc.canvas.w}x${doc.canvas.h}`

  return (
    <div className="re-ins-stack" data-reel-settings>
      <InspectorSection
        id="reel.audio"
        title="Audio"
        dirty={!doc.loudness}
        onReset={() => apply((d) => setReelLoudness(d, true))}
      >
        <SwitchRow
          label="Even loudness"
          ariaLabel="Even loudness"
          checked={doc.loudness}
          onChange={(on) => apply((d) => setReelLoudness(d, on))}
        />
      </InspectorSection>

      <InspectorSection
        id="reel.canvas"
        title="Canvas"
        dirty={shapeKey !== '1080x1920' || doc.canvas.fps !== 60}
        onReset={() => apply((d) => setCanvasShape(d, 1080, 1920, 60, sizes))}
      >
        <div className="re-ins-row">
          <span className="re-scrub-label">Shape</span>
          <Segmented
            label="Canvas shape"
            size="sm"
            even
            value={shapeKey}
            options={CANVAS_PRESETS.map((p) => ({ value: p.key, label: p.label }))}
            onChange={(key) => {
              const match = CANVAS_PRESETS.find((p) => p.key === key)
              if (match) apply((d) => setCanvasShape(d, match.w, match.h, d.canvas.fps, sizes))
            }}
          />
        </div>
        <SegmentedRow
          label="Frame rate"
          value={String(doc.canvas.fps)}
          options={[
            { value: '30', label: '30 fps' },
            { value: '60', label: '60 fps' },
          ]}
          onChange={(v) =>
            apply((d) => setCanvasShape(d, d.canvas.w, d.canvas.h, Number(v) as 30 | 60, sizes))
          }
        />
      </InspectorSection>

      <InspectorSection id="reel.captions" title="Captions">
        <SwitchRow
          label="Show captions"
          ariaLabel="Captions on"
          checked={!!doc.captions?.on}
          onChange={(on) => apply((d) => setCaptionsOn(d, on))}
        />
        {onOpenCaptions && (
          <Button variant="outline" size="sm" onClick={onOpenCaptions}>
            Edit captions
          </Button>
        )}
      </InspectorSection>
    </div>
  )
}
