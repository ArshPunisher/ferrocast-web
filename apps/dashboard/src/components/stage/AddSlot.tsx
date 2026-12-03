import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { Media, Widget } from '@ferrocast/api'
import { Button, InfoTip, PopoverSurface, cx } from '@ferrocast/ui'
import { AddPanel, type AddPanelOverlay, type AddPanelTheme } from './AddPanel'

export interface AddSlotProps {
  overlay: AddPanelOverlay
  theme?: AddPanelTheme | undefined
  media?: readonly Media[] | undefined
  onPickImage?: (() => void) | undefined
  onInsert: (widget: Widget) => void
  disabled?: boolean | undefined
  open?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
  buttonRef?: RefObject<HTMLButtonElement | null> | undefined
  inDrawer?: boolean | undefined
  headerPrefix?: ReactNode | undefined
  className?: string | undefined
}

/**
 * Stage dock Add layer slot: opens AddPanel as a floating popover on desktop
 * and inline inside the Layers drawer below 1024 px.
 */
export function AddSlot({
  overlay,
  theme,
  media,
  onPickImage,
  onInsert,
  disabled = false,
  open: controlledOpen,
  onOpenChange,
  buttonRef: externalButtonRef,
  inDrawer = false,
  headerPrefix,
  className,
}: AddSlotProps) {
  const internalButtonRef = useRef<HTMLButtonElement>(null)
  const triggerRef = externalButtonRef ?? internalButtonRef
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const open = (controlledOpen ?? uncontrolledOpen) && !disabled

  const setOpen = (next: boolean) => {
    onOpenChange?.(next)
    if (controlledOpen === undefined) setUncontrolledOpen(next)
  }

  const closePanel = (restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus && triggerRef.current?.isConnected) {
      triggerRef.current.focus({ preventScroll: true })
    }
  }

  const panelNode = (
    <AddPanel
      overlay={overlay}
      theme={theme}
      media={media}
      onPickImage={() => {
        setOpen(false)
        onPickImage?.()
      }}
      onInsert={(widget) => {
        onInsert(widget)
        setOpen(false)
      }}
      onClose={() => closePanel(true)}
    />
  )

  return (
    <div className={cx('flex flex-col gap-3', inDrawer && open && 'min-h-0 flex-1', className)}>
      <div
        className={cx(
          'flex shrink-0 items-center gap-2',
          headerPrefix ? 'justify-between border-b border-line pb-2.5' : 'justify-start',
        )}
      >
        {headerPrefix}
        <div className="flex items-center gap-1.5">
          <Button
            ref={triggerRef}
            size="sm"
            variant="primary"
            disabled={disabled}
            icon={<Plus size={15} weight="bold" />}
            aria-label="Add layer"
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => {
              if (disabled) return
              if (open) closePanel(true)
              else setOpen(true)
            }}
          >
            Add
          </Button>
          <InfoTip label="About adding layers">
            Add text, pictures, live widgets, frames, motion backgrounds, or sound layers.
          </InfoTip>
        </div>
      </div>

      {inDrawer ? (
        open ? (
          <div className="flex min-h-0 flex-1 flex-col">{panelNode}</div>
        ) : null
      ) : (
        <PopoverSurface
          open={open}
          onClose={(reason) => closePanel(reason === 'escape')}
          anchorRef={triggerRef}
          placement="bottom"
          align="start"
          focusOnOpen="first"
          className="flex w-[min(40rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-panel"
        >
          {panelNode}
        </PopoverSurface>
      )}
    </div>
  )
}
