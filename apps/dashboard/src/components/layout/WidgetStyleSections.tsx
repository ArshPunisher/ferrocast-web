// Collapsible Style inspector sections: Text, Colours, Box, Bar, and Motion.

import type { MutableRefObject } from 'react'
import { Play, Plus } from '@phosphor-icons/react'
import type { Widget, WidgetAnim, WidgetStyle } from '@ferrocast/api'
import {
  WIDGET_ANIMS,
  WIDGET_SHADOWS,
  WIDGET_STYLE_ANIM_MS_MAX,
  WIDGET_STYLE_ANIM_MS_MIN,
  WIDGET_STYLE_BAR_HEIGHT_MAX,
  WIDGET_STYLE_BAR_HEIGHT_MIN,
  WIDGET_STYLE_BORDER_WIDTH_MAX,
  WIDGET_STYLE_BORDER_WIDTH_MIN,
  WIDGET_STYLE_FONT_SIZE_MAX,
  WIDGET_STYLE_FONT_SIZE_MIN,
  WIDGET_STYLE_OUTLINE_WIDTH_MAX,
  WIDGET_STYLE_OUTLINE_WIDTH_MIN,
  WIDGET_STYLE_RADIUS_MAX,
  WIDGET_STYLE_RADIUS_MIN,
  type ResolvedWidgetStyle,
  type WidgetStyleColorKey,
} from '@ferrocast/designs/widget-themes'
import { fontStack } from '@ferrocast/overlays'
import { Button, Select, Switch, cx } from '@ferrocast/ui'
import { FontPicker } from '../design/FontPicker'
import {
  ANIM_LABEL,
  ColorSwatchTile,
  CustomFontField,
  FontRoleSelect,
  QUICK_FONTS,
  SHADOW_LABEL,
  StyleSection,
  StyleSliderRow,
  type ColorFieldSpec,
  type StyleSectionId,
} from './WidgetStylePrimitives'

export function WidgetStyleSections({
  w,
  baseId,
  disabled,
  compact,
  openSections,
  onToggleSection,
  fontTrayOpen,
  onToggleFontTray,
  resolved,
  styleCfg,
  titleDefaultFont,
  valueDefaultFont,
  baseColorSpecs,
  openColorKey,
  swatchRefs,
  onToggleColorKey,
  supportsGoalBar,
  supportsTitleValue,
  supportsUppercase,
  customFontActive,
  footerBtnHeight,
  onUpdateStyle,
  onPreviewMotion,
}: {
  w: Widget
  baseId: string
  disabled: boolean
  compact: boolean
  openSections: Record<StyleSectionId, boolean>
  onToggleSection: (section: StyleSectionId) => void
  fontTrayOpen: boolean
  onToggleFontTray: () => void
  resolved: ResolvedWidgetStyle
  styleCfg: WidgetStyle | undefined
  titleDefaultFont: string
  valueDefaultFont: string
  baseColorSpecs: readonly ColorFieldSpec[]
  openColorKey: WidgetStyleColorKey | null
  swatchRefs: MutableRefObject<Partial<Record<WidgetStyleColorKey, HTMLButtonElement | null>>>
  onToggleColorKey: (key: WidgetStyleColorKey) => void
  supportsGoalBar: boolean
  supportsTitleValue: boolean
  supportsUppercase: boolean
  customFontActive: boolean
  footerBtnHeight: string
  onUpdateStyle: (
    patch: Partial<Record<keyof WidgetStyle, WidgetStyle[keyof WidgetStyle] | undefined>>,
    opts?: { merge?: boolean },
  ) => void
  onPreviewMotion?: (() => void) | undefined
}) {
  return (
    <>
      <StyleSection
        id={`${baseId}-sec-text`}
        title="Text"
        open={openSections.text}
        compact={compact}
        onToggle={() => onToggleSection('text')}
      >
        <div className="flex flex-col gap-1.5" role="group" aria-label="Font">
          <span className="text-[12.5px] font-medium text-text-2">Font</span>
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_FONTS.map((family) => {
              const active = resolved.font === family
              return (
                <button
                  key={family}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateStyle({ font: family })}
                  style={{ fontFamily: fontStack(family) }}
                  className={cx(
                    'fc-press flex min-h-9 min-w-0 items-center truncate rounded-control border px-2 py-1 text-left text-[12px] font-semibold transition-colors',
                    'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                    compact && 'min-h-10',
                    active
                      ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text'
                      : 'border-line bg-inset text-text-2 hover:border-line-strong hover:text-text',
                  )}
                >
                  <span className="truncate">{family}</span>
                </button>
              )
            })}
            <button
              type="button"
              aria-expanded={fontTrayOpen}
              title={customFontActive ? `Your font: ${resolved.font}` : 'Choose another font'}
              onClick={onToggleFontTray}
              className={cx(
                'fc-press flex min-h-9 min-w-0 flex-col justify-center rounded-control border px-2 py-1 text-left transition-colors',
                'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                compact && 'min-h-10',
                customFontActive || fontTrayOpen
                  ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text'
                  : 'border-line bg-inset text-text-2 hover:border-line-strong hover:text-text',
              )}
            >
              {customFontActive ? (
                <>
                  <span className="text-[10px] leading-tight font-medium text-text-3">
                    + Your font
                  </span>
                  <span className="block w-full truncate text-[11.5px] leading-tight font-semibold text-text">
                    {resolved.font}
                  </span>
                </>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1 text-[12px] font-semibold">
                  <Plus size={13} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">Your font</span>
                </span>
              )}
            </button>
          </div>
          {fontTrayOpen && (
            <div className="mt-1 flex flex-col gap-3 rounded-control border border-line bg-surface-1 p-2.5">
              <FontPicker
                value={resolved.font}
                sample="Abc 123"
                shownElsewhere={QUICK_FONTS}
                onPick={(family) => onUpdateStyle({ font: family })}
              />
              <CustomFontField
                key={w.id}
                label="Custom font name"
                placeholder={resolved.font}
                compact={compact}
                onCommit={(family) => onUpdateStyle({ font: family })}
              />
            </div>
          )}
        </div>

        <StyleSliderRow
          id={`${baseId}-font-size`}
          label="Text size"
          rangeLabel={`${WIDGET_STYLE_FONT_SIZE_MIN} - ${WIDGET_STYLE_FONT_SIZE_MAX} px`}
          value={resolved.font_size}
          min={WIDGET_STYLE_FONT_SIZE_MIN}
          max={WIDGET_STYLE_FONT_SIZE_MAX}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => onUpdateStyle({ font_size: next }, { merge })}
          onNumberCommit={(next) => onUpdateStyle({ font_size: next }, { merge: true })}
        />

        {supportsUppercase && (
          <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-surface-1/60 px-2.5 py-2">
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-text">ALL CAPS</div>
              <div className="text-[11.5px] text-text-3">
                {w.kind === 'goal'
                  ? 'Uppercase goal title and numbers'
                  : 'Uppercase widget titles and headings'}
              </div>
            </div>
            <Switch
              label="ALL CAPS"
              hideLabel
              checked={resolved.uppercase}
              disabled={disabled}
              onChange={(uppercase) => onUpdateStyle({ uppercase })}
            />
          </div>
        )}

        {supportsTitleValue && (
          <>
            <div className="flex flex-col gap-2.5 border-t border-line pt-2.5">
              <span className="text-[12px] font-semibold text-text">Title</span>
              <FontRoleSelect
                key={`${w.id}-title`}
                id={`${baseId}-title-font`}
                label="Title font"
                defaultLabel={`Match widget font (${titleDefaultFont})`}
                overrideValue={styleCfg?.title_font}
                placeholder={titleDefaultFont}
                compact={compact}
                onChange={(title_font) => onUpdateStyle({ title_font })}
              />
              <ColorSwatchTile
                spec={{ key: 'title_color', label: 'Title' }}
                value={resolved.title_color}
                active={openColorKey === 'title_color'}
                disabled={disabled}
                compact={compact}
                buttonRef={(el) => {
                  swatchRefs.current.title_color = el
                }}
                onClick={() => onToggleColorKey('title_color')}
              />
              <StyleSliderRow
                id={`${baseId}-title-size`}
                label="Title size"
                rangeLabel={`${WIDGET_STYLE_FONT_SIZE_MIN} - ${WIDGET_STYLE_FONT_SIZE_MAX} px`}
                value={resolved.title_size}
                min={WIDGET_STYLE_FONT_SIZE_MIN}
                max={WIDGET_STYLE_FONT_SIZE_MAX}
                disabled={disabled}
                compact={compact}
                onSliderChange={(next, merge) => onUpdateStyle({ title_size: next }, { merge })}
                onNumberCommit={(next) => onUpdateStyle({ title_size: next }, { merge: true })}
              />
            </div>

            <div className="flex flex-col gap-2.5 border-t border-line pt-2.5">
              <span className="text-[12px] font-semibold text-text">Numbers</span>
              <FontRoleSelect
                key={`${w.id}-value`}
                id={`${baseId}-value-font`}
                label="Numbers font"
                defaultLabel={`Default (${valueDefaultFont})`}
                overrideValue={styleCfg?.value_font}
                placeholder={valueDefaultFont}
                compact={compact}
                onChange={(value_font) => onUpdateStyle({ value_font })}
              />
              <ColorSwatchTile
                spec={{ key: 'value_color', label: 'Numbers' }}
                value={resolved.value_color}
                active={openColorKey === 'value_color'}
                disabled={disabled}
                compact={compact}
                buttonRef={(el) => {
                  swatchRefs.current.value_color = el
                }}
                onClick={() => onToggleColorKey('value_color')}
              />
              <StyleSliderRow
                id={`${baseId}-value-size`}
                label="Numbers size"
                rangeLabel={`${WIDGET_STYLE_FONT_SIZE_MIN} - ${WIDGET_STYLE_FONT_SIZE_MAX} px`}
                value={resolved.value_size}
                min={WIDGET_STYLE_FONT_SIZE_MIN}
                max={WIDGET_STYLE_FONT_SIZE_MAX}
                disabled={disabled}
                compact={compact}
                onSliderChange={(next, merge) => onUpdateStyle({ value_size: next }, { merge })}
                onNumberCommit={(next) => onUpdateStyle({ value_size: next }, { merge: true })}
              />
            </div>
          </>
        )}
      </StyleSection>

      <StyleSection
        id={`${baseId}-sec-colours`}
        title="Colours"
        open={openSections.colours}
        compact={compact}
        onToggle={() => onToggleSection('colours')}
      >
        <div className="grid grid-cols-2 gap-2">
          {baseColorSpecs.map((spec) => (
            <ColorSwatchTile
              key={spec.key}
              spec={spec}
              value={resolved[spec.key]}
              active={openColorKey === spec.key}
              disabled={disabled}
              compact={compact}
              buttonRef={(el) => {
                swatchRefs.current[spec.key] = el
              }}
              onClick={() => onToggleColorKey(spec.key)}
            />
          ))}
        </div>
      </StyleSection>

      <StyleSection
        id={`${baseId}-sec-box`}
        title="Box"
        open={openSections.box}
        compact={compact}
        onToggle={() => onToggleSection('box')}
      >
        <StyleSliderRow
          id={`${baseId}-radius`}
          label="Corner roundness"
          rangeLabel={`${WIDGET_STYLE_RADIUS_MIN} - ${WIDGET_STYLE_RADIUS_MAX} px`}
          value={resolved.radius}
          min={WIDGET_STYLE_RADIUS_MIN}
          max={WIDGET_STYLE_RADIUS_MAX}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => onUpdateStyle({ radius: next }, { merge })}
          onNumberCommit={(next) => onUpdateStyle({ radius: next }, { merge: true })}
        />

        <StyleSliderRow
          id={`${baseId}-border-width`}
          label="Border width"
          rangeLabel={`${WIDGET_STYLE_BORDER_WIDTH_MIN} - ${WIDGET_STYLE_BORDER_WIDTH_MAX} px`}
          value={resolved.border_width}
          min={WIDGET_STYLE_BORDER_WIDTH_MIN}
          max={WIDGET_STYLE_BORDER_WIDTH_MAX}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => onUpdateStyle({ border_width: next }, { merge })}
          onNumberCommit={(next) => onUpdateStyle({ border_width: next }, { merge: true })}
        />

        <ColorSwatchTile
          spec={{ key: 'border', label: 'Border' }}
          value={resolved.border}
          active={openColorKey === 'border'}
          disabled={disabled}
          compact={compact}
          buttonRef={(el) => {
            swatchRefs.current.border = el
          }}
          onClick={() => onToggleColorKey('border')}
        />

        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-text-2">Shadow</span>
          <div role="group" aria-label="Shadow" className="grid grid-cols-3 gap-1.5">
            {WIDGET_SHADOWS.map((sh) => {
              const active = resolved.shadow === sh
              return (
                <button
                  key={sh}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateStyle({ shadow: sh })}
                  className={cx(
                    'fc-press flex items-center justify-center rounded-control border px-2 py-1.5 text-[12px] font-semibold transition-colors',
                    'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    compact && 'min-h-10',
                    active
                      ? 'border-[var(--fc-accent-line)] bg-[var(--fc-accent-soft)] text-text'
                      : 'border-line bg-inset text-text-2 hover:border-line-strong hover:text-text',
                  )}
                >
                  {SHADOW_LABEL[sh]}
                </button>
              )
            })}
          </div>
        </div>

        <ColorSwatchTile
          spec={{ key: 'shadow_color', label: 'Shadow' }}
          value={resolved.shadow_color}
          active={openColorKey === 'shadow_color'}
          disabled={disabled}
          compact={compact}
          buttonRef={(el) => {
            swatchRefs.current.shadow_color = el
          }}
          onClick={() => onToggleColorKey('shadow_color')}
        />

        <StyleSliderRow
          id={`${baseId}-outline-width`}
          label="Outline width"
          rangeLabel={`${WIDGET_STYLE_OUTLINE_WIDTH_MIN} - ${WIDGET_STYLE_OUTLINE_WIDTH_MAX} px`}
          value={resolved.outline_width}
          min={WIDGET_STYLE_OUTLINE_WIDTH_MIN}
          max={WIDGET_STYLE_OUTLINE_WIDTH_MAX}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => onUpdateStyle({ outline_width: next }, { merge })}
          onNumberCommit={(next) => onUpdateStyle({ outline_width: next }, { merge: true })}
        />

        <ColorSwatchTile
          spec={{ key: 'outline', label: 'Outline' }}
          value={resolved.outline}
          active={openColorKey === 'outline'}
          disabled={disabled}
          compact={compact}
          buttonRef={(el) => {
            swatchRefs.current.outline = el
          }}
          onClick={() => onToggleColorKey('outline')}
        />
      </StyleSection>

      {supportsGoalBar && (
        <StyleSection
          id={`${baseId}-sec-bar`}
          title="Bar"
          open={openSections.bar}
          compact={compact}
          onToggle={() => onToggleSection('bar')}
        >
          <StyleSliderRow
            id={`${baseId}-bar-height`}
            label="Bar height"
            rangeLabel={`${WIDGET_STYLE_BAR_HEIGHT_MIN} - ${WIDGET_STYLE_BAR_HEIGHT_MAX} px`}
            value={resolved.bar_height}
            min={WIDGET_STYLE_BAR_HEIGHT_MIN}
            max={WIDGET_STYLE_BAR_HEIGHT_MAX}
            disabled={disabled}
            compact={compact}
            onSliderChange={(next, merge) => onUpdateStyle({ bar_height: next }, { merge })}
            onNumberCommit={(next) => onUpdateStyle({ bar_height: next }, { merge: true })}
          />
        </StyleSection>
      )}

      <StyleSection
        id={`${baseId}-sec-motion`}
        title="Motion"
        open={openSections.motion}
        compact={compact}
        onToggle={() => onToggleSection('motion')}
      >
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={`${baseId}-enter`} className="text-[12px] font-medium text-text-2">
              Enter
            </label>
            <Select
              id={`${baseId}-enter`}
              value={resolved.enter}
              onChange={(e) => onUpdateStyle({ enter: e.target.value as WidgetAnim })}
              className={compact ? 'min-h-10' : 'h-8 text-[13px]'}
            >
              {WIDGET_ANIMS.map((a) => (
                <option key={a} value={a}>
                  {ANIM_LABEL[a]}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`${baseId}-exit`} className="text-[12px] font-medium text-text-2">
              Exit
            </label>
            <Select
              id={`${baseId}-exit`}
              value={resolved.exit}
              onChange={(e) => onUpdateStyle({ exit: e.target.value as WidgetAnim })}
              className={compact ? 'min-h-10' : 'h-8 text-[13px]'}
            >
              {WIDGET_ANIMS.map((a) => (
                <option key={a} value={a}>
                  {ANIM_LABEL[a]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <StyleSliderRow
          id={`${baseId}-anim-ms`}
          label="Speed"
          rangeLabel={`${WIDGET_STYLE_ANIM_MS_MIN} - ${WIDGET_STYLE_ANIM_MS_MAX} ms`}
          value={resolved.anim_ms}
          min={WIDGET_STYLE_ANIM_MS_MIN}
          max={WIDGET_STYLE_ANIM_MS_MAX}
          step={50}
          disabled={disabled}
          compact={compact}
          onSliderChange={(next, merge) => onUpdateStyle({ anim_ms: next }, { merge })}
          onNumberCommit={(next) => onUpdateStyle({ anim_ms: next }, { merge: true })}
        />

        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={<Play size={14} weight="fill" aria-hidden="true" />}
          disabled={
            disabled || !onPreviewMotion || (resolved.enter === 'none' && resolved.exit === 'none')
          }
          onClick={onPreviewMotion}
          className={cx('w-full whitespace-nowrap', footerBtnHeight)}
        >
          Preview motion
        </Button>
      </StyleSection>
    </>
  )
}
