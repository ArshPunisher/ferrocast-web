// Shown when a save was refused because another screen changed the design first (409
// `design_changed`). The draft on screen is kept; Reload (after a yes) swaps it for the latest.

import { useState } from 'react'
import { WarningCircle } from '@phosphor-icons/react'
import { Button, ConfirmDialog, InfoTip } from '@ferrocast/ui'
import { useAction } from '../../lib/hooks'

export function StaleNotice({ onReload }: { onReload: () => Promise<unknown> }) {
  const { run, busy } = useAction()
  const [asking, setAsking] = useState(false)
  return (
    <div
      role="alert"
      data-testid="design-stale"
      className="flex flex-wrap items-center gap-2 rounded-control border border-warn/30 bg-warn-soft px-3 py-2 text-[14.5px] font-medium text-text"
    >
      <WarningCircle size={18} aria-hidden="true" className="shrink-0 text-warn" />
      <span className="min-w-0">Not saved: changed in another screen.</span>
      <InfoTip label="About this message">
        This design was saved somewhere else after you opened it. Saving now would undo that change,
        so nothing was saved. Your edits stay here. Reload to get the latest, then make them again.
      </InfoTip>
      <Button size="sm" className="ml-auto" onClick={() => setAsking(true)}>
        Reload
      </Button>
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Reload the latest design?"
        description="Your unsaved edits here will be replaced."
        confirm="Reload"
        cancel="Keep editing"
        busy={busy === 'reload'}
        closeOnConfirm={false}
        onConfirm={() =>
          void run('reload', onReload).then((ok) => {
            if (ok !== undefined) setAsking(false)
          })
        }
      />
    </div>
  )
}
