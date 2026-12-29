import {
  AlignBottom,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignLeft,
  AlignRight,
  AlignTop,
  ArrowDown,
  ArrowUp,
  ClipboardText,
  Copy,
  Trash,
} from '@phosphor-icons/react'
import type { ImportedMedia, PackView, ReelDoc, TextItem, TextStyle } from '@ferrocast/api'
import { Button, Textarea } from '@ferrocast/ui'
import { deleteText } from '../../core/ops'
import { useEditor } from '../context'
import { setTextProps } from '../ops'
import { alignTextToFrame, applyCopiedTextLook, copyTextLook, moveTextLane } from '../panel-ops'
import { ColorControl } from '../ui/ColorControl'
import { InspectorSection } from '../ui/InspectorSection'
import { NumericScrub } from '../ui/NumericScrub'
import { TextAnimPicker } from '../ui/TextAnimPicker'
import {
  SearchableFontPicker,
  SegmentedRow,
  SwitchRow,
  buildFontChoices,
  differs,
  setCopiedItemLook,
  useCopiedItemLook,
  type ApplyFn,
} from './shared'

const TEXT_STYLE_RESET = {
  colour: '#ffffff',
  size: 120,
  outline: 6,
  outline_colour: '#000000',
  shadow: 0,
  shadow_colour: '#000000',
  plate: null,
  spacing: 0,
} satisfies Partial<TextStyle>

export function TextInspector({
  doc,
  item,
  packs,
  imported,
  apply,
}: {
  doc: ReelDoc
  item: TextItem
  packs: readonly PackView[]
  imported: readonly ImportedMedia[]
  apply: ApplyFn
}) {
  const { api } = useEditor()
  const copied = useCopiedItemLook()
  const canPaste = copied?.kind === 'text'
  const fontChoices = buildFontChoices(packs, imported, api)

  const patchStyle = (style: Partial<TextStyle>) => {
    apply((d) => setTextProps(d, item.id, { style }))
  }

  return (
    <div className="re-ins-stack">
      <InspectorSection id="text.content" title="Text & font">
        <Textarea
          aria-label="Text content"
          rows={2}
          className="re-tx-content"
          value={item.text}
          maxLength={500}
          onChange={(e) => apply((d) => setTextProps(d, item.id, { text: e.target.value }))}
        />
        <SearchableFontPicker
          label="Font"
          value={item.style.font}
          choices={fontChoices}
          onChange={(font) => patchStyle({ font })}
        />
        <SegmentedRow
          label="Align"
          value={item.align}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Center' },
            { value: 'right', label: 'Right' },
          ]}
          onChange={(align) =>
            apply((d) => setTextProps(d, item.id, { align: align as TextItem['align'] }))
          }
        />
        <SwitchRow
          label="Uppercase"
          ariaLabel="Uppercase text"
          checked={item.style.upper}
          onChange={(upper) => patchStyle({ upper })}
        />
      </InspectorSection>

      <InspectorSection
        id="text.style"
        title="Style"
        dirty={differs(item.style, TEXT_STYLE_RESET)}
        onReset={() => patchStyle(TEXT_STYLE_RESET)}
      >
        <NumericScrub
          label="Size"
          min={24}
          max={640}
          step={2}
          bigStep={16}
          unit="px"
          defaultValue={120}
          value={item.style.size}
          dragLabel="Text size"
          onChange={(size) => patchStyle({ size })}
        />
        <NumericScrub
          label="Letter space"
          min={-10}
          max={40}
          step={1}
          unit="px"
          defaultValue={0}
          value={item.style.spacing}
          dragLabel="Text spacing"
          onChange={(spacing) => patchStyle({ spacing })}
        />
        <ColorControl
          label="Colour"
          value={item.style.colour}
          defaultValue="#ffffff"
          onChange={(colour) => patchStyle({ colour })}
        />
        <NumericScrub
          label="Outline"
          min={0}
          max={24}
          step={1}
          unit="px"
          defaultValue={6}
          value={item.style.outline}
          dragLabel="Text outline"
          onChange={(outline) => patchStyle({ outline })}
        />
        {item.style.outline > 0 && (
          <ColorControl
            label="Outline tint"
            value={item.style.outline_colour}
            defaultValue="#000000"
            onChange={(outline_colour) => patchStyle({ outline_colour })}
          />
        )}
        <NumericScrub
          label="Shadow"
          min={0}
          max={24}
          step={1}
          unit="px"
          defaultValue={0}
          value={item.style.shadow}
          dragLabel="Text shadow"
          onChange={(shadow) => patchStyle({ shadow })}
        />
        {item.style.shadow > 0 && (
          <ColorControl
            label="Shadow tint"
            value={item.style.shadow_colour}
            defaultValue="#000000"
            onChange={(shadow_colour) => patchStyle({ shadow_colour })}
          />
        )}
        <SwitchRow
          label="Plate"
          ariaLabel="Text plate"
          checked={item.style.plate !== null}
          onChange={(on) =>
            patchStyle({
              plate: on ? { colour: '#0c1218', opacity: 80, pad: 16 } : null,
            })
          }
        />
        {item.style.plate && (
          <>
            <ColorControl
              label="Plate colour"
              value={item.style.plate.colour}
              defaultValue="#0c1218"
              onChange={(colour) => patchStyle({ plate: { ...item.style.plate!, colour } })}
            />
            <NumericScrub
              label="Plate opacity"
              min={0}
              max={100}
              step={2}
              unit="%"
              defaultValue={80}
              value={item.style.plate.opacity}
              dragLabel="Plate opacity"
              onChange={(opacity) => patchStyle({ plate: { ...item.style.plate!, opacity } })}
            />
            <NumericScrub
              label="Plate pad"
              min={0}
              max={64}
              step={2}
              unit="px"
              defaultValue={16}
              value={item.style.plate.pad}
              dragLabel="Plate pad"
              onChange={(pad) => patchStyle({ plate: { ...item.style.plate!, pad } })}
            />
          </>
        )}
      </InspectorSection>

      <InspectorSection
        id="text.motion"
        title="Motion"
        dirty={item.enter !== 'none' || item.exit !== 'none'}
        onReset={() =>
          apply((d) =>
            setTextProps(d, item.id, {
              enter: 'none',
              exit: 'none',
              enter_dur: 220,
              exit_dur: 180,
            }),
          )
        }
      >
        <span className="re-scrub-label">Enter</span>
        <TextAnimPicker
          label="Enter animation"
          value={item.enter}
          onChange={(enter) => apply((d) => setTextProps(d, item.id, { enter }))}
        />
        {item.enter !== 'none' && (
          <NumericScrub
            label="Enter len"
            min={60}
            max={Math.min(2000, item.dur)}
            step={20}
            bigStep={100}
            unit="ms"
            defaultValue={220}
            value={item.enter_dur}
            dragLabel="Enter duration"
            onChange={(enter_dur) => apply((d) => setTextProps(d, item.id, { enter_dur }))}
          />
        )}

        <span className="re-scrub-label">Exit</span>
        <TextAnimPicker
          label="Exit animation"
          value={item.exit}
          onChange={(exit) => apply((d) => setTextProps(d, item.id, { exit }))}
        />
        {item.exit !== 'none' && (
          <NumericScrub
            label="Exit len"
            min={60}
            max={Math.min(2000, item.dur)}
            step={20}
            bigStep={100}
            unit="ms"
            defaultValue={180}
            value={item.exit_dur}
            dragLabel="Exit duration"
            onChange={(exit_dur) => apply((d) => setTextProps(d, item.id, { exit_dur }))}
          />
        )}
      </InspectorSection>

      <InspectorSection id="text.place" title="Place & layer" badge={`L${item.lane + 1}`}>
        <div className="re-align-bar" role="group" aria-label="Align text to frame">
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align left"
            onClick={() => apply((d) => alignTextToFrame(d, item.id, 'left'))}
          >
            <AlignLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align center"
            onClick={() => apply((d) => alignTextToFrame(d, item.id, 'center'))}
          >
            <AlignCenterHorizontal size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align right"
            onClick={() => apply((d) => alignTextToFrame(d, item.id, 'right'))}
          >
            <AlignRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align top"
            onClick={() => apply((d) => alignTextToFrame(d, item.id, undefined, 'top'))}
          >
            <AlignTop size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align middle"
            onClick={() => apply((d) => alignTextToFrame(d, item.id, undefined, 'middle'))}
          >
            <AlignCenterVertical size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="re-align-btn"
            aria-label="Align bottom"
            onClick={() => apply((d) => alignTextToFrame(d, item.id, undefined, 'bottom'))}
          >
            <AlignBottom size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="re-pair-grid">
          <NumericScrub
            compact
            showSlider={false}
            label="X"
            min={-500}
            max={doc.canvas.w + 500}
            step={2}
            unit="px"
            defaultValue={Math.round(doc.canvas.w / 2)}
            value={Math.round(item.place.x)}
            dragLabel="Text X"
            onChange={(x) => apply((d) => setTextProps(d, item.id, { place: { x } }))}
          />
          <NumericScrub
            compact
            showSlider={false}
            label="Y"
            min={-500}
            max={doc.canvas.h + 500}
            step={2}
            unit="px"
            defaultValue={Math.round(doc.canvas.h / 2)}
            value={Math.round(item.place.y)}
            dragLabel="Text Y"
            onChange={(y) => apply((d) => setTextProps(d, item.id, { place: { y } }))}
          />
        </div>
        <NumericScrub
          label="Scale"
          min={20}
          max={300}
          step={2}
          unit="%"
          defaultValue={100}
          value={Math.round(item.place.scale * 100)}
          dragLabel="Text scale"
          onChange={(pct) =>
            apply((d) => setTextProps(d, item.id, { place: { scale: pct / 100 } }))
          }
        />
        <NumericScrub
          label="Rotation"
          min={-180}
          max={180}
          step={1}
          unit="°"
          defaultValue={0}
          value={Math.round(item.place.rotation)}
          dragLabel="Text rotation"
          onChange={(rotation) => apply((d) => setTextProps(d, item.id, { place: { rotation } }))}
        />

        <div className="re-pair-grid">
          <Button
            variant="outline"
            size="sm"
            icon={<ArrowUp size={13} />}
            onClick={() => apply((d) => moveTextLane(d, item.id, 1))}
          >
            Layer up
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<ArrowDown size={13} />}
            onClick={() => apply((d) => moveTextLane(d, item.id, -1))}
          >
            Layer down
          </Button>
        </div>

        <div className="re-pair-grid">
          <Button
            variant="outline"
            size="sm"
            icon={<Copy size={13} />}
            onClick={() => setCopiedItemLook(copyTextLook(item))}
          >
            Copy look
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<ClipboardText size={13} />}
            disabled={!canPaste}
            onClick={() => {
              if (copied?.kind === 'text') {
                apply((d) => applyCopiedTextLook(d, item.id, copied))
              }
            }}
          >
            Paste look
          </Button>
        </div>
      </InspectorSection>

      <div className="re-ins-footer">
        <Button
          variant="danger-ghost"
          size="sm"
          icon={<Trash size={14} />}
          onClick={() => apply((d) => deleteText(d, item.id))}
        >
          Delete text
        </Button>
      </div>
    </div>
  )
}
