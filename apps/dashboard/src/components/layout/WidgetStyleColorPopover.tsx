// Colour picker popover for WidgetStylePanel: palette swatches, native picker, hex draft, and opacity.

import { Check, X } from '@phosphor-icons/react'
import { WIDGET_STYLE_PALETTE, type ParsedWidgetColor } from '@ferrocast/designs/widget-themes'
import { IconButton, Input, PopoverSurface, cx } from '@ferrocast/ui'
import { relativeLuminance, type ColorFieldSpec } from './WidgetStylePrimitives'

export function WidgetStyleColorPopover({
  spec,
  anchorEl,
  parsed,
  hexDraft,
  hexError,
  opacityInputId,
  compact,
  onClose,
  onPalettePick,
  onNativeColorChange,
  onHexFocus,
  onHexDraftChange,
  onHexBlur,
  onHexSubmit,
  onOpacityChange,
}: {
  spec: ColorFieldSpec
  anchorEl: HTMLButtonElement | null
  parsed: ParsedWidgetColor
  hexDraft: string
  hexError: string | null
  opacityInputId: string
  compact: boolean
  onClose: (restoreFocus: boolean) => void
  onPalettePick: (hex: string, opacity: number) => void
  onNativeColorChange: (hex: string, opacity: number) => void
  onHexFocus: () => void
  onHexDraftChange: (value: string) => void
  onHexBlur: () => void
  onHexSubmit: () => void
  onOpacityChange: (opacity: number) => void
}) {
  return (
    <PopoverSurface
      open={true}
      onClose={(reason) => onClose(reason === 'escape')}
      anchorEl={anchorEl}
      placement="bottom"
      align="end"
      gap={8}
      focusOnOpen="first"
      role="dialog"
      aria-label={`${spec.label} colour`}
      className="flex w-[min(17.5rem,calc(100vw-24px))] flex-col gap-3 rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13.5px] font-semibold text-text">{spec.label} colour</span>
        <IconButton
          size="sm"
          label="Close colour picker"
          onClick={() => onClose(true)}
          className="min-h-8 min-w-8"
        >
          <X size={14} />
        </IconButton>
      </div>

      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Colour palette">
        {WIDGET_STYLE_PALETTE.map((hex) => {
          const selected = !parsed.isTransparent && parsed.hex === hex
          const checkColor = relativeLuminance(hex) > 0.36 ? '#0f172a' : '#ffffff'
          return (
            <button
              key={hex}
              type="button"
              aria-label={`Select colour ${hex}`}
              aria-pressed={selected}
              onClick={() => {
                const nextOpacity = parsed.opacity === 0 ? 100 : parsed.opacity
                onPalettePick(hex, nextOpacity)
              }}
              style={{ backgroundColor: hex }}
              className={cx(
                'fc-press flex h-8 w-full items-center justify-center rounded-[7px] border transition-transform',
                'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                selected
                  ? 'scale-[1.03] border-accent ring-2 ring-accent/50'
                  : 'border-line-strong hover:scale-[1.03]',
              )}
            >
              {selected && (
                <Check size={14} weight="bold" style={{ color: checkColor }} aria-hidden="true" />
              )}
            </button>
          )
        })}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${spec.label} native colour picker`}
          value={parsed.hex}
          onChange={(e) => {
            const nextOpacity = parsed.opacity === 0 ? 100 : parsed.opacity
            onNativeColorChange(e.target.value, nextOpacity)
          }}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-[7px] border border-line bg-inset p-0.5"
        />
        <Input
          aria-label={`${spec.label} hex colour`}
          value={hexDraft}
          aria-invalid={hexError ? true : undefined}
          onFocus={onHexFocus}
          onChange={(e) => onHexDraftChange(e.target.value)}
          onBlur={onHexBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              onHexSubmit()
            }
          }}
          className="h-9 min-w-0 flex-1 font-mono text-[13px]"
        />
      </div>
      {hexError && (
        <p role="alert" className="m-0 text-[12px] text-danger">
          {hexError}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2 text-[12px]">
          <label htmlFor={opacityInputId} className="font-medium text-text-2">
            Opacity
          </label>
          <span className="font-mono text-text-3 tabular-nums">{parsed.opacity}%</span>
        </div>
        <input
          id={opacityInputId}
          type="range"
          min={0}
          max={100}
          value={parsed.opacity}
          onChange={(e) => onOpacityChange(Number(e.target.value))}
          className={compact ? 'min-h-10 w-full' : 'h-7 w-full'}
        />
      </div>
    </PopoverSurface>
  )
}
