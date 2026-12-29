import { Trash } from '@phosphor-icons/react'
import type { ReelDoc } from '@ferrocast/api'
import { segmentLen } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { setTransition } from '../../core/ops'
import { MIN_TRANSITION_MS } from '../../core/validate'
import { InspectorSection } from '../ui/InspectorSection'
import { TransitionPicker } from '../ui/TransitionPicker'
import type { ApplyFn } from './shared'

export function TransitionInspector({
  doc,
  segmentId,
  apply,
}: {
  doc: ReelDoc
  segmentId: string
  apply: ApplyFn
}) {
  const segIndex = doc.main.findIndex((s) => s.id === segmentId)
  const seg = doc.main[segIndex]
  const prev = segIndex > 0 ? doc.main[segIndex - 1] : null

  if (!seg || !prev) {
    return <p className="re-ins-empty">Pick a clip after a cut to set its transition.</p>
  }

  const maxRoom = Math.max(
    MIN_TRANSITION_MS,
    Math.floor(Math.min(segmentLen(prev), segmentLen(seg)) / 2),
  )
  return (
    <div className="re-ins-stack">
      <InspectorSection
        id="transition.kind"
        title="Transition"
        dirty={seg.transition !== null}
        onReset={() => apply((d) => setTransition(d, seg.id, null))}
      >
        <TransitionPicker
          label="Transition kind"
          value={seg.transition}
          room={maxRoom}
          onChange={(next) => apply((d) => setTransition(d, seg.id, next))}
        />
      </InspectorSection>

      {seg.transition && (
        <div className="re-ins-footer">
          <Button
            variant="danger-ghost"
            size="sm"
            icon={<Trash size={14} />}
            onClick={() => apply((d) => setTransition(d, seg.id, null))}
          >
            Remove transition
          </Button>
        </div>
      )}
    </div>
  )
}
