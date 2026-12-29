import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowLeft,
  Check,
  Export,
  Question,
  WarningCircle,
} from '@phosphor-icons/react'
import { Button, IconButton } from '@ferrocast/ui'
import { setReelTitle } from './ops'
import { useEditor } from './context'
import { useApply, useDocSelector, useReelSelector } from './use-store'

export function TopBar({
  onLeave,
  onOpenExport,
  onOpenShortcuts,
  resolvingConflict,
  onReloadConflict,
  onKeepMineConflict,
}: {
  onLeave: () => void
  onOpenExport: () => void
  onOpenShortcuts: () => void
  resolvingConflict: boolean
  onReloadConflict: () => void
  onKeepMineConflict: () => void
}) {
  const { store } = useEditor()
  const title = useDocSelector((d) => d.title)
  const canUndo = useReelSelector((s) => s.canUndo)
  const canRedo = useReelSelector((s) => s.canRedo)
  const saveState = useReelSelector((s) => s.saveState)
  const saveError = useReelSelector((s) => s.saveError)
  const dirty = useReelSelector((s) => s.dirty)
  const apply = useApply()

  const statusText = (() => {
    if (saveState === 'changed_elsewhere') return 'Changed elsewhere'
    if (saveState === 'failed') return 'Not saved'
    if (saveState === 'saving') return 'Saving'
    if (dirty) return 'Editing'
    return 'Saved'
  })()

  return (
    <>
      <header className="re-top">
        <div className="re-top-left">
          <IconButton variant="ghost" size="sm" label="Back to reels" onClick={onLeave}>
            <ArrowLeft size={16} />
          </IconButton>

          <input
            type="text"
            className="re-title-input"
            aria-label="Reel title"
            value={title}
            placeholder="Untitled reel"
            onChange={(e) =>
              apply((d) => setReelTitle(d, e.target.value), {
                group: 'title',
                merge: true,
              })
            }
          />
        </div>

        <div className="re-top-right">
          <div
            className="re-save-pill"
            data-state={saveState}
            data-dirty={dirty ? 'true' : 'false'}
            role="status"
            aria-label={`Save status: ${statusText}`}
            title={saveError ?? statusText}
          >
            {saveState === 'failed' || saveState === 'changed_elsewhere' ? (
              <WarningCircle size={13} aria-hidden="true" />
            ) : saveState === 'saved' && !dirty ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <span className="re-save-dot" aria-hidden="true" />
            )}
            <span className="re-save-label">{statusText}</span>
            {saveState === 'failed' && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  void store.getState().flushSave()
                }}
              >
                Retry
              </Button>
            )}
          </div>

          <div className="re-history-btns">
            <IconButton
              variant="ghost"
              size="sm"
              label="Undo"
              disabled={!canUndo}
              onClick={() => store.getState().undo()}
            >
              <ArrowCounterClockwise size={16} />
            </IconButton>
            <IconButton
              variant="ghost"
              size="sm"
              label="Redo"
              disabled={!canRedo}
              onClick={() => store.getState().redo()}
            >
              <ArrowClockwise size={16} />
            </IconButton>
          </div>

          <IconButton
            variant="ghost"
            size="sm"
            label="Keyboard shortcuts"
            onClick={onOpenShortcuts}
          >
            <Question size={16} />
          </IconButton>

          <Button
            variant="primary"
            size="sm"
            className="re-export-btn"
            icon={<Export size={15} />}
            onClick={onOpenExport}
          >
            Export
          </Button>
        </div>
      </header>

      {saveState === 'changed_elsewhere' && (
        <div className="re-conflict-bar" role="alert" data-conflict-banner>
          <span>This reel changed in another window</span>
          <div className="re-conflict-actions">
            <Button
              variant="outline"
              size="xs"
              disabled={resolvingConflict}
              onClick={onReloadConflict}
            >
              Reload
            </Button>
            <Button
              variant="primary"
              size="xs"
              disabled={resolvingConflict}
              onClick={onKeepMineConflict}
            >
              Keep mine
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
