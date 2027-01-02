import { useEffect, useMemo, useState } from 'react'
import {
  BookmarkSimple,
  Highlighter,
  MagnifyingGlass,
  Scissors,
  Trash,
} from '@phosphor-icons/react'
import {
  jobActive,
  type CaptionMode,
  type ClipJob,
  type ImportedMedia,
  type ReelStyle,
  type TextStyle,
} from '@ferrocast/api'
import { Button, Input, Segmented, Switch, cx } from '@ferrocast/ui'
import {
  autoHighlightCaptionKeywords,
  deleteCaptionWords,
  editCaptionWordText,
  mergeCaptionWords,
  splitCaptionWord,
} from '../../core/ops'
import { findSilences } from '../../core/silence'
import { runSmartCutPauses } from '../cut-pauses'
import { groupCaptionLines } from '../../core/time'
import { captionLook } from '../../review/looks'
import { useEditor } from '../context'
import { SearchableFontPicker, buildFontChoices } from '../inspector/shared'
import {
  applyCaptionLookPreset,
  setCaptionsOn,
  setCaptionsProps,
  setFontRefForCaptions,
  type ExtendedCaptionLook,
} from '../ops'
import { mergeCaptionLines, splitCaptionLineBeforeWord, toggleCaptionWordKey } from '../panel-ops'
import { CaptionPositionPad } from '../ui/CaptionPositionPad'
import { ColorControl } from '../ui/ColorControl'
import { NumericScrub } from '../ui/NumericScrub'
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
  { id: 'typewriter', label: 'Build', sampleA: 'word', sampleB: 'up', cls: 're-c-punch' },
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
  const { api, reelId, store, clock, peaks, say } = useEditor()
  const doc = useDocSelector((d) => d)
  const apply = useApply()
  const [cuttingPauses, setCuttingPauses] = useState(false)

  const [tab, setTab] = useState<'text' | 'style'>('text')
  const [search, setSearch] = useState('')
  const [selectedWords, setSelectedWords] = useState<number[]>([])
  const [anchorWord, setAnchorWord] = useState<number | null>(null)
  const [editingWord, setEditingWord] = useState<number | null>(null)
  const [draftWord, setDraftWord] = useState('')

  const [savingStyle, setSavingStyle] = useState(false)
  const [styleName, setStyleName] = useState('')
  const [styleStatus, setStyleStatus] = useState<string | null>(null)

  const caps = doc.captions
  const words = useMemo(() => caps?.words ?? [], [caps?.words])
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

  const silences = useMemo(() => findSilences(doc, { peaksByMedia: peaks }), [doc, peaks])
  const savedMs = silences.reduce((sum, r) => sum + (r.end - r.at), 0)
  const savedLabel = savedMs >= 100 ? `Saves ${(savedMs / 1000).toFixed(1)} s` : null

  const fontChoices = useMemo(
    () => buildFontChoices(packs.packs, imported, api),
    [packs.packs, imported, api],
  )
  const uninstalledFontPacks = useMemo(
    () => packs.packsWithKind('font').filter((p) => p.state !== 'installed'),
    [packs],
  )

  useEffect(() => {
    setSelectedWords((prev) => prev.filter((i) => i >= 0 && i < words.length))
  }, [words.length])

  const lines = useMemo(
    () => groupCaptionLines(words, caps?.max_words ?? 3),
    [words, caps?.max_words],
  )

  const searchQ = search.trim().toLowerCase()
  const visibleLines = useMemo(() => {
    if (!searchQ) return lines.map((line, lineIdx) => ({ line, lineIdx }))
    return lines
      .map((line, lineIdx) => ({ line, lineIdx }))
      .filter(({ line }) => line.words.some((w) => w.text.toLowerCase().includes(searchQ)))
  }, [lines, searchQ])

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

  const primaryWordIdx = selectedWords.length === 1 ? selectedWords[0]! : null
  const primaryWord = primaryWordIdx !== null ? words[primaryWordIdx] : undefined

  const patchStyle = (style: Partial<TextStyle>) => {
    apply((cur) => setCaptionsProps(cur, { style }))
  }

  const saveAsMyStyle = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!caps || savingStyle) return
    const nm = styleName.trim() || `Style ${Date.now().toString().slice(-4)}`
    setSavingStyle(true)
    setStyleStatus(null)
    try {
      const existing = await api.styles()
      const firstSeg = doc.main[0]
      const newStyle: ReelStyle = {
        id: `st_${Date.now().toString(36)}`,
        name: nm,
        layout: firstSeg?.layout.kind === 'custom' ? 'split' : (firstSeg?.layout.kind ?? 'split'),
        captions: {
          mode: caps.mode,
          active: caps.active,
          key: caps.key,
          x: caps.x,
          y: caps.y,
          max_words: caps.max_words,
          style: structuredClone(caps.style),
        },
        look: firstSeg?.colour ? structuredClone(firstSeg.colour) : null,
        transition: doc.main[1]?.transition ? structuredClone(doc.main[1].transition) : null,
      }
      await api.saveStyles([...existing.styles, newStyle])
      setStyleName('')
      setStyleStatus(`Saved "${nm}"`)
    } catch {
      say("Couldn't save that style right now. Check the connection and try again.")
    } finally {
      setSavingStyle(false)
    }
  }

  return (
    <section className="re-panel" data-panel="captions" aria-label="Captions">
      <div className="re-panel-head">
        <span className="re-scrub-label">Show captions</span>
        <Switch
          label="Captions on"
          hideLabel
          checked={!!caps?.on}
          onChange={(on) => apply((cur) => setCaptionsOn(cur, on))}
        />
      </div>

      {words.length === 0 && (
        <div className="re-words-box">
          {makingWords ? (
            <div className="re-pack-prog-row">
              <div
                role="progressbar"
                aria-label="Making captions"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={wordsPct}
                className="re-pack-prog re-bar"
              >
                <i style={{ transform: `scaleX(${Math.max(0.06, wordsPct / 100)})` }} />
              </div>
              <span className="re-pct">
                {wordsJob.state === 'queued' ? 'Waiting' : `${wordsPct}%`}
              </span>
              <Button variant="outline" size="xs" onClick={onCancelWords}>
                Cancel
              </Button>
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

      <button
        type="button"
        className="re-soft re-wide"
        disabled={cuttingPauses}
        onClick={() => {
          if (cuttingPauses) return
          setCuttingPauses(true)
          const cur = store.getState().doc
          void runSmartCutPauses(api, reelId, cur, peaks)
            .then(({ result, notice }) => {
              const applied = apply((latest) =>
                latest === cur
                  ? result
                  : {
                      ok: false,
                      reason: 'The timeline changed while finding pauses. Try again.',
                    },
              )
              if (applied.ok && notice) say(notice)
            })
            .finally(() => setCuttingPauses(false))
        }}
      >
        <Scissors size={16} aria-hidden="true" />
        <span>{cuttingPauses ? 'Cutting pauses…' : 'Cut the pauses'}</span>
        {savedLabel && <small className="re-save-tag">{savedLabel}</small>}
      </button>

      <Segmented
        label="Captions view"
        size="sm"
        even
        value={tab}
        options={[
          { value: 'text', label: 'Text' },
          { value: 'style', label: 'Style' },
        ]}
        onChange={setTab}
      />

      {tab === 'text' && (
        <div className="re-ins-stack">
          {words.length === 0 ? (
            <div className="re-empty">
              <p className="re-empty-msg">No caption words yet.</p>
            </div>
          ) : (
            <>
              <div className="re-search-box">
                <MagnifyingGlass size={14} className="re-search-ic" aria-hidden="true" />
                <Input
                  aria-label="Search captions"
                  placeholder="Search words"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                className="re-wide-btn"
                icon={<Highlighter size={14} aria-hidden="true" />}
                onClick={() => {
                  const beforeKeys = words.filter((w) => w.key).length
                  const res = apply((cur) => autoHighlightCaptionKeywords(cur))
                  if (res.ok) {
                    const afterKeys =
                      res.doc.captions?.words.filter((w) => w.key).length ?? beforeKeys
                    const added = afterKeys - beforeKeys
                    say(added === 1 ? 'Highlighted 1 key word.' : `Highlighted ${added} key words.`)
                  }
                }}
              >
                Highlight key words
              </Button>

              {selectedWords.length > 0 && (
                <div className="re-sec-subcard">
                  <div className="re-row-actions">
                    {primaryWord && primaryWordIdx !== null && (
                      <>
                        <Button
                          variant={primaryWord.key ? 'secondary' : 'outline'}
                          size="xs"
                          onClick={() => apply((cur) => toggleCaptionWordKey(cur, primaryWordIdx))}
                        >
                          {primaryWord.key ? 'Key on' : 'Key word'}
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            apply((cur) => splitCaptionLineBeforeWord(cur, primaryWordIdx))
                          }
                        >
                          Split line
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => apply((cur) => splitCaptionWord(cur, primaryWordIdx))}
                        >
                          Split word
                        </Button>
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={primaryWordIdx >= words.length - 1}
                          onClick={() =>
                            apply((cur) =>
                              mergeCaptionWords(cur, primaryWordIdx, primaryWordIdx + 1),
                            )
                          }
                        >
                          Merge word
                        </Button>
                      </>
                    )}
                    <Button
                      variant="danger-ghost"
                      size="xs"
                      icon={<Trash size={13} aria-hidden="true" />}
                      onClick={cutSelectedWords}
                    >
                      Cut {selectedWords.length}
                    </Button>
                  </div>
                </div>
              )}

              <div
                role="region"
                aria-label="Transcript"
                tabIndex={0}
                className="re-cue-list re-transcript"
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
                {visibleLines.map(({ line, lineIdx }) => (
                  <div key={`${line.startIndex}-${line.at}`} className="re-cue-line">
                    <div className="re-cue-head">
                      <button
                        type="button"
                        className="re-cue-time"
                        onClick={() => clock.seek(line.at)}
                      >
                        {(line.at / 1000).toFixed(1)}s
                      </button>
                      {lineIdx < lines.length - 1 && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => apply((cur) => mergeCaptionLines(cur, lineIdx))}
                        >
                          Merge line
                        </Button>
                      )}
                    </div>
                    <div className="re-cue-words">
                      {line.words.map((w, localIdx) => {
                        const i = line.startIndex + localIdx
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
                            data-key={w.key ? 'true' : undefined}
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
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'style' && (
        <div className="re-ins-stack">
          <div className="re-cap-row-scroll" role="group" aria-label="Caption looks">
            {LOOK_CARDS.map((card) => (
              <button
                key={card.id}
                type="button"
                className={cx('re-card re-cap-look-tile', card.cls)}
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
              <SearchableFontPicker
                label="Font"
                value={caps.style.font}
                choices={fontChoices}
                onChange={(font) => apply((cur) => setFontRefForCaptions(cur, font))}
              />

              <div className="re-sec">
                <NumericScrub
                  label="Size"
                  min={36}
                  max={220}
                  step={2}
                  unit="px"
                  defaultValue={140}
                  value={caps.style.size}
                  onChange={(size) => patchStyle({ size })}
                />
                <div className="re-ins-row">
                  <span className="re-scrub-label">Words</span>
                  <Segmented
                    label="Words per line"
                    size="sm"
                    even
                    value={String(caps.max_words)}
                    options={[
                      { value: '1', label: '1' },
                      { value: '2', label: '2' },
                      { value: '3', label: '3' },
                      { value: '4', label: '4' },
                      { value: '5', label: '5' },
                    ]}
                    onChange={(v) =>
                      apply((cur) => setCaptionsProps(cur, { max_words: Number(v) }))
                    }
                  />
                </div>
                <div className="re-field-stack">
                  <span className="re-scrub-label">Mode</span>
                  <Segmented
                    label="Caption mode"
                    size="sm"
                    even
                    value={caps.mode}
                    options={[
                      { value: 'colour', label: 'Word' },
                      { value: 'pop', label: 'Pop' },
                      { value: 'plate', label: 'Plate' },
                      { value: 'build', label: 'Build' },
                    ]}
                    onChange={(mode) =>
                      apply((cur) => setCaptionsProps(cur, { mode: mode as CaptionMode }))
                    }
                  />
                </div>
                <div className="re-ins-row">
                  <span className="re-scrub-label">Capitals</span>
                  <Switch
                    label="Uppercase"
                    hideLabel
                    checked={caps.style.upper}
                    onChange={(upper) => patchStyle({ upper })}
                  />
                </div>
              </div>

              <div className="re-sec">
                <CaptionPositionPad doc={doc} />
              </div>

              <div className="re-sec">
                <ColorControl
                  label="Text"
                  value={caps.style.colour}
                  defaultValue="#ffffff"
                  onChange={(colour) => patchStyle({ colour })}
                />
                <ColorControl
                  label="Spoken"
                  value={caps.active}
                  defaultValue="#ffa424"
                  onChange={(active) => apply((cur) => setCaptionsProps(cur, { active }))}
                />
                <ColorControl
                  label="Key word"
                  value={caps.key}
                  defaultValue="#33d4ff"
                  onChange={(key) => apply((cur) => setCaptionsProps(cur, { key }))}
                />
                <NumericScrub
                  label="Outline"
                  min={0}
                  max={24}
                  step={1}
                  unit="px"
                  defaultValue={8}
                  value={caps.style.outline}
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
                  onChange={(shadow) => patchStyle({ shadow })}
                />
                <NumericScrub
                  label="Letter space"
                  min={-10}
                  max={40}
                  step={1}
                  unit="px"
                  defaultValue={0}
                  value={caps.style.spacing}
                  onChange={(spacing) => patchStyle({ spacing })}
                />
                <div className="re-ins-row">
                  <span className="re-scrub-label">Plate</span>
                  <Switch
                    label="Caption plate"
                    hideLabel
                    checked={caps.style.plate !== null}
                    onChange={(on) =>
                      patchStyle({
                        plate: on ? { colour: '#0c1218', opacity: 80, pad: 16 } : null,
                      })
                    }
                  />
                </div>
                {caps.style.plate && (
                  <ColorControl
                    label="Plate colour"
                    value={caps.style.plate.colour}
                    defaultValue="#0c1218"
                    onChange={(colour) => patchStyle({ plate: { ...caps.style.plate!, colour } })}
                  />
                )}
              </div>

              <div className="re-sec">
                <form className="re-style-form" onSubmit={(e) => void saveAsMyStyle(e)}>
                  <Input
                    aria-label="My caption style name"
                    placeholder="My style name"
                    value={styleName}
                    onChange={(e) => setStyleName(e.target.value)}
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    busy={savingStyle}
                    icon={<BookmarkSimple size={13} aria-hidden="true" />}
                  >
                    Save style
                  </Button>
                </form>
                {styleStatus && <span className="re-save-tag">{styleStatus}</span>}
              </div>
            </>
          )}

          {uninstalledFontPacks.length > 0 && (
            <div className="re-pack-list">
              {uninstalledFontPacks.map((p) => (
                <PackInstallRow key={p.id} pack={p} kind="font" packs={packs} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
