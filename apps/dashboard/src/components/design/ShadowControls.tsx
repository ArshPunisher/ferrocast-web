import { useId, type CSSProperties } from 'react'
import {
  presetShadowStyle,
  type AlertLook,
  type ShadowKind,
  type ShadowStyle,
} from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { ColorField, Group, Range, type SetLook } from './inspector'

const SHADOW_OPTIONS: { value: ShadowKind; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'soft', label: 'Soft' },
  { value: 'hard', label: 'Hard' },
  { value: 'glow', label: 'Glow' },
]

/** Quick-pick shadow presets plus fine-grained Blur, Distance, Angle, Strength and Colour controls. */
export function ShadowControls({ look, set }: { look: AlertLook; set: SetLook }) {
  const groupName = useId()
  const activeStyle =
    look.shadow === 'none'
      ? null
      : (look.shadow_style ?? presetShadowStyle(look.shadow, look.colors.highlight))

  const patchStyle = (patch: Partial<ShadowStyle>, merge: boolean) => {
    if (!activeStyle) return
    set({ shadow_style: { ...activeStyle, ...patch } }, { merge })
  }

  return (
    <Group label="Shadow">
      <div role="radiogroup" aria-label="Shadow" className="fc-shadow-grid">
        {SHADOW_OPTIONS.map((opt) => {
          const picked = look.shadow === opt.value
          return (
            <label key={opt.value} className={cx('fc-shadow-chip fc-press', picked && 'fc-picked')}>
              <input
                type="radio"
                name={groupName}
                value={opt.value}
                checked={picked}
                onChange={() => set({ shadow: opt.value, shadow_style: undefined })}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={cx('fc-swatch-box', opt.value !== 'none' && `s-${opt.value}`)}
                style={
                  opt.value === 'glow'
                    ? ({ '--swatch-glow': look.colors.highlight } as CSSProperties)
                    : undefined
                }
              />
              <span>{opt.label}</span>
            </label>
          )
        })}
      </div>
      {activeStyle && (
        <div className="@container pt-1">
          <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 max-[479px]:grid-cols-1 @[350px]:grid-cols-2">
            <Range
              label="Blur"
              value={activeStyle.blur}
              min={0}
              max={40}
              step={1}
              unit="px"
              onChange={(blur, merge) => patchStyle({ blur }, merge)}
            />
            <Range
              label="Distance"
              value={activeStyle.distance}
              min={0}
              max={40}
              step={0.1}
              unit="px"
              onChange={(v, merge) => patchStyle({ distance: Math.round(v * 10) / 10 }, merge)}
            />
            {activeStyle.distance > 0 && (
              <Range
                label="Angle"
                value={activeStyle.angle}
                min={0}
                max={359}
                step={1}
                format={(v) => `${v}°`}
                onChange={(angle, merge) => patchStyle({ angle }, merge)}
              />
            )}
            <Range
              label="Strength"
              value={activeStyle.opacity}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(opacity, merge) => patchStyle({ opacity }, merge)}
            />
            <div className="max-[479px]:col-span-1 @[350px]:col-span-2">
              <ColorField
                label="Colour"
                value={activeStyle.color}
                onChange={(color) => patchStyle({ color }, true)}
              />
            </div>
          </div>
        </div>
      )}
    </Group>
  )
}
