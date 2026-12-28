import { useEffect, useMemo, useState } from 'react'
import { Scissors, Trash } from '@phosphor-icons/react'
import {
  jobActive,
  type CaptionMode,
  type ClipJob,
  type FontRef,
  type ImportedMedia,
} from '@ferrocast/api'
import { Button, Segmented, Select, Switch, cx } from '@ferrocast/ui'
import { deleteCaptionWords, editCaptionWordText } from '../../core/ops'
import { cutPauses, findSilences } from '../../core/silence'
import { captionLook } from '../../review/looks'
import { useEditor } from '../context'
import {
  applyCaptionLookPreset,
  setCaptionsOn,
  setCaptionsProps,
  setFontRefForCaptions,
  type ExtendedCaptionLook,
} from '../ops'
import { RangeSlider } from '../range-slider'
import type { PacksState } from '../use-packs'
import { useApply, useDocSelector } from '../use-store'
import { PackInstallRow } from './pack-browser'

const LOOK_CARDS: {
  id: ExtendedCaptionLook
  label: string
  sampleA: string
  sampleB: string
  cls: string
}[] = [
  { id: 'punch', label: 'Punch', sampleA: 'no', sampleB: 'way', cls: 're-c-punch' },
  { id: 'hype', label: 'Hype', sampleA: 'no', sampleB: 'way', cls: 're-c-hype' },
  { id: 'clean', label: 'Clean', sampleA: 'no', sampleB: 'way', cls: 're-c-clean' },
  { id: 'plate', label: 'Plate', sampleA: 'no', sampleB: 'way', cls: 're-c-plate' },
  { id: 'sticker', label: 'Sticker', sampleA: 'no', sampleB: 'way', cls: 're-c-stick' },
  { id: 'desi', label: 'Desi', sampleA: 'क्या', sampleB: 'शॉट', cls: 're-c-desi' },
]

export function CaptionsPanel({
  packs,
  imported,
  wordsJob,
  wordsError,
  onMakeWords,
  onCancelWords,
}: {
  packs: PacksState
  imported: ImportedMedia[]
  wordsJob: ClipJob | null
  wordsError: string | null
  onMakeWords: () => Promise<void>
  onCancelWords: () => void
}) {
  const { clock, peaks, say } = useEditor()
  const doc = useDocSelector((d) => d)
  const apply = useApply()

  const caps = doc.captions
  const words = caps?.words ?? []
  const currentLook = captionLook(caps)
  const activeLookId: ExtendedCaptionLook | null =
    currentLook ??
    (caps?.on && caps.style.plate
      ? 'sticker'
      : caps?.on && caps.mode === 'build'
        ? 'typewriter'
        : null)

  const makingWords = !!wordsJob && jobActive(wordsJob)
  const wordsPct = Math.round((wordsJob?.progress ?? 0) * 100)

  // Silence savings preview
  const silences = useMemo(() => findSilences(doc, { peaksByMedia: peaks }), [doc, peaks])
  const savedMs = silences.reduce((sum, r) => sum + (r.end - r.at), 0)
  const savedLabel = savedMs >= 100 ? `Saves ${(savedMs / 1000).toFixed(1)} s` : null

  // Font choices: builtins + installed pack fonts + imported fonts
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

  const currentFontKey = caps ? `${caps.style.font.kind}:${caps.style.font.ref}` : 'builtin:Anton'

  const uninstalledFontPacks = useMemo(
    () => packs.packsWithKind('font').filter((p) => p.state !== 'installed'),
    [packs],
  )

  // Transcript word selection
  const [selectedWords, setSelectedWords] = useState<number[]>([])
  const [anchorWord, setAnchorWord] = useState<number | null>(null)
  const [editingWord, setEditingWord] = useState<number | null>(null)
  const [draftWord, setDraftWord] = useState('')

  useEffect(() => {
    setSelectedWords((prev) => prev.filter((i) => i >= 0 && i < words.length))
  }, [words.length])

  const handleWordClick = (idx: number, e: React.MouseEvent) => {
    const w = words[idx]
    if (w) clock.seek(w.at)
    if (e.shiftKey && anchorWord !== null) {
      const lo = Math.min(anchorWord, idx)
      const hi = Math.max(anchorWord, idx)
      const range: number[] = []
      for (let i = lo; i <= hi; i++) range.push(i)
      setSelectedWords(range)
    } else if (e.metaKey || e.ctrlKey) {
      setSelectedWords((prev) =>
        prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b),
      )
      setAnchorWord(idx)
    } else {
      setSelectedWords([idx])
      setAnchorWord(idx)
    }
  }

  const cutSelectedWords = () => {
    if (selectedWords.length === 0) return
    const res = apply((cur) => deleteCaptionWords(cur, selectedWords, { cutVideo: true }))
    if (res.ok) setSelectedWords([])
  }

  const wordChoice: '1' | '3' | '5' =
    caps?.max_words === 1 ? '1' : caps?.max_words === 5 ? '5' : '3'

  return (
    <section className="re-panel" data-panel="captions" aria-labelledby="re-h-captions">
      <header className="re-panel-head">
        <h2 id="re-h-captions">Captions</h2>
        <Switch
          label="Captions on"
          hideLabel
          checked={!!caps?.on}
          onChange={(on) => apply((cur) => setCaptionsOn(cur, on))}
        />
      </header>

      {words.length === 0 && (
        <div className="re-words-box">
          {makingWords ? (
            <div className="re-pack-prog">
              <div className="re-pack-prog-row">
                <span className="re-pct">
                  {wordsJob.state === 'queued' ? 'Waiting' : `${wordsPct}%`}
                </span>
                <Button variant="outline" size="sm" onClick={onCancelWords}>
                  Cancel
                </Button>
              </div>
              <div
                role="progressbar"
                aria-label="Making captions"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={wordsPct}
                className="re-bar"
              >
                <i style={{ transform: `scaleX(${wordsPct / 100})` }} />
              </div>
            </div>
          ) : (
            <Button variant="primary" className="re-wide-btn" onClick={() => void onMakeWords()}>
              Make captions
            </Button>
          )}
          {wordsError && (
            <p role="alert" className="re-err-inline">
              {wordsError}
            </p>
          )}
        </div>
      )}

      <div className="re-grid2" role="group" aria-label="Caption looks">
        {LOOK_CARDS.map((card) => (
          <button
            key={card.id}
            type="button"
            className={cx('re-card', card.cls)}
            data-look={card.id}
            aria-pressed={activeLookId === card.id}
            onClick={() => apply((cur) => applyCaptionLookPreset(cur, card.id))}
          >
            <span className="re-demo" aria-hidden="true">
              {card.sampleA} <b>{card.sampleB}</b>
            </span>
            <span className="re-nm">{card.label}</span>
          </button>
        ))}
      </div>

      {caps && (
        <>
          <div className="re-row">
            <label htmlFor="re-cap-font">Font</label>
            <Select
              id="re-cap-font"
              className="re-select-compact"
              value={currentFontKey}
              onChange={(e) => {
                const picked = fontOptions.find((f) => f.key === e.target.value)
                if (picked) apply((cur) => setFontRefForCaptions(cur, picked.ref))
              }}
            >
              {fontOptions.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </Select>
          </div>

          {uninstalledFontPacks.length > 0 && (
            <div className="re-pack-list" aria-label="Font packs">
              {uninstalledFontPacks.map((p) => (
                <PackInstallRow key={p.id} pack={p} kind="font" packs={packs} />
              ))}
            </div>
          )}

          <div className="re-row">
            <label htmlFor="re-cap-size">Size</label>
            <RangeSlider
              id="re-cap-size"
              label="Caption size"
              min={24}
              max={300}
              value={caps.style.size}
              onChange={(v) => apply((cur) => setCaptionsProps(cur, { style: { size: v } }))}
            />
          </div>

          <div className="re-row">
            <span>Words at a time</span>
            <Segmented<'1' | '3' | '5'>
              label="Words at a time"
              size="sm"
              value={wordChoice}
              options={[
                { value: '1', label: '1' },
                { value: '3', label: '3' },
                { value: '5', label: '5' },
              ]}
              onChange={(v) => apply((cur) => setCaptionsProps(cur, { max_words: Number(v) }))}
            />
          </div>

          <div className="re-row">
            <label htmlFor="re-cap-mode">Mode</label>
            <Select
              id="re-cap-mode"
              className="re-select-compact"
              value={caps.mode}
              onChange={(e) =>
                apply((cur) => setCaptionsProps(cur, { mode: e.target.value as CaptionMode }))
              }
            >
              <option value="none">None</option>
              <option value="colour">Colour</option>
              <option value="pop">Pop</option>
              <option value="plate">Plate</option>
              <option value="build">Typewriter</option>
            </Select>
          </div>

          <div className="re-color-grid">
            <label className="re-color-chip">
              <span>Text</span>
              <input
                type="color"
                className="re-color"
                aria-label="Caption text colour"
                value={caps.style.colour}
                onChange={(e) =>
                  apply((cur) => setCaptionsProps(cur, { style: { colour: e.target.value } }))
                }
              />
            </label>
            <label className="re-color-chip">
              <span>Active</span>
              <input
                type="color"
                className="re-color"
                aria-label="Active word colour"
                value={caps.active}
                onChange={(e) => apply((cur) => setCaptionsProps(cur, { active: e.target.value }))}
              />
            </label>
            <label className="re-color-chip">
              <span>Key</span>
              <input
                type="color"
                className="re-color"
                aria-label="Key word colour"
                value={caps.key}
                onChange={(e) => apply((cur) => setCaptionsProps(cur, { key: e.target.value }))}
              />
            </label>
            <label className="re-color-chip">
              <span>Outline</span>
              <input
                type="color"
                className="re-color"
                aria-label="Caption outline colour"
                value={caps.style.outline_colour}
                onChange={(e) =>
                  apply((cur) =>
                    setCaptionsProps(cur, { style: { outline_colour: e.target.value } }),
                  )
                }
              />
            </label>
          </div>

          <div className="re-row">
            <label htmlFor="re-cap-y">Position</label>
            <RangeSlider
              id="re-cap-y"
              label="Caption vertical position"
              min={0}
              max={doc.canvas.h}
              value={caps.y}
              onChange={(v) => apply((cur) => setCaptionsProps(cur, { y: v }))}
            />
          </div>
        </>
      )}

      <button
        type="button"
        className="re-soft re-wide"
        onClick={() => apply((cur) => cutPauses(cur, { peaksByMedia: peaks }))}
      >
        <Scissors size={18} aria-hidden="true" />
        <span>Cut the pauses</span>
        {savedLabel && <small className="re-save-tag">{savedLabel}</small>}
      </button>

      {words.length > 0 && (
        <div className="re-transcript-section">
          <div className="re-row-tight">
            <h3>Transcript</h3>
            {selectedWords.length > 0 && (
              <Button
                variant="danger-ghost"
                size="xs"
                icon={<Trash size={14} aria-hidden="true" />}
                onClick={cutSelectedWords}
              >
                Cut {selectedWords.length}
              </Button>
            )}
          </div>
          <div
            role="region"
            aria-label="Transcript"
            tabIndex={0}
            className="re-transcript"
            onKeyDown={(e) => {
              if (
                (e.key === 'Delete' || e.key === 'Backspace') &&
                selectedWords.length > 0 &&
                editingWord === null
              ) {
                e.preventDefault()
                cutSelectedWords()
              } else if (e.key === 'Escape' && selectedWords.length > 0) {
                setSelectedWords([])
              }
            }}
          >
            {words.map((w, i) => {
              const picked = selectedWords.includes(i)
              if (editingWord === i) {
                return (
                  <input
                    key={`${w.at}-${i}`}
                    type="text"
                    className="re-word-input"
                    aria-label="Edit word"
                    value={draftWord}
                    autoFocus
                    onChange={(e) => setDraftWord(e.target.value)}
                    onBlur={() => {
                      setEditingWord(null)
                      if (draftWord.trim() && draftWord !== w.text) {
                        apply((cur) => editCaptionWordText(cur, i, draftWord.trim()))
                      } else if (!draftWord.trim()) {
                        say('A word cannot be empty.')
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                      if (e.key === 'Escape') setEditingWord(null)
                    }}
                  />
                )
              }
              return (
                <button
                  key={`${w.at}-${i}`}
                  type="button"
                  data-word-index={i}
                  aria-pressed={picked}
                  className={cx('re-word', picked && 're-picked')}
                  onClick={(e) => handleWordClick(i, e)}
                  onDoubleClick={() => {
                    setEditingWord(i)
                    setDraftWord(w.text)
                  }}
                >
                  {w.text}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
