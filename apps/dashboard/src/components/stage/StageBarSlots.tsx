// Shared single-row button, icon, and tooltip slot primitives for StageBottomBar and its
// off-screen measuring strips so live and measured widths cannot drift.

import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from 'react'
import { IconButton, cx } from '@ferrocast/ui'
import { ActionTooltip } from './StageBarMenus'
import { STAGE_VIEW_TOGGLE_BASE, type StageBarDensity } from './stage-density'

const SINGLE_ROW_CHROME_CLASS =
  'h-12 min-h-[48px] shrink-0 flex-nowrap items-center justify-between gap-1 rounded-panel border border-line bg-surface-1 px-2 py-0'
export const SINGLE_ROW_BAR_CLASS = cx('flex shadow-1', SINGLE_ROW_CHROME_CLASS)
export const SINGLE_ROW_MEASURE_CLASS = cx('inline-flex w-max', SINGLE_ROW_CHROME_CLASS)

export const SINGLE_ROW_ICON_BTN_CLASS = 'size-7! min-h-0 min-w-0 border-0 bg-transparent text-icon'
export const SINGLE_ROW_ICON_MEASURE_CLASS = cx(
  'inline-flex shrink-0 items-center justify-center rounded-control',
  SINGLE_ROW_ICON_BTN_CLASS,
)
export const INFOTIP_BOX_CLASS =
  'relative inline-grid size-6 shrink-0 place-items-center rounded-full align-middle after:absolute after:-inset-1.5 after:content-[""]'

export const segToggleClass = (active: boolean, isFull: boolean) =>
  cx(
    STAGE_VIEW_TOGGLE_BASE,
    isFull ? 'gap-1 px-1.5' : 'px-2',
    active
      ? 'bg-accent-soft text-text shadow-[inset_0_0_0_1px_var(--fc-accent-line)]'
      : 'bg-transparent text-text-2 hover:bg-surface-3 hover:text-text',
  )

export const sendBtnExtraClass = (mode: StageBarDensity) =>
  mode === 'stacked'
    ? 'h-[42px]! min-h-[40px] shrink-0 rounded-[8px]! bg-surface-2! px-2! text-[12.5px]! font-medium! hover:bg-surface-3!'
    : cx(
        'h-8! min-h-0 shrink-0 rounded-[8px]! bg-surface-2! text-[12.5px]! font-medium! hover:bg-surface-3!',
        mode === 'full' ? 'px-1.5!' : 'px-2!',
      )

export function RowSlotButton({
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

export function RowIconSlot({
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

export function RowTooltipWrap({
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
