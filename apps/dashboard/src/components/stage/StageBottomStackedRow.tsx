// Stacked (two-row) phone/narrow layout controls for StageBottomBar.

import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  Broadcast,
  CaretDown,
  Minus,
  Play,
  Plus,
  SlidersHorizontal,
  XCircle,
} from '@phosphor-icons/react'
import { Button, IconButton, cx } from '@ferrocast/ui'
import type { ZoomMode } from './geometry'
import { ActionTooltip, StageEventMenu, StageZoomMenu } from './StageBarMenus'
import { sendBtnExtraClass } from './StageBarSlots'

export interface StageBottomStackedRowProps {
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  zoom: ZoomMode
  zoomPercent: number
  fitPercent: number
  canZoomIn: boolean
  canZoomOut: boolean
  onZoomChange: (next: ZoomMode) => void
  onZoomStep: (dir: 'in' | 'out') => void
  zoomMenuOpen: boolean
  zoomOpenFocus: 'checked' | 'last'
  zoomBtnRef: RefObject<HTMLButtonElement | null>
  onToggleZoomMenu: () => void
  onCloseZoomMenu: (restore: boolean) => void
  viewSheetOpen: boolean
  viewSheetBtnRef: RefObject<HTMLButtonElement | null>
  onOpenViewSheet: () => void
  testKind: string
  testKindLabel: string
  onTestKindChange: (kind: string) => void
  onTestInEditor: (kind: string) => void
  eventMenuOpen: boolean
  eventOpenFocus: 'checked' | 'last'
  eventBtnRef: RefObject<HTMLButtonElement | null>
  onToggleEventMenu: () => void
  onCloseEventMenu: (restore: boolean) => void
  onSendToStream: (kind: string) => void
  sendingToStream: boolean
  sendSrText: string
  onClearQueue: () => void
  clearingQueue: boolean
  queueCount: number
  clearQueueText: string
  clearQueueSrText: string | undefined
  openMenuWithKey: (
    e: ReactKeyboardEvent<HTMLButtonElement>,
    menu: 'backdrop' | 'zoom' | 'event',
  ) => void
}

export function StageBottomStackedRow({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  zoomPercent,
  fitPercent,
  canZoomIn,
  canZoomOut,
  onZoomChange,
  onZoomStep,
  zoomMenuOpen,
  zoomOpenFocus,
  zoomBtnRef,
  onToggleZoomMenu,
  onCloseZoomMenu,
  viewSheetOpen,
  viewSheetBtnRef,
  onOpenViewSheet,
  testKind,
  testKindLabel,
  onTestKindChange,
  onTestInEditor,
  eventMenuOpen,
  eventOpenFocus,
  eventBtnRef,
  onToggleEventMenu,
  onCloseEventMenu,
  onSendToStream,
  sendingToStream,
  sendSrText,
  onClearQueue,
  clearingQueue,
  queueCount,
  clearQueueText,
  clearQueueSrText,
  openMenuWithKey,
}: StageBottomStackedRowProps) {
  return (
    <>
      {/* Row 1: Undo/Redo + Zoom + View bottom sheet trigger */}
      <div className="flex w-full min-w-0 items-center justify-between gap-1">
        <div
          role="group"
          aria-label="History and zoom controls"
          className="flex min-w-0 shrink-0 items-center gap-1"
        >
          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton
              size="sm"
              variant="ghost"
              data-bar-key="undo"
              label="Undo"
              title="Undo (Ctrl/Cmd+Z)"
              disabled={!canUndo}
              onClick={onUndo}
              className="size-10 min-h-[40px] min-w-[40px] border border-line-strong bg-surface-2 text-text"
            >
              <ArrowArcLeft size={15} aria-hidden="true" />
            </IconButton>
            <IconButton
              size="sm"
              variant="ghost"
              data-bar-key="redo"
              label="Redo"
              title="Redo (Ctrl/Cmd+Shift+Z)"
              disabled={!canRedo}
              onClick={onRedo}
              className="size-10 min-h-[40px] min-w-[40px] border border-line-strong bg-surface-2 text-text"
            >
              <ArrowArcRight size={15} aria-hidden="true" />
            </IconButton>
          </div>

          <div
            role="group"
            aria-label="Zoom"
            className="inline-flex h-[42px] shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2"
          >
            <button
              type="button"
              data-bar-key="zoom-out"
              aria-label="Zoom out"
              title="Zoom out (Ctrl/Cmd -)"
              disabled={!canZoomOut}
              onClick={() => onZoomStep('out')}
              className="fc-press relative inline-flex h-10 w-10 items-center justify-center rounded-l-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Minus size={13} weight="bold" aria-hidden="true" />
            </button>
            <button
              ref={zoomBtnRef}
              type="button"
              data-bar-key="zoom-presets"
              aria-haspopup="menu"
              aria-expanded={zoomMenuOpen}
              aria-label={`Zoom presets, ${zoomPercent}%`}
              onClick={onToggleZoomMenu}
              onKeyDown={(e) => openMenuWithKey(e, 'zoom')}
              className="fc-press relative inline-flex h-10 min-w-[44px] items-center justify-center gap-0.5 border-x border-line px-1 font-mono text-[12.5px] font-medium text-text tabular-nums transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              <span data-testid="stage-zoom-percent">{zoomPercent}%</span>
            </button>
            <button
              type="button"
              data-bar-key="zoom-in"
              aria-label="Zoom in"
              title="Zoom in (Ctrl/Cmd +)"
              disabled={!canZoomIn}
              onClick={() => onZoomStep('in')}
              className="fc-press relative inline-flex h-10 w-10 items-center justify-center rounded-r-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus size={13} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <StageZoomMenu
            open={zoomMenuOpen}
            onClose={onCloseZoomMenu}
            anchorRef={zoomBtnRef}
            openFocus={zoomOpenFocus}
            zoom={zoom}
            fitPercent={fitPercent}
            onZoomChange={onZoomChange}
          />
        </div>

        <button
          ref={viewSheetBtnRef}
          type="button"
          data-bar-key="view"
          aria-haspopup="dialog"
          aria-expanded={viewSheetOpen}
          title="View options"
          onClick={onOpenViewSheet}
          className={cx(
            'fc-press ml-auto inline-flex h-[42px] min-h-[40px] shrink-0 items-center gap-1 rounded-[8px] border px-2 text-[12.5px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
            viewSheetOpen
              ? 'border-accent-line bg-accent-soft text-text'
              : 'border-line-strong bg-surface-2 text-text hover:bg-surface-3',
          )}
        >
          <SlidersHorizontal
            size={14}
            aria-hidden="true"
            className={viewSheetOpen ? 'text-accent-text' : 'text-icon'}
          />
          <span>View</span>
        </button>
      </div>

      {/* Row 2: Alert event + Test + Send + Clear queue */}
      <div
        role="group"
        aria-label="Alert preview and stream actions"
        className="flex w-full min-w-0 items-center gap-1"
      >
        <div className="inline-flex h-[42px] min-w-0 flex-1 items-center rounded-[8px] border border-line-strong bg-surface-2">
          <button
            ref={eventBtnRef}
            type="button"
            data-bar-key="event-select"
            aria-haspopup="menu"
            aria-expanded={eventMenuOpen}
            aria-label={`Select alert event, ${testKindLabel}`}
            onClick={onToggleEventMenu}
            onKeyDown={(e) => openMenuWithKey(e, 'event')}
            className="fc-press relative inline-flex h-10 min-w-0 flex-1 items-center justify-between gap-1 rounded-l-[7px] px-2 text-[12.5px] font-medium text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <span className="truncate">{testKindLabel}</span>
            <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
          </button>
          <button
            type="button"
            data-bar-key="test"
            onClick={() => onTestInEditor(testKind)}
            className="fc-press relative inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-r-[7px] border-l border-line px-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <Play size={11} weight="fill" aria-hidden="true" />
            <span>Test</span>
          </button>
        </div>

        <StageEventMenu
          open={eventMenuOpen}
          onClose={onCloseEventMenu}
          anchorRef={eventBtnRef}
          openFocus={eventOpenFocus}
          testKind={testKind}
          onTestKindChange={onTestKindChange}
        />

        <ActionTooltip
          text={queueCount > 0 ? `Send to stream (${queueCount})` : 'Send to stream'}
          srText={sendSrText}
          compactOnly
        >
          {(tipProps) => (
            <Button
              size="xs"
              variant="outline"
              data-bar-key="send"
              icon={<Broadcast size={14} aria-hidden="true" />}
              busy={sendingToStream}
              onClick={() => onSendToStream(testKind)}
              {...tipProps}
              className={sendBtnExtraClass('stacked')}
            >
              <span>Send</span>
              {queueCount > 0 && (
                <span
                  aria-hidden="true"
                  className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text tabular-nums"
                >
                  {queueCount}
                </span>
              )}
            </Button>
          )}
        </ActionTooltip>

        <ActionTooltip text={clearQueueText} srText={clearQueueSrText} align="end">
          {(tipProps) => (
            <IconButton
              size="sm"
              variant="ghost"
              data-bar-key="clear-queue"
              label="Clear queue"
              title={undefined}
              disabled={clearingQueue}
              onClick={onClearQueue}
              {...tipProps}
              className="size-10 min-h-[40px] min-w-[40px] border border-line-strong bg-surface-2 text-text"
            >
              {clearingQueue ? (
                <span className="fc-busy" aria-hidden="true" />
              ) : (
                <XCircle size={17} aria-hidden="true" />
              )}
            </IconButton>
          )}
        </ActionTooltip>
      </div>
    </>
  )
}
