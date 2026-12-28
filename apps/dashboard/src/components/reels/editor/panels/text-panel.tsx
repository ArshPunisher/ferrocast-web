import { useMemo } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { FontRef, ImportedMedia, ReelTextAnim, TextItem } from '@ferrocast/api'
import { Button, Segmented, Select, Switch, Textarea, cx } from '@ferrocast/ui'
import { useEditor } from '../context'
import { TEXT_PRESETS, addTextPresetAt, setTextProps } from '../ops'
import { RangeSlider } from '../range-slider'
import type { PacksState } from '../use-packs'
import { useApply, useClockTextId, useDocSelector, useReelSelector } from '../use-store'
import { PackInstallRow } from './pack-browser'

const ANIMS: { value: ReelTextAnim; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'pop', label: 'Pop' },
  { value: 'rise', label: 'Rise' },
  { value: 'drop', label: 'Drop' },
  { value: 'slide_left', label: 'Slide left' },
  { value: 'slide_right', label: 'Slide right' },
]

export function TextPanel({ packs, imported }: { packs: PacksState; imported: ImportedMedia[] }) {
  const { clock, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const clockTextId = useClockTextId(clock, doc.texts)
  const selectedId = selection.find((s) => s.kind === 'text')?.id
  const activeTextId = selectedId ?? clockTextId
  const selectedText: TextItem | null =
    (activeTextId ? doc.texts.find((t) => t.id === activeTextId) : undefined) ?? null

  const fontOptions = useMemo(() => {
    const list: { key: string; label: string; ref: FontRef }[] = [
      { key: 'builtin:Anton', label: 'Anton', ref: { kind: 'builtin', ref: 'Anton' } },
      { key: 'builtin:Mukta', label: 'Mukta', ref: { kind: 'builtin', ref: 'Mukta' } },
    ]
    for (const { packId, asset } of packs.assetsOfKind('font')) {
      const fullRef = `${packId}/${asset.path}`
      list.push({
        key: `pack:${fullRef}`,
        label: asset.family ?? asset.title,
        ref: { kind: 'pack', ref: fullRef },
      })
    }
    for (const m of imported) {
      if (m.kind === 'font') {
        list.push({
          key: `import:${m.id}`,
          label: m.family ?? m.name,
          ref: { kind: 'import', ref: m.id },
        })
      }
    }
    return list
  }, [packs, imported])

  const uninstalledFontPacks = useMemo(
    () => packs.packsWithKind('font').filter((p) => p.state !== 'installed'),
    [packs],
  )

  const addFromPreset = (presetIndex: number) => {
    const preset = TEXT_PRESETS[presetIndex] ?? TEXT_PRESETS[0]!
    let addedId: string | null = null
    const res = apply((cur) => {
      const out = addTextPresetAt(cur, preset, clock.ms)
      addedId = out.addedId
      return out.res
    })
    if (res.ok && addedId) store.getState().select({ kind: 'text', id: addedId })
  }

  return (
    <section className="re-panel" data-panel="text" aria-labelledby="re-h-text">
      <header className="re-panel-head">
        <h2 id="re-h-text">Text</h2>
        <Button
          variant="outline"
          size="xs"
          icon={<Plus size={14} aria-hidden="true" />}
          onClick={() => addFromPreset(0)}
        >
          Add
        </Button>
      </header>

      <div className="re-grid2" role="group" aria-label="Text styles">
        {TEXT_PRESETS.map((p, i) => (
          <button
            key={p.id}
            type="button"
            className={cx('re-card re-tx-card', `re-c-${p.id}`)}
            onClick={() => addFromPreset(i)}
          >
            <span className="re-demo" aria-hidden="true">
              {p.sample}
            </span>
          </button>
        ))}
      </div>

      {uninstalledFontPacks.length > 0 && (
        <div className="re-pack-list" aria-label="Font packs">
          {uninstalledFontPacks.map((p) => (
            <PackInstallRow key={p.id} pack={p} kind="font" packs={packs} />
          ))}
        </div>
      )}

      {selectedText && (
        <div className="re-section">
          <div className="re-field">
            <label htmlFor="re-tx-content">Text</label>
            <Textarea
              id="re-tx-content"
              rows={2}
              maxLength={500}
              value={selectedText.text}
              onChange={(e) =>
                apply((cur) => setTextProps(cur, selectedText.id, { text: e.target.value }), {
                  merge: true,
                })
              }
            />
          </div>

          <div className="re-row">
            <label htmlFor="re-tx-font">Font</label>
            <Select
              id="re-tx-font"
              className="re-select-compact"
              value={`${selectedText.style.font.kind}:${selectedText.style.font.ref}`}
              onChange={(e) => {
                const f = fontOptions.find((x) => x.key === e.target.value)
                if (f) {
                  apply((cur) =>
                    setTextProps(cur, selectedText.id, {
                      style: { ...selectedText.style, font: f.ref },
                    }),
                  )
                }
              }}
            >
              {fontOptions.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="re-row">
            <label htmlFor="re-tx-size">Size</label>
            <RangeSlider
              id="re-tx-size"
              label="Text size"
              min={16}
              max={360}
              value={selectedText.style.size}
              onChange={(size) =>
                apply((cur) =>
                  setTextProps(cur, selectedText.id, {
                    style: { ...selectedText.style, size },
                  }),
                )
              }
            />
          </div>

          <div className="re-color-grid">
            <label className="re-color-chip">
              <span>Colour</span>
              <input
                type="color"
                className="re-color"
                aria-label="Text colour"
                value={selectedText.style.colour}
                onChange={(e) =>
                  apply((cur) =>
                    setTextProps(cur, selectedText.id, {
                      style: { ...selectedText.style, colour: e.target.value },
                    }),
                  )
                }
              />
            </label>
            <label className="re-color-chip">
              <span>Outline</span>
              <input
                type="color"
                className="re-color"
                aria-label="Outline colour"
                value={selectedText.style.outline_colour}
                onChange={(e) =>
                  apply((cur) =>
                    setTextProps(cur, selectedText.id, {
                      style: { ...selectedText.style, outline_colour: e.target.value },
                    }),
                  )
                }
              />
            </label>
            <label className="re-color-chip">
              <span>Shadow</span>
              <input
                type="color"
                className="re-color"
                aria-label="Shadow colour"
                value={selectedText.style.shadow_colour}
                onChange={(e) =>
                  apply((cur) =>
                    setTextProps(cur, selectedText.id, {
                      style: { ...selectedText.style, shadow_colour: e.target.value },
                    }),
                  )
                }
              />
            </label>
          </div>

          <div className="re-row">
            <label htmlFor="re-tx-outline">Outline</label>
            <RangeSlider
              id="re-tx-outline"
              label="Outline width"
              min={0}
              max={40}
              value={selectedText.style.outline}
              onChange={(outline) =>
                apply((cur) =>
                  setTextProps(cur, selectedText.id, {
                    style: { ...selectedText.style, outline },
                  }),
                )
              }
            />
          </div>

          <div className="re-row">
            <label htmlFor="re-tx-shadow">Shadow</label>
            <RangeSlider
              id="re-tx-shadow"
              label="Shadow depth"
              min={0}
              max={40}
              value={selectedText.style.shadow}
              onChange={(shadow) =>
                apply((cur) =>
                  setTextProps(cur, selectedText.id, {
                    style: { ...selectedText.style, shadow },
                  }),
                )
              }
            />
          </div>

          <div className="re-row">
            <Switch
              label="Plate"
              checked={selectedText.style.plate !== null}
              onChange={(on) =>
                apply((cur) =>
                  setTextProps(cur, selectedText.id, {
                    style: {
                      ...selectedText.style,
                      plate: on ? { colour: '#0c1218', opacity: 88, pad: 18 } : null,
                    },
                  }),
                )
              }
            />
          </div>

          {selectedText.style.plate && (
            <div className="re-row">
              <label htmlFor="re-tx-plate-col">Plate colour</label>
              <input
                id="re-tx-plate-col"
                type="color"
                className="re-color"
                aria-label="Plate colour"
                value={selectedText.style.plate.colour}
                onChange={(e) =>
                  apply((cur) =>
                    setTextProps(cur, selectedText.id, {
                      style: {
                        ...selectedText.style,
                        plate: { ...selectedText.style.plate!, colour: e.target.value },
                      },
                    }),
                  )
                }
              />
            </div>
          )}

          <div className="re-row">
            <span>Align</span>
            <Segmented<TextItem['align']>
              label="Align"
              size="sm"
              value={selectedText.align}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
              onChange={(align) => apply((cur) => setTextProps(cur, selectedText.id, { align }))}
            />
          </div>

          <div className="re-row">
            <label htmlFor="re-tx-enter">In</label>
            <Select
              id="re-tx-enter"
              className="re-select-compact"
              value={selectedText.enter}
              onChange={(e) => {
                const enter = e.target.value as ReelTextAnim
                apply((cur) =>
                  setTextProps(cur, selectedText.id, {
                    enter,
                    ...(enter === 'none'
                      ? { enter_dur: 0 }
                      : selectedText.enter_dur === 0
                        ? { enter_dur: Math.min(selectedText.dur, 240) }
                        : {}),
                  }),
                )
              }}
            >
              {ANIMS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="re-row">
            <label htmlFor="re-tx-exit">Out</label>
            <Select
              id="re-tx-exit"
              className="re-select-compact"
              value={selectedText.exit}
              onChange={(e) => {
                const exit = e.target.value as ReelTextAnim
                apply((cur) =>
                  setTextProps(cur, selectedText.id, {
                    exit,
                    ...(exit === 'none'
                      ? { exit_dur: 0 }
                      : selectedText.exit_dur === 0
                        ? { exit_dur: Math.min(selectedText.dur, 240) }
                        : {}),
                  }),
                )
              }}
            >
              {ANIMS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      )}
    </section>
  )
}
