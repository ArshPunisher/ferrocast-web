import { useRef, useState, type RefObject } from 'react'
import type { Goal, Media, Widget } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { LayersPanel, PictureUploadInput, type Layout } from '../layout/LayoutEditor'
import type { AddPanelTheme } from './AddPanel'
import { AddSlot } from './AddSlot'

export interface StageDockProps {
  layout: Layout
  theme?: AddPanelTheme | undefined
  goals: Goal[]
  media: Media[]
  onUploaded?: ((m: Media) => void) | undefined
  selected: string | null
  onSelect: (id: string) => void
  onWidgets: (widgets: Widget[]) => void
  onInsertWidget: (widget: Widget, opts?: { bottom?: boolean }) => void
  readOnly?: boolean | undefined
  brandLocked?: boolean | undefined
  addOpen?: boolean | undefined
  onAddOpenChange?: ((open: boolean) => void) | undefined
  addButtonRef?: RefObject<HTMLButtonElement | null> | undefined
  inDrawer?: boolean | undefined
  className?: string | undefined
}

/**
 * Left Stage dock containing the Add layer slot and ordered layer stack.
 * Renders as a docked column on wide screens or inside StageDrawer below 1024 px.
 */
export function StageDock({
  layout,
  theme,
  media,
  onUploaded,
  selected,
  onSelect,
  onWidgets,
  onInsertWidget,
  readOnly = false,
  brandLocked = false,
  addOpen: controlledAddOpen,
  onAddOpenChange,
  addButtonRef,
  inDrawer = false,
  className,
}: StageDockProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uncontrolledAddOpen, setUncontrolledAddOpen] = useState(false)
  const isAddOpen = (controlledAddOpen ?? uncontrolledAddOpen) && !readOnly

  const handleAddOpenChange = (next: boolean) => {
    onAddOpenChange?.(next)
    if (controlledAddOpen === undefined) setUncontrolledAddOpen(next)
  }

  return (
    <aside
      aria-label="Layers dock"
      className={cx(
        inDrawer
          ? cx('flex flex-col gap-3', isAddOpen && 'min-h-0 flex-1')
          : 'fc-scroll fc-scroll-stable flex min-h-0 w-60 shrink-0 flex-col gap-3 overflow-y-auto rounded-panel border border-line bg-surface-1 p-3 shadow-1 xl:w-64',
        className,
      )}
    >
      <AddSlot
        overlay={layout}
        theme={theme}
        media={media}
        onPickImage={() => fileRef.current?.click()}
        onInsert={(w) => onInsertWidget(w)}
        disabled={readOnly}
        open={isAddOpen}
        onOpenChange={handleAddOpenChange}
        buttonRef={addButtonRef}
        inDrawer={inDrawer}
        headerPrefix={
          <div className="flex items-center gap-2">
            <h2 className="font-display text-[15px] font-extrabold text-text">Layers</h2>
            <span className="rounded-[6px] border border-line bg-inset px-1.5 py-0.5 font-mono text-[12px] font-semibold text-text-2 tabular-nums">
              {layout.widgets.length}
            </span>
          </div>
        }
      />

      <PictureUploadInput
        inputRef={fileRef}
        layout={layout}
        onUploaded={onUploaded}
        onInsert={(w) => onInsertWidget(w)}
      />

      {!(inDrawer && isAddOpen) && (
        <>
          <section aria-label="Layers" className="flex min-h-0 flex-1 flex-col gap-2">
            <LayersPanel
              layout={layout}
              selected={selected}
              onSelect={onSelect}
              onChange={onWidgets}
              readOnly={readOnly}
              brandLocked={brandLocked}
            />
          </section>

          {brandLocked && (
            <p className="border-t border-line pt-2.5 text-[12px] leading-snug text-text-2">
              Built-in designs keep the Ferrocast mark. Duplicate in the Store to remove it.
            </p>
          )}
        </>
      )}
    </aside>
  )
}
