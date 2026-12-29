import { useState, type CSSProperties } from 'react'
import {
  ArrowsClockwise,
  ArrowsInLineHorizontal,
  Check,
  Copy,
  Gauge,
  LinkBreak,
  MagnifyingGlassPlus,
  PencilSimple,
  Scissors,
  SpeakerHigh,
  SpeakerSlash,
  SplitHorizontal,
  Trash,
} from '@phosphor-icons/react'
import { layoutMain, segmentLen, type ReelDoc } from '@ferrocast/api'
import {
  addZoom,
  deleteCaptionWords,
  detachSegmentSound,
  getAudioSyncOffset,
  mergeCaptionWords,
  moveAudio,
  setSegmentSpeed,
  setSegmentVolume,
  syncLinkedAudio,
} from '../../core/ops'
import type { ReelStore, ReelStoreState, SelectionItem } from '../../core/store'
import { deleteSelected, duplicateSelected, splitSelectedAtPlayhead } from './ops-helpers'

const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const

export interface SelectionBarProps {
  doc: ReelDoc
  selection: readonly SelectionItem[]
  ripple: boolean
  store: ReelStore
  getPlayheadMs: () => number
  say: (msg: string) => void
  onEditWord: (wordIndex: number) => void
}

type BarPanel = 'actions' | 'speed' | 'volume'

/** Compact floating toolbar above the current selection with context-matched icon actions. */
export function SelectionBar({
  doc,
  selection,
  ripple,
  store,
  getPlayheadMs,
  say,
  onEditWord,
}: SelectionBarProps) {
  const [panel, setPanel] = useState<BarPanel>('actions')

  if (selection.length === 0) return null

  const applyOp = (fn: Parameters<ReelStoreState['apply']>[0], group?: string) => {
    const res = store.getState().apply(fn, group ? { group } : undefined)
    if (!res.ok) say(res.reason)
    return res
  }

  const single = selection.length === 1 ? selection[0]! : null
  const allWords = selection.every((s) => s.kind === 'word')
  const wordIndices = allWords
    ? selection
        .map((s) => (s as Extract<SelectionItem, { kind: 'word' }>).index)
        .sort((a, b) => a - b)
    : []
  const contiguousWords =
    wordIndices.length >= 2 &&
    wordIndices.every((idx, pos) => pos === 0 || idx === wordIndices[pos - 1]! + 1)

  const selectedSeg =
    single?.kind === 'segment' ? (doc.main.find((s) => s.id === single.id) ?? null) : null
  const selectedAudio =
    single?.kind === 'audio' ? (doc.audio.find((a) => a.id === single.id) ?? null) : null
  const linkedVoice = selectedSeg
    ? (doc.audio.find((a) => a.voice && a.link === selectedSeg.id) ?? null)
    : selectedAudio
  const syncStatus = linkedVoice ? getAudioSyncOffset(doc, linkedVoice) : null
  const chain = store.getState().chain
  const selectedTransition =
    single?.kind === 'transition' ? (doc.main.find((s) => s.id === single.segmentId) ?? null) : null
  const selectedZoom =
    single?.kind === 'zoom'
      ? (doc.main.find((s) => s.id === single.segmentId)?.zooms[single.index] ?? null)
      : null

  const canSplit =
    single?.kind === 'segment' ||
    single?.kind === 'overlay' ||
    single?.kind === 'text' ||
    single?.kind === 'audio' ||
    single?.kind === 'word'
  const canDuplicate = selection.some(
    (s) => s.kind === 'segment' || s.kind === 'overlay' || s.kind === 'text' || s.kind === 'audio',
  )

  if (panel === 'speed' && selectedSeg) {
    return (
      <div
        className="tl-selbar"
        role="toolbar"
        aria-label="Speed controls"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span className="tl-sel-pill">{selectedSeg.speed.toFixed(2).replace(/\.00$/, '')}x</span>
        {SPEED_PRESETS.map((sp) => (
          <button
            key={sp}
            type="button"
            className="tl-sel-preset"
            aria-pressed={Math.abs(selectedSeg.speed - sp) < 0.01}
            onClick={() => applyOp((d) => setSegmentSpeed(d, selectedSeg.id, sp, { ripple }))}
          >
            {sp}x
          </button>
        ))}
        <input
          type="range"
          className="tl-sel-range"
          aria-label="Speed"
          min={0.25}
          max={4}
          step={0.05}
          value={selectedSeg.speed}
          style={
            {
              '--fill': `${Math.min(100, Math.max(0, ((selectedSeg.speed - 0.25) / 3.75) * 100))}%`,
            } as CSSProperties
          }
          onPointerDown={() => store.getState().beginDrag('speed')}
          onPointerUp={() => store.getState().endDrag()}
          onPointerCancel={() => store.getState().endDrag()}
          onBlur={() => store.getState().endDrag()}
          onChange={(e) =>
            applyOp((d) => setSegmentSpeed(d, selectedSeg.id, Number(e.target.value), { ripple }))
          }
        />
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Done"
          title="Done"
          onClick={() => setPanel('actions')}
        >
          <Check size={16} aria-hidden="true" />
        </button>
      </div>
    )
  }

  if (panel === 'volume' && (selectedSeg || selectedAudio)) {
    const currentVol = selectedSeg ? selectedSeg.volume : selectedAudio!.volume
    const setVol = (v: number) => {
      if (selectedSeg) applyOp((d) => setSegmentVolume(d, selectedSeg.id, v))
      else if (selectedAudio) applyOp((d) => moveAudio(d, selectedAudio.id, { volume: v }))
    }
    return (
      <div
        className="tl-selbar"
        role="toolbar"
        aria-label="Volume controls"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="tl-sel-btn"
          aria-label={currentVol === 0 ? 'Unmute' : 'Mute'}
          title={currentVol === 0 ? 'Unmute' : 'Mute'}
          onClick={() => setVol(currentVol === 0 ? 100 : 0)}
        >
          {currentVol === 0 ? (
            <SpeakerSlash size={16} aria-hidden="true" />
          ) : (
            <SpeakerHigh size={16} aria-hidden="true" />
          )}
        </button>
        <input
          type="range"
          className="tl-sel-range"
          aria-label="Volume"
          min={0}
          max={200}
          step={5}
          value={currentVol}
          style={
            {
              '--fill': `${Math.min(100, Math.max(0, (currentVol / 200) * 100))}%`,
            } as CSSProperties
          }
          onPointerDown={() => store.getState().beginDrag('volume')}
          onPointerUp={() => store.getState().endDrag()}
          onPointerCancel={() => store.getState().endDrag()}
          onBlur={() => store.getState().endDrag()}
          onChange={(e) => setVol(Number(e.target.value))}
        />
        <span className="tl-sel-pill">{Math.round(currentVol)}%</span>
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Done"
          title="Done"
          onClick={() => setPanel('actions')}
        >
          <Check size={16} aria-hidden="true" />
        </button>
      </div>
    )
  }

  return (
    <div
      className="tl-selbar"
      role="toolbar"
      aria-label="Selection actions"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {selectedTransition?.transition && (
        <span className="tl-sel-pill">{selectedTransition.transition.kind.replace('_', ' ')}</span>
      )}
      {selectedZoom && <span className="tl-sel-pill">{selectedZoom.scale.toFixed(1)}x</span>}
      {!allWords && selection.length > 1 && (
        <span className="tl-sel-pill">{selection.length} selected</span>
      )}

      {single?.kind === 'word' && (
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Edit word"
          title="Edit word"
          onClick={() => onEditWord(single.index)}
        >
          <PencilSimple size={15} aria-hidden="true" />
        </button>
      )}

      {canSplit && (
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Split"
          title="Split"
          onClick={() =>
            applyOp((d) => splitSelectedAtPlayhead(d, selection, getPlayheadMs(), { chain }))
          }
        >
          <SplitHorizontal size={15} aria-hidden="true" />
        </button>
      )}

      {syncStatus?.outOfSync && linkedVoice && (
        <button
          type="button"
          className="tl-sel-btn"
          data-tone="primary"
          aria-label="Put back in sync"
          title="Put back in sync"
          onClick={() => applyOp((d) => syncLinkedAudio(d, linkedVoice.id))}
        >
          <ArrowsClockwise size={15} aria-hidden="true" />
          <span>Put back in sync</span>
        </button>
      )}

      {selectedSeg && !selectedSeg.detached && (
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Take sound out"
          title="Take sound out"
          onClick={() => applyOp((d) => detachSegmentSound(d, selectedSeg.id))}
        >
          <LinkBreak size={15} aria-hidden="true" />
        </button>
      )}

      {contiguousWords && (
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Merge words"
          title="Merge words"
          onClick={() =>
            applyOp((d) =>
              mergeCaptionWords(d, wordIndices[0]!, wordIndices[wordIndices.length - 1]!),
            )
          }
        >
          <ArrowsInLineHorizontal size={15} aria-hidden="true" />
        </button>
      )}

      {canDuplicate && (
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Duplicate"
          title="Duplicate"
          onClick={() => {
            let nextSel: SelectionItem[] = []
            const res = applyOp((d) => {
              const dup = duplicateSelected(d, selection, ripple, { chain })
              nextSel = dup.created
              return dup.res
            })
            if (res.ok && nextSel.length > 0) store.getState().select(nextSel)
          }}
        >
          <Copy size={15} aria-hidden="true" />
        </button>
      )}

      {selectedSeg && (
        <>
          <button
            type="button"
            className="tl-sel-btn"
            aria-label="Speed"
            title="Speed"
            onClick={() => setPanel('speed')}
          >
            <Gauge size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tl-sel-btn"
            aria-label="Volume"
            title="Volume"
            onClick={() => setPanel('volume')}
          >
            <SpeakerHigh size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tl-sel-btn"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => {
              const idx = doc.main.findIndex((s) => s.id === selectedSeg.id)
              if (idx === -1) return
              const segStart = layoutMain(doc.main).starts[idx]!
              const segLength = segmentLen(selectedSeg)
              const rel = Math.round(getPlayheadMs() - segStart)
              const at = rel >= 0 && rel < segLength - 120 ? rel : 0
              const dur = Math.min(1500, segLength - at)
              const ramp = Math.min(300, Math.floor(dur / 3))
              applyOp((d) =>
                addZoom(d, selectedSeg.id, {
                  at,
                  dur,
                  in_dur: ramp,
                  out_dur: ramp,
                  scale: 1.3,
                  cx: 0.5,
                  cy: 0.5,
                  ease: 'out',
                }),
              )
            }}
          >
            <MagnifyingGlassPlus size={15} aria-hidden="true" />
          </button>
        </>
      )}

      {selectedAudio && (
        <button
          type="button"
          className="tl-sel-btn"
          aria-label="Volume"
          title="Volume"
          onClick={() => setPanel('volume')}
        >
          <SpeakerHigh size={15} aria-hidden="true" />
        </button>
      )}

      {allWords && (
        <button
          type="button"
          className="tl-sel-btn"
          data-tone="primary"
          aria-label="Cut from video"
          title="Cut from video"
          onClick={() =>
            applyOp((d) => deleteCaptionWords(d, wordIndices, { cutVideo: true, ripple }))
          }
        >
          <Scissors size={15} aria-hidden="true" />
          <span>Cut from video</span>
        </button>
      )}

      <button
        type="button"
        className="tl-sel-btn"
        data-tone="danger"
        aria-label="Delete"
        title="Delete"
        onClick={() => applyOp((d) => deleteSelected(d, selection, ripple, { chain }))}
      >
        <Trash size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
