import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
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
  SlidersHorizontal,
  XCircle,
} from '@phosphor-icons/react'
import { KIND_LABEL } from '@ferrocast/api'
import { Button, IconButton, InfoTip, buttonStyle, cx, useToastAvoid } from '@ferrocast/ui'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from './backdrop'
import type { ZoomMode } from './geometry'
import {
  ActionTooltip,
  BACKDROP_SWATCH_STYLE,
  StageBackdropMenu,
  StageEventMenu,
  StageZoomMenu,
} from './StageBarMenus'
import {
  STAGE_VIEW_TOGGLE_BASE,
  StageBarDensityContext,
  readFallbackStageBarDensity,
  useStageBarDensityControl,
  useStageBarDensityFreeze,
  type StageBarDensity,
} from './stage-density'
import { StageViewSheet } from './StageViewSheet'

export {
  StageBarDensityContext,
  StageBarDensityProvider,
  useStageBarDensity,
  type StageBarDensity,
} from './stage-density'

/** Width margin (px) required when upgrading to a richer density to prevent boundary flicker. */
const DENSITY_HYSTERESIS_PX = 8
/** Safety margin (px) when comparing measured single-row width against available container width. */
const MEASURE_SAFETY_PX = 4

const SINGLE_ROW_CHROME_CLASS =
  'h-12 min-h-[48px] shrink-0 flex-nowrap items-center justify-between gap-1 rounded-panel border border-line bg-surface-1 px-2 py-0'
const SINGLE_ROW_BAR_CLASS = cx('flex shadow-1', SINGLE_ROW_CHROME_CLASS)
const SINGLE_ROW_MEASURE_CLASS = cx('inline-flex w-max', SINGLE_ROW_CHROME_CLASS)

const SINGLE_ROW_ICON_BTN_CLASS = 'size-7! min-h-0 min-w-0 border-0 bg-transparent text-icon'
const SINGLE_ROW_ICON_MEASURE_CLASS = cx(
  'inline-flex shrink-0 items-center justify-center rounded-control',
  SINGLE_ROW_ICON_BTN_CLASS,
)
const INFOTIP_BOX_CLASS =
  'relative inline-grid size-6 shrink-0 place-items-center rounded-full align-middle after:absolute after:-inset-1.5 after:content-[""]'

const FALLBACK_KEY_MAP: Readonly<Record<string, readonly string[]>> = {
  preview: ['view'],
  grid: ['view'],
  snap: ['view'],
  backdrop: ['view'],
  view: ['preview'],
  shortcuts: ['zoom-in', 'zoom-presets', 'view'],
  'broadcast-info': ['clear-queue', 'send', 'test', 'view'],
}

function hasOpenOverlay(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"]') !==
      null
  )
}

const segToggleClass = (active: boolean, isFull: boolean) =>
  cx(
    STAGE_VIEW_TOGGLE_BASE,
    isFull ? 'gap-1 px-1.5' : 'px-2',
    active
      ? 'bg-accent-soft text-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)]'
      : 'bg-transparent text-text-2 hover:bg-surface-3 hover:text-text',
  )

const sendBtnExtraClass = (mode: StageBarDensity) =>
  mode === 'stacked'
    ? 'h-[42px]! min-h-[40px] shrink-0 rounded-[8px]! bg-surface-2! px-2! text-[12.5px]! font-medium! hover:bg-surface-3!'
    : cx(
        'h-8! min-h-0 shrink-0 rounded-[8px]! bg-surface-2! text-[12.5px]! font-medium! hover:bg-surface-3!',
        mode === 'full' ? 'px-1.5!' : 'px-2!',
      )

function RowSlotButton({
  measure,
  barKey,
  className,
  children,
  buttonRef,
  label,
  title,
  pressed,
  disabled,
  hasPopup,
  expanded,
  describedBy,
  onClick,
  onKeyDown,
}: {
  measure: boolean
  barKey: string
  className: string
  children: ReactNode
  buttonRef?: RefObject<HTMLButtonElement | null> | undefined
  label?: string | undefined
  title?: string | undefined
  pressed?: boolean | undefined
  disabled?: boolean | undefined
  hasPopup?: 'menu' | 'dialog' | undefined
  expanded?: boolean | undefined
  describedBy?: string | undefined
  onClick?: (() => void) | undefined
  onKeyDown?: ((e: ReactKeyboardEvent<HTMLButtonElement>) => void) | undefined
}) {
  if (measure) {
    return <span className={className}>{children}</span>
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      data-bar-key={barKey}
      aria-label={label}
      aria-pressed={pressed}
      aria-haspopup={hasPopup}
      aria-expanded={expanded}
      aria-describedby={describedBy}
      title={title}
      disabled={disabled}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={className}
    >
      {children}
    </button>
  )
}

function RowIconSlot({
  measure,
  barKey,
  label,
  title,
  disabled,
  describedBy,
  onClick,
  children,
}: {
  measure: boolean
  barKey: string
  label: string
  title?: string | undefined
  disabled?: boolean
  describedBy?: string | undefined
  onClick: () => void
  children: ReactNode
}) {
  if (measure) {
    return <span className={SINGLE_ROW_ICON_MEASURE_CLASS}>{children}</span>
  }
  return (
    <IconButton
      size="sm"
      variant="ghost"
      data-bar-key={barKey}
      label={label}
      title={title}
      disabled={disabled}
      aria-describedby={describedBy}
      onClick={onClick}
      className={SINGLE_ROW_ICON_BTN_CLASS}
    >
      {children}
    </IconButton>
  )
}

function RowTooltipWrap({
  measure,
  text,
  srText,
  align,
  compactOnly,
  children,
}: {
  measure: boolean
  text: string
  srText?: string | undefined
  align?: 'start' | 'end' | 'center'
  compactOnly?: boolean
  children: (tipProps: { 'aria-describedby'?: string }) => ReactNode
}) {
  if (measure) {
    return <span className="relative inline-flex shrink-0">{children({})}</span>
  }
  return (
    <ActionTooltip
      text={text}
      srText={srText}
      {...(align ? { align } : {})}
      {...(compactOnly !== undefined ? { compactOnly } : {})}
    >
      {children}
    </ActionTooltip>
  )
}

interface SingleRowControlsProps {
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

function SingleRowControls({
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

export interface StageBottomBarProps {
  preview: boolean
  onTogglePreview: () => void
  showGrid: boolean
  onToggleGrid: () => void
  snapEnabled: boolean
  onToggleSnap: () => void
  backdrop: CanvasBackdropId
  onBackdropChange: (next: CanvasBackdropId) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  zoom: ZoomMode
  zoomPercent: number
  fitScale: number
  canZoomIn?: boolean | undefined
  canZoomOut?: boolean | undefined
  onZoomChange: (next: ZoomMode) => void
  onZoomStep: (dir: 'in' | 'out') => void
  testKind: string
  onTestKindChange: (kind: string) => void
  onTestInEditor: (kind: string) => void
  onSendToStream: (kind: string) => void
  sendingToStream: boolean
  onClearQueue: () => void
  clearingQueue: boolean
  queueCount: number
}

/**
 * Self-measuring Option A toolbar below the Stage workspace:
 * - `'full'`: single 48 px row with full labels across VIEW | ZOOM | ALERTS.
 * - `'compact'`: single 48 px row with icon-only Preview/Grid/Snap, swatch-only backdrop, and 'Send'.
 * - `'stacked'`: two-row phone/narrow layout with >= 40 px tap targets and View bottom sheet.
 */
export function StageBottomBar({
  preview,
  onTogglePreview,
  showGrid,
  onToggleGrid,
  snapEnabled,
  onToggleSnap,
  backdrop,
  onBackdropChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  zoomPercent,
  fitScale,
  canZoomIn = true,
  canZoomOut = true,
  onZoomChange,
  onZoomStep,
  testKind,
  onTestKindChange,
  onTestInEditor,
  onSendToStream,
  sendingToStream,
  onClearQueue,
  clearingQueue,
  queueCount,
}: StageBottomBarProps) {
  const {
    density: parentDensity,
    setDensity: setParentDensity,
    frozen: parentFrozen,
  } = useStageBarDensityControl()
  const [density, setDensity] = useState<StageBarDensity>(() => parentDensity)
  const densityRef = useRef(density)
  densityRef.current = density

  const [backdropMenuOpen, setBackdropMenuOpen] = useState(false)
  const [backdropOpenFocus, setBackdropOpenFocus] = useState<'checked' | 'last'>('checked')
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false)
  const [zoomOpenFocus, setZoomOpenFocus] = useState<'checked' | 'last'>('checked')
  const [eventMenuOpen, setEventMenuOpen] = useState(false)
  const [eventOpenFocus, setEventOpenFocus] = useState<'checked' | 'last'>('checked')
  const [viewSheetOpen, setViewSheetOpen] = useState(false)

  const localFrozen = backdropMenuOpen || zoomMenuOpen || eventMenuOpen || viewSheetOpen
  useStageBarDensityFreeze(localFrozen)
  const isFrozen = Boolean(parentFrozen) || localFrozen
  const isFrozenRef = useRef(isFrozen)
  isFrozenRef.current = isFrozen

  const containerRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  useToastAvoid(toolbarRef, true, [density])
  const pendingFocusKeyRef = useRef<string | null>(null)
  const fullMeasureRef = useRef<HTMLDivElement>(null)
  const compactMeasureRef = useRef<HTMLDivElement>(null)
  const measuredWidthsRef = useRef<{ full: number; compact: number } | null>(null)
  const hasMeasuredRef = useRef(false)
  const pendingEvalRef = useRef(false)
  const pendingNoHysteresisRef = useRef(false)

  const backdropBtnRef = useRef<HTMLButtonElement>(null)
  const zoomBtnRef = useRef<HTMLButtonElement>(null)
  const eventBtnRef = useRef<HTMLButtonElement>(null)
  const viewSheetBtnRef = useRef<HTMLButtonElement>(null)

  const activeBackdrop = CANVAS_BACKDROPS.find((b) => b.id === backdrop) ?? CANVAS_BACKDROPS[0]!
  const fitPercent = Math.round(fitScale * 100)
  const testKindLabel = KIND_LABEL[testKind] ?? testKind
  const clearQueueText = queueCount > 0 ? `Clear queue (${queueCount})` : 'Clear queue'
  const clearQueueSrText = queueCount > 0 ? `Clear queue (${queueCount})` : undefined
  const sendSrText =
    queueCount > 0
      ? `Send alert to stream overlays (${queueCount} queued)`
      : 'Send alert to stream overlays'

  const measureContentWidths = useCallback(() => {
    const fullEl = fullMeasureRef.current
    const compactEl = compactMeasureRef.current
    if (!fullEl || !compactEl) return null
    const fullW = fullEl.getBoundingClientRect().width
    const compactW = compactEl.getBoundingClientRect().width
    if (!(fullW > 0) || !(compactW > 0)) return null
    const widths = {
      full: Math.ceil(fullW) + MEASURE_SAFETY_PX,
      compact: Math.ceil(compactW) + MEASURE_SAFETY_PX,
    }
    measuredWidthsRef.current = widths
    return widths
  }, [])

  const evaluateDensity = useCallback(
    (applyHysteresis: boolean, forceRemeasure: boolean) => {
      const container = containerRef.current
      if (!container) return
      const rawW = container.getBoundingClientRect().width
      if (!(rawW > 0)) return
      const availableW = Math.floor(rawW)

      const widths =
        forceRemeasure || !measuredWidthsRef.current
          ? measureContentWidths()
          : measuredWidthsRef.current
      if (!widths) return

      const current = densityRef.current
      const useHysteresis = applyHysteresis && hasMeasuredRef.current

      const fullThreshold =
        useHysteresis && current !== 'full' ? widths.full + DENSITY_HYSTERESIS_PX : widths.full
      const compactThreshold =
        useHysteresis && current === 'stacked'
          ? widths.compact + DENSITY_HYSTERESIS_PX
          : widths.compact

      let next: StageBarDensity
      if (availableW >= fullThreshold) {
        next = 'full'
      } else if (availableW >= compactThreshold) {
        next = 'compact'
      } else {
        next = 'stacked'
      }

      if (hasMeasuredRef.current && (isFrozenRef.current || hasOpenOverlay())) {
        if (next !== current) {
          pendingEvalRef.current = true
          if (!applyHysteresis) pendingNoHysteresisRef.current = true
        }
        return
      }

      hasMeasuredRef.current = true
      pendingEvalRef.current = false
      pendingNoHysteresisRef.current = false

      if (next !== current) {
        const barEl = toolbarRef.current
        const activeEl = typeof document !== 'undefined' ? document.activeElement : null
        if (barEl && activeEl instanceof HTMLElement && barEl.contains(activeEl)) {
          pendingFocusKeyRef.current =
            activeEl.getAttribute('data-bar-key') ??
            activeEl.closest<HTMLElement>('[data-bar-key]')?.getAttribute('data-bar-key') ??
            null
        }
        densityRef.current = next
        setDensity(next)
      }
    },
    [measureContentWidths],
  )

  useLayoutEffect(() => {
    const container = containerRef.current
    const rawW = container?.getBoundingClientRect().width ?? 0
    const widths = measureContentWidths()
    if (rawW > 0 && widths) {
      evaluateDensity(true, false)
    } else if (!hasMeasuredRef.current) {
      const fallback = readFallbackStageBarDensity()
      if (fallback !== densityRef.current) {
        densityRef.current = fallback
        setDensity(fallback)
      }
    }
  }, [
    activeBackdrop.label,
    zoomPercent,
    testKindLabel,
    queueCount,
    sendingToStream,
    evaluateDensity,
    measureContentWidths,
  ])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let raf = 0
    let cancelled = false
    let lastW = Math.floor(container.getBoundingClientRect().width)

    const scheduleResize = () => {
      if (raf) return
      const run = () => {
        raf = 0
        if (cancelled) return
        const nextW = Math.floor(container.getBoundingClientRect().width)
        if (!(nextW > 0)) return
        if (nextW === lastW && measuredWidthsRef.current) return
        lastW = nextW
        evaluateDensity(true, false)
      }
      if (typeof requestAnimationFrame === 'function') {
        raf = requestAnimationFrame(run)
      } else {
        run()
      }
    }

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(scheduleResize)
      ro.observe(container)
    }

    const onFontUpdate = () => {
      if (!cancelled) evaluateDensity(false, true)
    }
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (fonts) {
      void fonts.ready.then(onFontUpdate)
      fonts.addEventListener?.('loadingdone', onFontUpdate)
    }

    return () => {
      cancelled = true
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      ro?.disconnect()
      fonts?.removeEventListener?.('loadingdone', onFontUpdate)
    }
  }, [evaluateDensity])

  useEffect(() => {
    if (isFrozen || hasOpenOverlay()) return
    if (pendingEvalRef.current) {
      evaluateDensity(!pendingNoHysteresisRef.current, false)
    }
  }, [isFrozen, evaluateDensity])

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return
    const checkThaw = () => {
      if (!pendingEvalRef.current || isFrozenRef.current || hasOpenOverlay()) return
      evaluateDensity(!pendingNoHysteresisRef.current, false)
    }
    const mo = new MutationObserver(checkThaw)
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'role'],
    })
    return () => mo.disconnect()
  }, [evaluateDensity])

  useLayoutEffect(() => {
    setParentDensity?.(density)
  }, [density, setParentDensity])

  useLayoutEffect(() => {
    const pending = pendingFocusKeyRef.current
    pendingFocusKeyRef.current = null
    if (!pending) return
    const barEl = toolbarRef.current
    if (!barEl) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    if (active && active !== document.body && barEl.contains(active)) return
    const candidates = [pending, ...(FALLBACK_KEY_MAP[pending] ?? [])]
    for (const key of candidates) {
      const matched = barEl.querySelector<HTMLElement>(`[data-bar-key="${key}"]`)
      const target =
        matched && matched.tagName !== 'BUTTON'
          ? matched.querySelector<HTMLElement>('button')
          : matched
      if (target && !(target as HTMLButtonElement).disabled) {
        target.focus({ preventScroll: true })
        break
      }
    }
  }, [density])

  useEffect(() => {
    if (density === 'stacked') {
      setBackdropMenuOpen(false)
    } else {
      setViewSheetOpen(false)
    }
  }, [density])

  const openMenuWithKey = useCallback(
    (e: ReactKeyboardEvent<HTMLButtonElement>, menu: 'backdrop' | 'zoom' | 'event') => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const edge = e.key === 'ArrowUp' ? 'last' : 'checked'
      setBackdropMenuOpen(menu === 'backdrop')
      setZoomMenuOpen(menu === 'zoom')
      setEventMenuOpen(menu === 'event')
      if (menu === 'backdrop') setBackdropOpenFocus(edge)
      if (menu === 'zoom') setZoomOpenFocus(edge)
      if (menu === 'event') setEventOpenFocus(edge)
    },
    [],
  )

  const toggleBackdropMenu = useCallback(() => {
    setZoomMenuOpen(false)
    setEventMenuOpen(false)
    setBackdropOpenFocus('checked')
    setBackdropMenuOpen((v) => !v)
  }, [])

  const closeBackdropMenu = useCallback((restore: boolean) => {
    setBackdropMenuOpen(false)
    if (restore) backdropBtnRef.current?.focus({ preventScroll: true })
  }, [])

  const toggleZoomMenu = useCallback(() => {
    setBackdropMenuOpen(false)
    setEventMenuOpen(false)
    setZoomOpenFocus('checked')
    setZoomMenuOpen((v) => !v)
  }, [])

  const closeZoomMenu = useCallback((restore: boolean) => {
    setZoomMenuOpen(false)
    if (restore) zoomBtnRef.current?.focus({ preventScroll: true })
  }, [])

  const toggleEventMenu = useCallback(() => {
    setBackdropMenuOpen(false)
    setZoomMenuOpen(false)
    setEventOpenFocus('checked')
    setEventMenuOpen((v) => !v)
  }, [])

  const closeEventMenu = useCallback((restore: boolean) => {
    setEventMenuOpen(false)
    if (restore) eventBtnRef.current?.focus({ preventScroll: true })
  }, [])

  const ownDensityContext = useMemo(() => ({ density }), [density])

  const sharedSingleRowProps: Omit<SingleRowControlsProps, 'mode' | 'measure'> = {
    preview,
    onTogglePreview,
    showGrid,
    onToggleGrid,
    snapEnabled,
    onToggleSnap,
    backdrop,
    activeBackdropLabel: activeBackdrop.label,
    onBackdropChange,
    backdropMenuOpen,
    backdropOpenFocus,
    backdropBtnRef,
    onToggleBackdropMenu: toggleBackdropMenu,
    onCloseBackdropMenu: closeBackdropMenu,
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
    onToggleZoomMenu: toggleZoomMenu,
    onCloseZoomMenu: closeZoomMenu,
    testKind,
    testKindLabel,
    onTestKindChange,
    onTestInEditor,
    eventMenuOpen,
    eventOpenFocus,
    eventBtnRef,
    onToggleEventMenu: toggleEventMenu,
    onCloseEventMenu: closeEventMenu,
    onSendToStream,
    sendingToStream,
    sendSrText,
    onClearQueue,
    clearingQueue,
    queueCount,
    clearQueueText,
    clearQueueSrText,
    openMenuWithKey,
  }

  return (
    <StageBarDensityContext.Provider value={ownDensityContext}>
      <div ref={containerRef} className="relative w-full shrink-0">
        {/* Hidden single-row measuring strips using identical components (never drift) */}
        <div
          aria-hidden="true"
          inert
          className="pointer-events-none invisible absolute top-0 left-0 h-0 w-full overflow-hidden"
        >
          <div
            ref={fullMeasureRef}
            data-measure-density="full"
            className={SINGLE_ROW_MEASURE_CLASS}
          >
            <SingleRowControls {...sharedSingleRowProps} mode="full" measure />
          </div>
          <div
            ref={compactMeasureRef}
            data-measure-density="compact"
            className={SINGLE_ROW_MEASURE_CLASS}
          >
            <SingleRowControls {...sharedSingleRowProps} mode="compact" measure />
          </div>
        </div>

        <div
          ref={toolbarRef}
          data-testid="stage-bottom-bar"
          data-density={density}
          role="toolbar"
          aria-label="Scene editor controls"
          className={
            density === 'stacked'
              ? 'flex shrink-0 flex-col gap-2 rounded-panel border border-line bg-surface-1 px-1.5 py-1.5 shadow-1'
              : SINGLE_ROW_BAR_CLASS
          }
        >
          {density === 'stacked' ? (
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
                      onClick={toggleZoomMenu}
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
                    onClose={closeZoomMenu}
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
                  onClick={() => setViewSheetOpen(true)}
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
                    onClick={toggleEventMenu}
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
                  onClose={closeEventMenu}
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
          ) : (
            <SingleRowControls {...sharedSingleRowProps} mode={density} measure={false} />
          )}
        </div>

        <StageViewSheet
          open={viewSheetOpen}
          onClose={() => setViewSheetOpen(false)}
          openerRef={viewSheetBtnRef}
          preview={preview}
          onTogglePreview={onTogglePreview}
          showGrid={showGrid}
          onToggleGrid={onToggleGrid}
          snapEnabled={snapEnabled}
          onToggleSnap={onToggleSnap}
          backdrop={backdrop}
          onBackdropChange={onBackdropChange}
          swatchStyle={BACKDROP_SWATCH_STYLE}
        />
      </div>
    </StageBarDensityContext.Provider>
  )
}
