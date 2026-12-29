import { useState } from 'react'
import { Scissors, Trash } from '@phosphor-icons/react'
import type { CaptionMode, ImportedMedia, PackView, ReelDoc, TextStyle } from '@ferrocast/api'
import { Button, Input } from '@ferrocast/ui'
import {
  deleteCaptionWords,
  editCaptionWordText,
  mergeCaptionWords,
  setCaptionWordTime,
  splitCaptionWord,
} from '../../core/ops'
import { useEditor } from '../context'
import { setCaptionsProps, setFontRefForCaptions } from '../ops'
import { toggleCaptionWordKey } from '../panel-ops'
import { CaptionPositionPad } from '../ui/CaptionPositionPad'
import { ColorControl } from '../ui/ColorControl'
import { InspectorSection } from '../ui/InspectorSection'
import { NumericScrub } from '../ui/NumericScrub'
import {
  SearchableFontPicker,
  SegmentedRow,
  SwitchRow,
  buildFontChoices,
  differs,
  type ApplyFn,
} from './shared'

/** The box may be empty while retyping: the word itself never is. */
function WordTextInput({ text, onText }: { text: string; onText: (text: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      aria-label="Edit caption word"
      className="re-word-input"
      value={draft ?? text}
      onChange={(e) => {
        const next = e.target.value
        setDraft(next)
        if (next.trim()) onText(next.trim())
      }}
      onBlur={() => setDraft(null)}
    />
  )
}

const CAPTION_RESET = {
  mode: 'colour',
  active: '#ffa424',
  key: '#33d4ff',
  max_words: 3,
  style: {
    colour: '#ffffff',
    size: 140,
    outline: 8,
    outline_colour: '#0c1218',
    shadow: 0,
    shadow_colour: '#000000',
    plate: null,
    spacing: 0,
  },
} satisfies Parameters<typeof setCaptionsProps>[1]

export function CaptionsInspector({
  doc,
  wordIndex,
  packs,
  imported,
  apply,
  onOpenCaptions,
}: {
  doc: ReelDoc
  wordIndex: number | null
  packs: readonly PackView[]
  imported: readonly ImportedMedia[]
  apply: ApplyFn
  onOpenCaptions?: (() => void) | undefined
}) {
  const { api } = useEditor()
  const caps = doc.captions
  if (!caps) {
    return (
      <div className="re-ins-empty">
        <p className="re-scrub-label">No captions yet</p>
        {onOpenCaptions && (
          <Button variant="secondary" size="sm" onClick={onOpenCaptions}>
            Open captions
          </Button>
        )}
      </div>
    )
  }

  const word = wordIndex !== null ? caps.words[wordIndex] : undefined
  const fontChoices = buildFontChoices(packs, imported, api)

  const patchStyle = (style: Partial<TextStyle>) => {
    apply((d) => setCaptionsProps(d, { style }))
  }

  return (
    <div className="re-ins-stack">
      {word && wordIndex !== null && (
        <InspectorSection id="caps.word" title="Word" badge={`#${wordIndex + 1}`}>
          <div className="re-ins-row">
            <span className="re-scrub-label">Text</span>
            <WordTextInput
              key={wordIndex}
              text={word.text}
              onText={(text) => apply((d) => editCaptionWordText(d, wordIndex, text))}
            />
          </div>
          <SwitchRow
            label="Key word"
            ariaLabel="Key word"
            checked={Boolean(word.key)}
            onChange={() => apply((d) => toggleCaptionWordKey(d, wordIndex))}
          />
          <div className="re-pair-grid">
            <NumericScrub
              compact
              showSlider={false}
              label="In"
              min={0}
              max={Math.max(0, word.end - 20)}
              step={20}
              unit="ms"
              value={word.at}
              dragLabel="Word start"
              onChange={(at) => apply((d) => setCaptionWordTime(d, wordIndex, at, word.end))}
            />
            <NumericScrub
              compact
              showSlider={false}
              label="Out"
              min={word.at + 20}
              max={word.end + 4000}
              step={20}
              unit="ms"
              value={word.end}
              dragLabel="Word end"
              onChange={(end) => apply((d) => setCaptionWordTime(d, wordIndex, word.at, end))}
            />
          </div>
          <div className="re-pair-grid">
            <Button
              variant="outline"
              size="sm"
              onClick={() => apply((d) => splitCaptionWord(d, wordIndex))}
            >
              Split word
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={wordIndex >= caps.words.length - 1}
              onClick={() => apply((d) => mergeCaptionWords(d, wordIndex, wordIndex + 1))}
            >
              Merge next
            </Button>
          </div>
          <div className="re-pair-grid">
            <Button
              variant="danger-ghost"
              size="sm"
              icon={<Trash size={13} />}
              onClick={() => apply((d) => deleteCaptionWords(d, [wordIndex]))}
            >
              Delete word
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Scissors size={13} />}
              onClick={() =>
                apply((d) => deleteCaptionWords(d, [wordIndex], { cutVideo: true, ripple: true }))
              }
            >
              Cut clip part
            </Button>
          </div>
        </InspectorSection>
      )}

      <InspectorSection id="caps.pos" title="Position">
        <CaptionPositionPad doc={doc} />
        <NumericScrub
          label="Caption Y"
          min={Math.round(doc.canvas.h * 0.08)}
          max={Math.round(doc.canvas.h * 0.92)}
          step={4}
          bigStep={40}
          unit="px"
          defaultValue={Math.round(doc.canvas.h * 0.72)}
          value={caps.y}
          dragLabel="Caption Y"
          onChange={(y) => apply((d) => setCaptionsProps(d, { y }))}
        />
      </InspectorSection>

      <InspectorSection
        id="caps.style"
        title="Caption style"
        dirty={differs(caps, CAPTION_RESET)}
        onReset={() => apply((d) => setCaptionsProps(d, CAPTION_RESET))}
      >
        <SegmentedRow
          label="Mode"
          value={caps.mode}
          options={[
            { value: 'none', label: 'Off' },
            { value: 'colour', label: 'Word' },
            { value: 'pop', label: 'Pop' },
            { value: 'plate', label: 'Plate' },
            { value: 'build', label: 'Build' },
          ]}
          onChange={(mode) => apply((d) => setCaptionsProps(d, { mode: mode as CaptionMode }))}
        />
        <SearchableFontPicker
          label="Font"
          value={caps.style.font}
          choices={fontChoices}
          onChange={(font) => apply((d) => setFontRefForCaptions(d, font))}
        />
        <NumericScrub
          label="Caption size"
          min={36}
          max={220}
          step={2}
          bigStep={16}
          unit="px"
          defaultValue={140}
          value={caps.style.size}
          dragLabel="Caption size"
          onChange={(size) => patchStyle({ size })}
        />
        <NumericScrub
          label="Words per line"
          min={1}
          max={8}
          step={1}
          defaultValue={3}
          value={caps.max_words}
          dragLabel="Caption max words"
          onChange={(max_words) => apply((d) => setCaptionsProps(d, { max_words }))}
        />
        <SwitchRow
          label="Caps"
          ariaLabel="Caption uppercase"
          checked={caps.style.upper}
          onChange={(upper) => patchStyle({ upper })}
        />
        <ColorControl
          label="Text colour"
          value={caps.style.colour}
          defaultValue="#ffffff"
          onChange={(colour) => patchStyle({ colour })}
        />
        <ColorControl
          label="Spoken word"
          value={caps.active}
          defaultValue="#ffa424"
          onChange={(active) => apply((d) => setCaptionsProps(d, { active }))}
        />
        <ColorControl
          label="Key word"
          value={caps.key}
          defaultValue="#33d4ff"
          onChange={(key) => apply((d) => setCaptionsProps(d, { key }))}
        />
        <NumericScrub
          label="Outline"
          min={0}
          max={24}
          step={1}
          unit="px"
          defaultValue={8}
          value={caps.style.outline}
          dragLabel="Caption outline"
          onChange={(outline) => patchStyle({ outline })}
        />
        {caps.style.outline > 0 && (
          <ColorControl
            label="Outline tint"
            value={caps.style.outline_colour}
            defaultValue="#0c1218"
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
          value={caps.style.shadow}
          dragLabel="Caption shadow"
          onChange={(shadow) => patchStyle({ shadow })}
        />
        {caps.style.shadow > 0 && (
          <ColorControl
            label="Shadow tint"
            value={caps.style.shadow_colour}
            defaultValue="#000000"
            onChange={(shadow_colour) => patchStyle({ shadow_colour })}
          />
        )}
        <NumericScrub
          label="Letter space"
          min={-10}
          max={40}
          step={1}
          unit="px"
          defaultValue={0}
          value={caps.style.spacing}
          dragLabel="Caption spacing"
          onChange={(spacing) => patchStyle({ spacing })}
        />
        <SwitchRow
          label="Plate"
          ariaLabel="Caption plate"
          checked={caps.style.plate !== null}
          onChange={(on) =>
            patchStyle({
              plate: on ? { colour: '#0c1218', opacity: 80, pad: 16 } : null,
            })
          }
        />
        {caps.style.plate && (
          <>
            <ColorControl
              label="Plate colour"
              value={caps.style.plate.colour}
              defaultValue="#0c1218"
              onChange={(colour) => patchStyle({ plate: { ...caps.style.plate!, colour } })}
            />
            <NumericScrub
              label="Plate opacity"
              min={0}
              max={100}
              step={2}
              unit="%"
              defaultValue={80}
              value={caps.style.plate.opacity}
              onChange={(opacity) => patchStyle({ plate: { ...caps.style.plate!, opacity } })}
            />
            <NumericScrub
              label="Plate pad"
              min={0}
              max={64}
              step={2}
              unit="px"
              defaultValue={16}
              value={caps.style.plate.pad}
              onChange={(pad) => patchStyle({ plate: { ...caps.style.plate!, pad } })}
            />
          </>
        )}
      </InspectorSection>

      {onOpenCaptions && (
        <Button variant="outline" size="sm" onClick={onOpenCaptions}>
          Open captions panel
        </Button>
      )}
    </div>
  )
}
