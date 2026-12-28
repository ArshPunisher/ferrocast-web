import { Trash } from '@phosphor-icons/react'
import type { SelectionItem } from '../../core/store'
import { Button } from '@ferrocast/ui'
import { deleteAudio, deleteOverlay, deleteText } from '../../core/ops'
import type { ApplyFn } from './shared'

export function MultiInspector({
  selection,
  apply,
  onClear,
}: {
  selection: readonly SelectionItem[]
  apply: ApplyFn
  onClear: () => void
}) {
  const deletable = selection.filter(
    (s) => s.kind === 'overlay' || s.kind === 'text' || s.kind === 'audio',
  )

  return (
    <div className="re-ins-stack">
      <div className="re-ins-empty">
        <p className="re-scrub-label">{selection.length} items selected</p>
        <div className="re-row-actions">
          {deletable.length > 0 && (
            <Button
              variant="danger-ghost"
              size="sm"
              icon={<Trash size={14} />}
              onClick={() =>
                apply((d) => {
                  let curr = d
                  for (const s of deletable) {
                    const res =
                      s.kind === 'overlay'
                        ? deleteOverlay(curr, s.id)
                        : s.kind === 'text'
                          ? deleteText(curr, s.id)
                          : deleteAudio(curr, s.id)
                    if (!res.ok) return res
                    curr = res.doc
                  }
                  return { ok: true, doc: curr }
                })
              }
            >
              Delete {deletable.length}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onClear}>
            Done
          </Button>
        </div>
      </div>
    </div>
  )
}
