import { useMemo, useState } from 'react'
import { Plus } from '@phosphor-icons/react'
import type { ImportedMedia, TextItem } from '@ferrocast/api'
import { Button, Segmented, Switch, Textarea } from '@ferrocast/ui'
import { useEditor } from '../context'
import { buildFontChoices, SearchableFontPicker } from '../inspector/shared'
import { splitNormalizedLines } from '../../player/textlayout'
import { PLAIN_TEXT, addTitleAt, setTextProps } from '../ops'
import { TITLE_GROUPS, type TitlePreset } from '../presets/titles'
import { ChipRail } from '../ui/ChipRail'
import { NumericScrub } from '../ui/NumericScrub'
import { TextAnimPicker } from '../ui/TextAnimPicker'
import type { PacksState } from '../use-packs'
import { useApply, useClockTextId, useDocSelector, useReelSelector } from '../use-store'
import { PackInstallRow } from './pack-browser'

const GROUP_CHIPS = TITLE_GROUPS.map((g) => ({ id: g.id, label: g.label }))

/** A card is this wide against the 1080 the titles are drawn for. */
const CARD_SCALE = 0.13
/** A title's size is the height of its line; letters in CSS are sized by the font itself. */
const CSS_SIZE = { Anton: 0.577, Mukta: 0.602 } as const

function TitleSample({ title }: { title: TitlePreset }) {
  const { style } = title
  const mukta = style.font.ref === 'Mukta'
  const size = style.size * CARD_SCALE * CSS_SIZE[mukta ? 'Mukta' : 'Anton']
  // One digit is drawn far taller than a card.
  const px = Math.min(30, Math.max(11, size))
  const k = px / (style.size * CSS_SIZE[mukta ? 'Mukta' : 'Anton'])
  const edge = style.outline * k * 2
  const drop = style.shadow * k
  return (
    <span className="re-title-demo" aria-hidden="true">
      <span
        className="re-title-ink re-anim-sample"
        data-anim={title.enter}
        style={{
          fontFamily: mukta ? 'ReMukta, var(--fc-font-sans)' : 'ReAnton, var(--fc-font-display)',
          fontWeight: mukta ? 700 : 400,
          fontSize: px,
          textAlign: title.align,
          color: style.colour,
          ...(edge > 0 && { WebkitTextStroke: `${edge}px ${style.outline_colour}` }),
          ...(drop > 0 && { textShadow: `${drop}px ${drop}px 0 ${style.shadow_colour}` }),
        }}
      >
        {splitNormalizedLines(title.text).map((line) => (
          <span key={line}>
            <span
              style={
                style.plate
                  ? {
                      background: `color-mix(in srgb, ${style.plate.colour} ${style.plate.opacity}%, transparent)`,
                      padding: '1px 5px',
                    }
                  : undefined
              }
            >
              {line}
            </span>
          </span>
        ))}
      </span>
    </span>
  )
}

export function TextPanel({ packs, imported }: { packs: PacksState; imported: ImportedMedia[] }) {
  const { api, clock, store } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()
  const [groupId, setGroupId] = useState(TITLE_GROUPS[0]!.id)

  const clockTextId = useClockTextId(clock, doc.texts)
  const selectedId = selection.find((s) => s.kind === 'text')?.id
  const activeTextId = selectedId ?? clockTextId
  const selectedText: TextItem | null =
    (activeTextId ? doc.texts.find((t) => t.id === activeTextId) : undefined) ?? null

  const fontChoices = useMemo(
    () => buildFontChoices(packs.packs, imported, api),
    [packs.packs, imported, api],
  )
  const uninstalledFontPacks = useMemo(
    () => packs.packsWithKind('font').filter((p) => p.state !== 'installed'),
    [packs],
  )

  const addTitle = (title: TitlePreset) => {
    let addedId: string | null = null
    const res = apply(
      (d) => {
        const r = addTitleAt(d, title, store.getPlayhead())
        addedId = r.addedId
        return r.res
      },
      { group: `Add ${title.label}` },
    )
    if (!res.ok || !addedId) return
    store.getState().select({ kind: 'text', id: addedId })
    // The first frame of most animations is empty, so stand where the title can be seen.
    const added = res.doc.texts.find((t) => t.id === addedId)
    if (added && !clock.playing) clock.seek(added.at + added.enter_dur)
  }

  return (
    <section className="re-panel" data-panel="text" aria-label="Text">
      <div className="re-panel-head">
        <Button
          variant="outline"
          size="xs"
          icon={<Plus size={14} aria-hidden="true" />}
          onClick={() => addTitle(PLAIN_TEXT)}
        >
          Add text
        </Button>
      </div>

      <ChipRail label="Title groups" chips={GROUP_CHIPS} activeId={groupId} onSelect={setGroupId} />
      <div className="re-grid2">
        {(TITLE_GROUPS.find((g) => g.id === groupId) ?? TITLE_GROUPS[0]!).items.map((t) => (
          <button
            key={t.id}
            type="button"
            className="re-title-card re-card"
            onClick={() => addTitle(t)}
          >
            <TitleSample title={t} />
            <span className="re-nm">{t.label}</span>
          </button>
        ))}
      </div>

      {selectedText && (
        <div className="re-sec">
          <Textarea
            id="re-tx-content"
            aria-label="Text"
            rows={2}
            className="re-tx-content"
            value={selectedText.text}
            maxLength={500}
            onChange={(e) =>
              apply((d) => setTextProps(d, selectedText.id, { text: e.target.value }))
            }
          />

          <SearchableFontPicker
            label="Font"
            value={selectedText.style.font}
            choices={fontChoices}
            onChange={(font) => apply((d) => setTextProps(d, selectedText.id, { style: { font } }))}
          />
          <select
            id="re-tx-font"
            className="sr-only"
            aria-hidden="true"
            tabIndex={-1}
            value={`${selectedText.style.font.kind}:${selectedText.style.font.ref}`}
            onChange={(e) => {
              const found = fontChoices.find((c) => c.key === e.target.value)
              if (found)
                apply((d) => setTextProps(d, selectedText.id, { style: { font: found.ref } }))
            }}
          >
            {fontChoices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>

          <NumericScrub
            label="Size"
            min={24}
            max={640}
            step={2}
            unit="px"
            defaultValue={120}
            value={selectedText.style.size}
            onChange={(size) => apply((d) => setTextProps(d, selectedText.id, { style: { size } }))}
          />

          <div className="re-ins-row">
            <span className="re-scrub-label">Align</span>
            <Segmented
              label="Text align"
              size="sm"
              even
              value={selectedText.align}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Center' },
                { value: 'right', label: 'Right' },
              ]}
              onChange={(align) =>
                apply((d) =>
                  setTextProps(d, selectedText.id, { align: align as TextItem['align'] }),
                )
              }
            />
          </div>

          <div className="re-ins-row">
            <span className="re-scrub-label">Uppercase</span>
            <Switch
              label="Uppercase"
              hideLabel
              checked={selectedText.style.upper}
              onChange={(upper) =>
                apply((d) => setTextProps(d, selectedText.id, { style: { upper } }))
              }
            />
          </div>

          <TextAnimPicker
            label="Enter animation"
            value={selectedText.enter}
            onChange={(enter) => apply((d) => setTextProps(d, selectedText.id, { enter }))}
          />
        </div>
      )}

      {uninstalledFontPacks.length > 0 && (
        <div className="re-pack-list">
          {uninstalledFontPacks.map((p) => (
            <PackInstallRow key={p.id} pack={p} kind="font" packs={packs} />
          ))}
        </div>
      )}
    </section>
  )
}
