// Single-row StageBottomBar controls shared between `'full'` and `'compact'` density strips
// and their off-screen width measurement mirrors.

import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react'
import {
  ArrowArcLeft,
  ArrowArcRight,
  Broadcast,
  CaretDown,
  Eye,
  EyeSlash,
  GridFour,
  Info,
  Keyboard,
  Magnet,
  Minus,
  Play,
  Plus,
  XCircle,
} from '@phosphor-icons/react'
import { Button, InfoTip, buttonStyle, cx } from '@ferrocast/ui'
import type { CanvasBackdropId } from './backdrop'
import type { ZoomMode } from './geometry'
import {
  BACKDROP_SWATCH_STYLE,
  StageBackdropMenu,
  StageEventMenu,
  StageZoomMenu,
} from './StageBarMenus'
import {
  INFOTIP_BOX_CLASS,
  RowIconSlot,
  RowSlotButton,
  RowTooltipWrap,
  segToggleClass,
  sendBtnExtraClass,
} from './StageBarSlots'

export interface SingleRowControlsProps {
  mode: 'full' | 'compact'
  measure: boolean
  preview: boolean
  onTogglePreview: () => void
  showGrid: boolean
  onToggleGrid: () => void
  snapEnabled: boolean
  onToggleSnap: () => void
  backdrop: CanvasBackdropId
  activeBackdropLabel: string
  onBackdropChange: (next: CanvasBackdropId) => void
  backdropMenuOpen: boolean
  backdropOpenFocus: 'checked' | 'last'
  backdropBtnRef: RefObject<HTMLButtonElement | null>
  onToggleBackdropMenu: () => void
  onCloseBackdropMenu: (restore: boolean) => void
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

export function SingleRowControls({
  mode,
  measure,
  preview,
  onTogglePreview,
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  backdrop,
  activeBackdropLabel,
  onBackdropChange,
  backdropMenuOpen,
  backdropOpenFocus,
  backdropBtnRef,
  onToggleBackdropMenu,
  onCloseBackdropMenu,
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
}: SingleRowControlsProps) {
  const isFull = mode === 'full'
  const previewIcon = preview ? (
    <Eye size={14} aria-hidden="true" className="text-accent-text" />
  ) : (
    <EyeSlash size={14} aria-hidden="true" />
  )
  const gridIcon = (
    <GridFour size={14} aria-hidden="true" className={showGrid ? 'text-accent-text' : undefined} />
  )
  const snapIcon = (
    <Magnet size={14} aria-hidden="true" className={snapEnabled ? 'text-accent-text' : undefined} />
  )
  const backdropSwatch = (
    <span
      aria-hidden="true"
      className="size-4 shrink-0 rounded-full border border-line-strong"
      style={BACKDROP_SWATCH_STYLE[backdrop]}
    />
  )
  const backdropBtnClass = cx(
    'fc-press inline-flex shrink-0 items-center justify-center rounded-[8px] border border-line-strong bg-surface-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
    isFull ? 'h-8 w-auto gap-1 px-1.5' : 'size-8 px-0',
  )
  const eventBtnClass = cx(
    'fc-press relative inline-flex h-[30px] shrink-0 items-center justify-between gap-1 rounded-l-[7px] text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
    isFull ? 'px-1.5' : 'px-2',
  )
  const sendClass = sendBtnExtraClass(mode)
  const sendChildren = (
    <>
      <span>{isFull ? 'Send to stream' : 'Send'}</span>
      {queueCount > 0 && (
        <span
          aria-hidden="true"
          className="rounded-full bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text tabular-nums"
        >
          {queueCount}
        </span>
      )}
    </>
  )
  const shortcutsIcon = <Keyboard size={16} weight="bold" aria-hidden="true" />
  const infoIcon = <Info size={16} weight="bold" aria-hidden="true" />

  return (
    <>
      {/* Left: VIEW */}
      <div
        role={measure ? undefined : 'group'}
        aria-label={measure ? undefined : 'Canvas options'}
        className="flex shrink-0 items-center gap-1"
      >
        <div className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2">
          <RowTooltipWrap measure={measure} text="Preview" compactOnly>
            {(tipProps) => (
              <RowSlotButton
                measure={measure}
                barKey="preview"
                label="Preview"
                pressed={preview}
                describedBy={tipProps['aria-describedby']}
                onClick={onTogglePreview}
                className={cx(segToggleClass(preview, isFull), 'rounded-l-[7px]')}
              >
                {previewIcon}
                {isFull && <span>Preview</span>}
              </RowSlotButton>
            )}
          </RowTooltipWrap>
          <RowTooltipWrap measure={measure} text="Grid" compactOnly>
            {(tipProps) => (
              <RowSlotButton
                measure={measure}
                barKey="grid"
                label="Grid"
                pressed={showGrid}
                describedBy={tipProps['aria-describedby']}
                onClick={onToggleGrid}
                className={cx(segToggleClass(showGrid, isFull), 'border-l border-line')}
              >
                {gridIcon}
                {isFull && <span>Grid</span>}
              </RowSlotButton>
            )}
          </RowTooltipWrap>
          <RowTooltipWrap measure={measure} text="Snap" compactOnly>
            {(tipProps) => (
              <RowSlotButton
                measure={measure}
                barKey="snap"
                label="Snap"
                pressed={snapEnabled}
                describedBy={tipProps['aria-describedby']}
                onClick={onToggleSnap}
                className={cx(
                  segToggleClass(snapEnabled, isFull),
                  'rounded-r-[7px] border-l border-line',
                )}
              >
                {snapIcon}
                {isFull && <span>Snap</span>}
              </RowSlotButton>
            )}
          </RowTooltipWrap>
        </div>

        <RowTooltipWrap measure={measure} text={`Backdrop: ${activeBackdropLabel}`} compactOnly>
          {(tipProps) => (
            <RowSlotButton
              measure={measure}
              buttonRef={backdropBtnRef}
              barKey="backdrop"
              hasPopup="menu"
              expanded={backdropMenuOpen}
              label={`Backdrop: ${activeBackdropLabel}`}
              describedBy={tipProps['aria-describedby']}
              onClick={onToggleBackdropMenu}
              onKeyDown={(e) => openMenuWithKey(e, 'backdrop')}
              className={backdropBtnClass}
            >
              {backdropSwatch}
              {isFull && (
                <>
                  <span>{activeBackdropLabel}</span>
                  <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
                </>
              )}
            </RowSlotButton>
          )}
        </RowTooltipWrap>

        {!measure && (
          <StageBackdropMenu
            open={backdropMenuOpen}
            onClose={onCloseBackdropMenu}
            anchorRef={backdropBtnRef}
            openFocus={backdropOpenFocus}
            backdrop={backdrop}
            onBackdropChange={onBackdropChange}
          />
        )}
      </div>

      <div aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />

      {/* Center: ZOOM + History + Shortcuts */}
      <div
        role={measure ? undefined : 'group'}
        aria-label={measure ? undefined : 'History and zoom controls'}
        className="flex min-w-0 shrink-0 items-center gap-1"
      >
        <div className="flex shrink-0 items-center gap-0.5">
          <RowIconSlot
            measure={measure}
            barKey="undo"
            label="Undo"
            title="Undo (Ctrl/Cmd+Z)"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <ArrowArcLeft size={15} aria-hidden="true" />
          </RowIconSlot>
          <RowIconSlot
            measure={measure}
            barKey="redo"
            label="Redo"
            title="Redo (Ctrl/Cmd+Shift+Z)"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <ArrowArcRight size={15} aria-hidden="true" />
          </RowIconSlot>
        </div>

        <div aria-hidden="true" className="h-[18px] w-px shrink-0 bg-line" />

        <div
          role={measure ? undefined : 'group'}
          aria-label={measure ? undefined : 'Zoom'}
          className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2"
        >
          <RowSlotButton
            measure={measure}
            barKey="zoom-out"
            label="Zoom out"
            title="Zoom out (Ctrl/Cmd -)"
            disabled={!canZoomOut}
            onClick={() => onZoomStep('out')}
            className="fc-press relative inline-flex h-[30px] w-6 items-center justify-center rounded-l-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus size={13} weight="bold" aria-hidden="true" />
          </RowSlotButton>
          <RowSlotButton
            measure={measure}
            buttonRef={zoomBtnRef}
            barKey="zoom-presets"
            hasPopup="menu"
            expanded={zoomMenuOpen}
            label={`Zoom presets, ${zoomPercent}%`}
            onClick={onToggleZoomMenu}
            onKeyDown={(e) => openMenuWithKey(e, 'zoom')}
            className="fc-press relative inline-flex h-[30px] min-w-[46px] items-center justify-center gap-0.5 border-x border-line px-1 font-mono text-[13px] font-medium text-text tabular-nums transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <span data-testid={measure ? undefined : 'stage-zoom-percent'}>{zoomPercent}%</span>
            <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
          </RowSlotButton>
          <RowSlotButton
            measure={measure}
            barKey="zoom-in"
            label="Zoom in"
            title="Zoom in (Ctrl/Cmd +)"
            disabled={!canZoomIn}
            onClick={() => onZoomStep('in')}
            className="fc-press relative inline-flex h-[30px] w-6 items-center justify-center rounded-r-[7px] text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={13} weight="bold" aria-hidden="true" />
          </RowSlotButton>
        </div>

        {!measure && (
          <StageZoomMenu
            open={zoomMenuOpen}
            onClose={onCloseZoomMenu}
            anchorRef={zoomBtnRef}
            openFocus={zoomOpenFocus}
            zoom={zoom}
            fitPercent={fitPercent}
            onZoomChange={onZoomChange}
          />
        )}

        {measure ? (
          <span className="relative inline-flex shrink-0">
            <span className={INFOTIP_BOX_CLASS}>{shortcutsIcon}</span>
          </span>
        ) : (
          <span data-bar-key="shortcuts" className="relative inline-flex shrink-0">
            <InfoTip label="Stage keyboard shortcuts" icon={shortcutsIcon} above>
              Drag layers to align with canvas and neighbour guides. Arrow keys nudge 1 px, Shift +
              Arrow nudges 10 px, Alt + Arrow resizes, Delete removes, and Ctrl/Cmd + +, -, or 0
              zooms.
            </InfoTip>
          </span>
        )}
      </div>

      <div aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />

      {/* Right: ALERTS */}
      <div
        role={measure ? undefined : 'group'}
        aria-label={measure ? undefined : 'Alert preview and stream actions'}
        className="flex w-auto shrink-0 items-center gap-1"
      >
        <div className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-line-strong bg-surface-2">
          <RowSlotButton
            measure={measure}
            buttonRef={eventBtnRef}
            barKey="event-select"
            hasPopup="menu"
            expanded={eventMenuOpen}
            label={`Select alert event, ${testKindLabel}`}
            onClick={onToggleEventMenu}
            onKeyDown={(e) => openMenuWithKey(e, 'event')}
            className={eventBtnClass}
          >
            <span>{testKindLabel}</span>
            <CaretDown size={12} aria-hidden="true" className="shrink-0 text-text-3" />
          </RowSlotButton>
          <RowSlotButton
            measure={measure}
            barKey="test"
            onClick={() => onTestInEditor(testKind)}
            className="fc-press relative inline-flex h-[30px] shrink-0 items-center justify-center gap-1 rounded-r-[7px] border-l border-line px-2 text-[12.5px] font-medium whitespace-nowrap text-text transition-colors hover:bg-surface-3 focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            <Play size={11} weight="fill" aria-hidden="true" />
            <span>Test</span>
          </RowSlotButton>
        </div>

        {!measure && (
          <StageEventMenu
            open={eventMenuOpen}
            onClose={onCloseEventMenu}
            anchorRef={eventBtnRef}
            openFocus={eventOpenFocus}
            testKind={testKind}
            onTestKindChange={onTestKindChange}
          />
        )}

        <RowTooltipWrap
          measure={measure}
          text={queueCount > 0 ? `Send to stream (${queueCount})` : 'Send to stream'}
          srText={sendSrText}
          compactOnly
        >
          {(tipProps) =>
            measure ? (
              <span
                className={buttonStyle({
                  variant: 'outline',
                  size: 'xs',
                  busy: sendingToStream,
                  className: sendClass,
                })}
              >
                {sendingToStream ? (
                  <span className="fc-busy" aria-hidden="true" />
                ) : (
                  <Broadcast size={14} aria-hidden="true" />
                )}
                {sendChildren}
              </span>
            ) : (
              <Button
                size="xs"
                variant="outline"
                data-bar-key="send"
                icon={<Broadcast size={14} aria-hidden="true" />}
                busy={sendingToStream}
                onClick={() => onSendToStream(testKind)}
                {...tipProps}
                className={sendClass}
              >
                {sendChildren}
              </Button>
            )
          }
        </RowTooltipWrap>

        <RowTooltipWrap
          measure={measure}
          text={clearQueueText}
          srText={clearQueueSrText}
          align="end"
        >
          {(tipProps) => (
            <RowIconSlot
              measure={measure}
              barKey="clear-queue"
              label="Clear queue"
              title={undefined}
              disabled={clearingQueue}
              describedBy={tipProps['aria-describedby']}
              onClick={onClearQueue}
            >
              {clearingQueue ? (
                <span className="fc-busy" aria-hidden="true" />
              ) : (
                <XCircle size={17} aria-hidden="true" />
              )}
            </RowIconSlot>
          )}
        </RowTooltipWrap>

        {measure ? (
          <span className="relative inline-flex shrink-0">
            <span className={INFOTIP_BOX_CLASS}>{infoIcon}</span>
          </span>
        ) : (
          <span data-bar-key="broadcast-info" className="relative inline-flex shrink-0">
            <InfoTip label="About editor vs live broadcast" icon={infoIcon} above>
              Test previews an alert only inside this editor canvas. Send to stream pushes a real
              test alert through the stream queue to connected overlays.
            </InfoTip>
          </span>
        )}
      </div>
    </>
  )
}
