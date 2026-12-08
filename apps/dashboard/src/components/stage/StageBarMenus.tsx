import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { useState } from 'react'
import { Check } from '@phosphor-icons/react'
import { KIND_LABEL, TESTABLE } from '@ferrocast/api'
import { PopoverSurface, cx, type PopoverAlign } from '@ferrocast/ui'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from './backdrop'
import { ZOOM_PRESETS, type ZoomMode } from './geometry'
import { useStageBarDensity } from './stage-density'
import { focusInitialMenuItem, handleMenuListKeyDown } from './stage-menu'

const ZOOM_LABELS: Record<(typeof ZOOM_PRESETS)[number], string> = {
  fit: 'Fit',
  0.5: '50%',
  1: '100%',
  2: '200%',
}

export const BACKDROP_SWATCH_STYLE: Readonly<Record<CanvasBackdropId, CSSProperties>> = {
  mixed: {
    backgroundImage: 'linear-gradient(155deg, #2b3c5e 0%, #7d6272 52%, #172033 100%)',
  },
  bright: {
    backgroundImage: 'linear-gradient(155deg, #f8fbff 0%, #d4e6f7 55%, #8ba8c8 100%)',
  },
  dark: {
    backgroundImage: 'linear-gradient(155deg, #0b1222 0%, #192b4d 55%, #050811 100%)',
  },
  checker: {
    backgroundImage:
      'repeating-conic-gradient(var(--fc-surface-3) 0% 25%, var(--fc-surface-2) 0% 50%)',
    backgroundSize: '8px 8px',
  },
}

interface StagePopoverMenuProps {
  open: boolean
  onClose: (restoreFocus: boolean) => void
  anchorRef: RefObject<HTMLElement | null>
  label: string
  align?: PopoverAlign
  openFocus?: 'checked' | 'first' | 'last'
  className?: string
  children: ReactNode
}

export function StagePopoverMenu({
  open,
  onClose,
  anchorRef,
  label,
  align = 'start',
  openFocus = 'checked',
  className,
  children,
}: StagePopoverMenuProps) {
  const menuRef = useRef<HTMLElement>(null)

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    handleMenuListKeyDown(e, menuRef.current)
  }

  return (
    <PopoverSurface
      open={open}
      onClose={(reason) =>
        onClose(
          reason === 'escape' ||
            reason === 'tab' ||
            (reason === 'resize' && Boolean(menuRef.current?.contains(document.activeElement))),
        )
      }
      anchorRef={anchorRef}
      surfaceRef={menuRef}
      placement="top"
      align={align}
      gap={8}
      edgePadding={8}
      closeOnTab
      focusOnOpen="surface"
      tabIndex={-1}
      onFocus={(e) => {
        if (e.target === menuRef.current) {
          focusInitialMenuItem(menuRef.current, openFocus)
        }
      }}
      role="menu"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cx(
        'min-w-[10.25rem] rounded-[10px] border border-line-strong bg-surface-1 p-1.5 shadow-pop focus:outline-none',
        className,
      )}
    >
      <div className="flex flex-col gap-0.5">{children}</div>
    </PopoverSurface>
  )
}

export function ActionTooltip({
  text,
  srText,
  align = 'center',
  compactOnly = false,
  children,
}: {
  text: string
  srText?: string | undefined
  align?: PopoverAlign
  compactOnly?: boolean
  children: (triggerProps: { 'aria-describedby'?: string }) => ReactNode
}) {
  const density = useStageBarDensity()
  const wrapRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const tooltipId = useId()

  const canShowTooltip = !compactOnly || density !== 'full'
  const hasStaticSr = Boolean(srText)
  const describedBy = hasStaticSr || open ? tooltipId : undefined

  useEffect(() => {
    if (!canShowTooltip) setOpen(false)
  }, [canShowTooltip])

  return (
    <span
      ref={wrapRef}
      className="relative inline-flex shrink-0"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse' && canShowTooltip) setOpen(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setOpen(false)
      }}
      onFocus={(e) => {
        if (!canShowTooltip) return
        const target = e.target
        if (target instanceof HTMLElement) {
          try {
            if (target.matches(':focus-visible')) setOpen(true)
          } catch {
            setOpen(true)
          }
        }
      }}
      onBlur={() => setOpen(false)}
      onClick={() => setOpen(false)}
    >
      {children(describedBy ? { 'aria-describedby': describedBy } : {})}
      {!open && srText && (
        <span id={tooltipId} className="sr-only">
          {srText}
        </span>
      )}
      <PopoverSurface
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={wrapRef}
        placement="top"
        align={align}
        gap={8}
        edgePadding={8}
        closeOnScroll={false}
        id={tooltipId}
        role="tooltip"
        className="pointer-events-none z-[1000] rounded-[8px] border border-line-strong bg-surface-2 px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-text shadow-pop"
      >
        {text}
      </PopoverSurface>
    </span>
  )
}

export function StageBackdropMenu({
  open,
  onClose,
  anchorRef,
  openFocus,
  backdrop,
  onBackdropChange,
}: {
  open: boolean
  onClose: (restore: boolean) => void
  anchorRef: RefObject<HTMLButtonElement | null>
  openFocus: 'checked' | 'last'
  backdrop: CanvasBackdropId
  onBackdropChange: (next: CanvasBackdropId) => void
}) {
  return (
    <StagePopoverMenu
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      label="Canvas backdrop"
      openFocus={openFocus}
    >
      {CANVAS_BACKDROPS.map((item) => {
        const selected = backdrop === item.id
        return (
          <button
            key={item.id}
            type="button"
            role="menuitemradio"
            aria-checked={selected}
            onClick={() => {
              onBackdropChange(item.id)
              onClose(true)
            }}
            className={cx(
              'flex min-h-8 w-full items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-1 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
              selected ? 'bg-accent-soft text-text' : 'text-text hover:bg-surface-3',
            )}
          >
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-4 shrink-0 rounded-full border border-line-strong"
                style={BACKDROP_SWATCH_STYLE[item.id]}
              />
              <span>{item.label}</span>
            </span>
            <Check
              size={14}
              weight="bold"
              aria-hidden="true"
              className={selected ? 'text-accent-text' : 'invisible'}
            />
          </button>
        )
      })}
    </StagePopoverMenu>
  )
}

export function StageZoomMenu({
  open,
  onClose,
  anchorRef,
  openFocus,
  zoom,
  fitPercent,
  onZoomChange,
}: {
  open: boolean
  onClose: (restore: boolean) => void
  anchorRef: RefObject<HTMLButtonElement | null>
  openFocus: 'checked' | 'last'
  zoom: ZoomMode
  fitPercent: number
  onZoomChange: (next: ZoomMode) => void
}) {
  return (
    <StagePopoverMenu
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      label="Zoom presets"
      align="center"
      openFocus={openFocus}
      className="min-w-[8.5rem]"
    >
      {ZOOM_PRESETS.map((preset) => {
        const active = zoom === preset
        return (
          <button
            key={String(preset)}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            onClick={() => {
              onZoomChange(preset)
              onClose(true)
            }}
            className={cx(
              'flex min-h-8 w-full items-center justify-between gap-3 rounded-[7px] px-2.5 py-1 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
              active ? 'bg-accent-soft text-text' : 'text-text hover:bg-surface-3',
            )}
          >
            <span>{ZOOM_LABELS[preset]}</span>
            {preset === 'fit' ? (
              <span className="font-mono text-[12px] text-text-3 tabular-nums">{fitPercent}%</span>
            ) : (
              <Check
                size={14}
                weight="bold"
                aria-hidden="true"
                className={active ? 'text-accent-text' : 'invisible'}
              />
            )}
          </button>
        )
      })}
    </StagePopoverMenu>
  )
}

export function StageEventMenu({
  open,
  onClose,
  anchorRef,
  openFocus,
  testKind,
  onTestKindChange,
}: {
  open: boolean
  onClose: (restore: boolean) => void
  anchorRef: RefObject<HTMLButtonElement | null>
  openFocus: 'checked' | 'last'
  testKind: string
  onTestKindChange: (kind: string) => void
}) {
  return (
    <StagePopoverMenu
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      label="Alert event types"
      openFocus={openFocus}
    >
      {TESTABLE.map((k) => {
        const selected = testKind === k
        return (
          <button
            key={k}
            type="button"
            role="menuitemradio"
            aria-checked={selected}
            onClick={() => {
              onTestKindChange(k)
              onClose(true)
            }}
            className={cx(
              'flex min-h-8 w-full items-center justify-between gap-2.5 rounded-[7px] px-2.5 py-1 text-left text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
              selected ? 'bg-accent-soft text-text' : 'text-text hover:bg-surface-3',
            )}
          >
            <span>{KIND_LABEL[k] ?? k}</span>
            <Check
              size={14}
              weight="bold"
              aria-hidden="true"
              className={selected ? 'text-accent-text' : 'invisible'}
            />
          </button>
        )
      })}
    </StagePopoverMenu>
  )
}
