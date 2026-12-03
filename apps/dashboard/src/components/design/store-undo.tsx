// The question before an Undo of a Store install that would take more than the pack with it:
// the overlays "Use theme" made from it, and the alert that was playing. Used by the Themes
// library and the Store page. An Undo that takes nothing extra goes straight through, as before.

import { useCallback, useState, type ReactNode } from 'react'
import { describeError, type StoreInstalledItem, type StoreUndoSummary } from '@ferrocast/api'
import { ConfirmDialog, toast } from '@ferrocast/ui'
import { useClient } from '../../lib/hooks'
import { planStoreUndo, runStoreUndo, type AlertPlan, type UndoPlan } from '../../lib/store-undo'

const NAMES_SHOWN = 6

function alertLine(a: AlertPlan): string {
  if (a.kind === 'unset') return 'Your alert will be left unset: no alert plays until you pick one.'
  if (a.id === null) return 'Your alert goes back to none, as it was before you used the theme.'
  return `Your alert goes back to ${a.name ?? 'the one you had'}, as it was before you used the theme.`
}

export function undoDescription(title: string, plan: UndoPlan): ReactNode {
  const n = plan.overlays.length
  const names = plan.overlays.slice(0, NAMES_SHOWN).map((o) => o.name)
  const more = n - names.length
  return (
    <span className="flex flex-col gap-2" data-testid="store-undo-detail">
      {n > 0 && (
        <span>
          {n === 1 ? 'The overlay' : `The ${n} overlays`} made from {title} will also be removed
          {': '}
          {names.join(', ')}
          {more > 0 ? ` and ${more} more` : ''}. If you added {n === 1 ? 'it' : 'them'} to a scene,
          {n === 1 ? ' that source' : ' those sources'} will show nothing.
        </span>
      )}
      {plan.alert && <span>{alertLine(plan.alert)}</span>}
    </span>
  )
}

/**
 * `ask(undo, rec)` runs `perform` at once when the Undo takes nothing extra, else shows the
 * question first. Render `dialog` once in the screen.
 */
export function useStoreUndoConfirm(perform: (u: StoreUndoSummary) => Promise<boolean>) {
  const client = useClient()
  const [pending, setPending] = useState<{
    undo: StoreUndoSummary
    rec: StoreInstalledItem
    plan: UndoPlan
  } | null>(null)
  const [busy, setBusy] = useState(false)

  const ask = useCallback(
    async (undo: StoreUndoSummary, rec: StoreInstalledItem | null) => {
      let plan: UndoPlan | null
      try {
        plan = await planStoreUndo(client, undo, rec)
      } catch (e) {
        const d = describeError(e)
        toast({
          tone: 'error',
          message: `Could not check what Undo would remove. ${d.message}`,
          hint: d.hint,
        })
        return
      }
      if (!plan || !rec) {
        await perform(undo)
        return
      }
      setPending({ undo, rec, plan })
    },
    [client, perform],
  )

  const confirm = async () => {
    if (!pending || busy) return
    setBusy(true)
    try {
      const res = await runStoreUndo(client, () => perform(pending.undo), pending.plan, pending.rec)
      if (res.failed.length > 0) {
        toast({
          tone: 'error',
          message: `Undone, but ${res.failed.join(', ')} could not be put right.`,
          hint: 'Remove or set them by hand in Overlays and Alerts.',
        })
      }
    } finally {
      setBusy(false)
      setPending(null)
    }
  }

  const dialog = pending ? (
    <ConfirmDialog
      open
      onClose={() => !busy && setPending(null)}
      title={`Undo ${pending.undo.item_title}?`}
      description={undoDescription(pending.undo.item_title, pending.plan)}
      confirm={
        pending.plan.overlays.length > 0
          ? `Undo and remove ${pending.plan.overlays.length === 1 ? 'the overlay' : `${pending.plan.overlays.length} overlays`}`
          : 'Undo'
      }
      cancel="Keep"
      busy={busy}
      closeOnConfirm={false}
      onConfirm={() => void confirm()}
    />
  ) : null
  return { ask, dialog }
}
