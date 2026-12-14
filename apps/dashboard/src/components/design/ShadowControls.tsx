import {
  presetShadowStyle,
  type AlertLook,
  type ShadowKind,
  type ShadowStyle,
} from '@ferrocast/api'
import { Segmented } from '@ferrocast/ui'
import { ColorField, Group, Range, type SetLook } from './inspector'

const SHADOW_OPTIONS: { value: ShadowKind; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'soft', label: 'Soft' },
  { value: 'hard', label: 'Hard' },
  { value: 'glow', label: 'Glow' },
]

/** Quick-pick shadow presets plus fine-grained Blur, Distance, Angle, Strength and Colour controls. */
export function ShadowControls({ look, set }: { look: AlertLook; set: SetLook }) {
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
      <Segmented
        label="Shadow"
        size="sm"
        value={look.shadow}
        options={SHADOW_OPTIONS}
        onChange={(shadow) => set({ shadow, shadow_style: undefined })}
      />
      {activeStyle && (
        <div className="@container pt-1">
          <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 @[350px]:grid-cols-2">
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
            <ColorField
              label="Colour"
              value={activeStyle.color}
              onChange={(color) => patchStyle({ color }, true)}
            />
          </div>
        </div>
      )}
    </Group>
  )
}
