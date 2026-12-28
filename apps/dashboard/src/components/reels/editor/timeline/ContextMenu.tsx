import { useEffect, useRef, useState } from 'react'
import type { MarkerColour, Ms, ReelDoc, Track, TrackId } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { getAudioSyncOffset, isTrackLocked, type TimelineClipboard } from '../../core/ops'
import type { SelectionItem } from '../../core/store'
import { formatVolDb } from './math'
import type { ContextTarget, MarkerDraft } from './types'

export interface ContextMenuProps {
  target: ContextTarget | null
  markerDraft: MarkerDraft | null
  doc: ReelDoc
  selection: readonly SelectionItem[]
  clipboard: TimelineClipboard | null
  soloTracks: readonly TrackId[]
  chain: boolean
  onClose: () => void
  onSplit: () => void
  onDetachSound: (segmentId: string) => void
  onLinkAudio: (audioId: string, segmentId: string) => void
  onUnlinkAudio: (audioId: string) => void
  onSyncAudio: (audioId: string) => void
  onResetAudioVolume: (audioId: string) => void
  onResetAudioFades: (audioId: string) => void
  onResetSegmentVolume: (segmentId: string) => void
  onDuplicate: () => void
  onCopy: () => void
  onPaste: () => void
  onDelete: () => void
  onApplyTransition: (segmentId: string) => void
  onUpdateTrack: (id: TrackId, patch: Partial<Omit<Track, 'id'>>) => void
  onToggleSolo: (id: TrackId) => void
  onResetTrackHeight: (id: TrackId) => void
  onAddMarker: (atMs: Ms, colour: MarkerColour, label?: string) => void
  onSaveMarker: (id: string | null, at: Ms, colour: MarkerColour, label: string) => void
  onDeleteMarker: (id: string) => void
  onOpenMarkerEdit: (id: string, x: number, y: number) => void
  onFitTimeline: () => void
  onZoomToFrames: (atMs: Ms) => void
}

const COLOURS: readonly { colour: MarkerColour; label: string }[] = [
  { colour: 'orange', label: 'Orange' },
  { colour: 'grey', label: 'Grey' },
  { colour: 'navy', label: 'Navy' },
]

/** Single contextual menu or marker popover (strictly never popup-over-popup). */
export function ContextMenu({
  target,
  markerDraft,
  doc,
  selection,
  clipboard,
  soloTracks,
  chain,
  onClose,
  onSplit,
  onDetachSound,
  onLinkAudio,
  onUnlinkAudio,
  onSyncAudio,
  onResetAudioVolume,
  onResetAudioFades,
  onResetSegmentVolume,
  onDuplicate,
  onCopy,
  onPaste,
  onDelete,
  onApplyTransition,
  onUpdateTrack,
  onToggleSolo,
  onResetTrackHeight,
  onAddMarker,
  onSaveMarker,
  onDeleteMarker,
  onOpenMarkerEdit,
  onFitTimeline,
  onZoomToFrames,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [labelInput, setLabelInput] = useState(markerDraft?.label ?? '')
  const [colourInput, setColourInput] = useState<MarkerColour>(markerDraft?.colour ?? 'orange')

  useEffect(() => {
    if (markerDraft) {
      setLabelInput(markerDraft.label)
      setColourInput(markerDraft.colour)
    }
  }, [markerDraft])

  useEffect(() => {
    if (!target && !markerDraft) return
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [target, markerDraft, onClose])

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800

  if (markerDraft) {
    const left = Math.max(8, Math.min(vw - 248, markerDraft.x))
    const top = Math.max(8, Math.min(vh - 196, markerDraft.y))
    return (
      <div
        ref={menuRef}
        className="tl-ctx tl-marker-pop"
        role="dialog"
        aria-label={markerDraft.id ? 'Edit marker' : 'New marker'}
        style={{ left: `${left}px`, top: `${top}px` }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') onClose()
        }}
      >
        <form
          className="tl-marker-form"
          onSubmit={(e) => {
            e.preventDefault()
            onSaveMarker(
              markerDraft.id,
              markerDraft.at,
              colourInput,
              labelInput.trim().slice(0, 60),
            )
            onClose()
          }}
        >
          <input
            type="text"
            className="tl-ctx-input"
            aria-label="Marker name"
            placeholder="Marker name"
            maxLength={60}
            autoFocus
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
          />
          <div className="tl-marker-colours" role="radiogroup" aria-label="Marker colour">
            {COLOURS.map((c) => (
              <button
                key={c.colour}
                type="button"
                role="radio"
                aria-checked={colourInput === c.colour}
                aria-label={c.label}
                className={cx(
                  'tl-mk-swatch',
                  `tl-mk-swatch-${c.colour}`,
                  colourInput === c.colour && 'tl-mk-swatch-active',
                )}
                onClick={() => setColourInput(c.colour)}
              />
            ))}
          </div>
          <div className="tl-marker-actions">
            {markerDraft.id && (
              <button
                type="button"
                className="tl-ctx-btn tl-ctx-danger"
                onClick={() => {
                  onDeleteMarker(markerDraft.id!)
                  onClose()
                }}
              >
                Delete
              </button>
            )}
            <button type="submit" className="tl-ctx-btn tl-ctx-primary">
              Save
            </button>
          </div>
        </form>
      </div>
    )
  }

  if (!target) return null
  const left = Math.max(8, Math.min(vw - 236, target.x))
  const top = Math.max(8, Math.min(vh - 280, target.y))
  const act = (fn: () => void) => {
    fn()
    onClose()
  }

  const selectedSeg = selection.find(
    (s): s is { kind: 'segment'; id: string } => s.kind === 'segment',
  )

  return (
    <div
      ref={menuRef}
      className="tl-ctx"
      role="menu"
      aria-label="Timeline actions"
      style={{ left: `${left}px`, top: `${top}px` }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {target.kind === 'segment' &&
        (() => {
          const segIdx = doc.main.findIndex((s) => s.id === target.segmentId)
          const seg = segIdx >= 0 ? doc.main[segIdx]! : null
          const linkedVoice = doc.audio.find((a) => a.voice && a.link === target.segmentId)
          const sync = linkedVoice ? getAudioSyncOffset(doc, linkedVoice) : null
          const locked = isTrackLocked(doc, 'video')
          return (
            <>
              {!locked && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(onSplit)}
                >
                  <span>Split at playhead</span>
                  <kbd>S</kbd>
                </button>
              )}
              {seg && !seg.detached && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onDetachSound(seg.id))}
                >
                  <span>Take sound out</span>
                </button>
              )}
              {sync?.outOfSync && linkedVoice && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item tl-ctx-accent"
                  onClick={() => act(() => onSyncAudio(linkedVoice.id))}
                >
                  <span>Put back in sync</span>
                  <kbd>{sync.frames > 0 ? `-${sync.frames}f` : `+${Math.abs(sync.frames)}f`}</kbd>
                </button>
              )}
              {segIdx > 0 && !locked && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onApplyTransition(target.segmentId))}
                >
                  <span>Add transition</span>
                  <kbd>Cmd+T</kbd>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="tl-ctx-item"
                onClick={() => act(onCopy)}
              >
                <span>Copy</span>
                <kbd>Cmd+C</kbd>
              </button>
              {!locked && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(onDuplicate)}
                >
                  <span>Duplicate</span>
                  <kbd>Cmd+D</kbd>
                </button>
              )}
              {!locked && doc.main.length > 1 && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item tl-ctx-danger"
                  onClick={() => act(onDelete)}
                >
                  <span>{chain && linkedVoice ? 'Delete clip and sound' : 'Delete clip'}</span>
                  <kbd>Del</kbd>
                </button>
              )}
            </>
          )
        })()}

      {target.kind === 'streamSound' &&
        (() => {
          const seg = doc.main.find((s) => s.id === target.segmentId)
          return (
            <>
              {seg && !seg.detached && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onDetachSound(seg.id))}
                >
                  <span>Take sound out</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="tl-ctx-item"
                onClick={() => act(onSplit)}
              >
                <span>Split at playhead</span>
                <kbd>S</kbd>
              </button>
              {seg && seg.volume !== 100 && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onResetSegmentVolume(seg.id))}
                >
                  <span>Reset volume</span>
                  <kbd>{formatVolDb(seg.volume)}</kbd>
                </button>
              )}
            </>
          )
        })()}

      {target.kind === 'audio' &&
        (() => {
          const item = doc.audio.find((a) => a.id === target.audioId)
          if (!item) return null
          const sync = getAudioSyncOffset(doc, item)
          const trackId: TrackId = item.voice ? 'sound' : (`audio:${item.lane}` as TrackId)
          const locked = isTrackLocked(doc, trackId)
          return (
            <>
              {sync?.outOfSync && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item tl-ctx-accent"
                  onClick={() => act(() => onSyncAudio(item.id))}
                >
                  <span>Put back in sync</span>
                  <kbd>{sync.frames > 0 ? `+${sync.frames}f` : `${sync.frames}f`}</kbd>
                </button>
              )}
              {item.link ? (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onUnlinkAudio(item.id))}
                >
                  <span>Unlink from video</span>
                  <kbd>Cmd+Opt+L</kbd>
                </button>
              ) : (
                selectedSeg && (
                  <button
                    type="button"
                    role="menuitem"
                    className="tl-ctx-item"
                    onClick={() => act(() => onLinkAudio(item.id, selectedSeg.id))}
                  >
                    <span>Link to selected video</span>
                    <kbd>Cmd+Opt+L</kbd>
                  </button>
                )
              )}
              {!locked && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(onSplit)}
                >
                  <span>Split at playhead</span>
                  <kbd>S</kbd>
                </button>
              )}
              {!locked && (item.fade_in > 0 || item.fade_out > 0) && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onResetAudioFades(item.id))}
                >
                  <span>Remove fades</span>
                </button>
              )}
              {!locked && item.volume !== 100 && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onResetAudioVolume(item.id))}
                >
                  <span>Reset volume (0 dB)</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="tl-ctx-item"
                onClick={() => act(onCopy)}
              >
                <span>Copy</span>
                <kbd>Cmd+C</kbd>
              </button>
              {!locked && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(onDuplicate)}
                >
                  <span>Duplicate</span>
                  <kbd>Cmd+D</kbd>
                </button>
              )}
              {!locked && (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item tl-ctx-danger"
                  onClick={() => act(onDelete)}
                >
                  <span>Delete</span>
                  <kbd>Del</kbd>
                </button>
              )}
            </>
          )
        })()}

      {(target.kind === 'overlay' || target.kind === 'text') && (
        <>
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item"
            onClick={() => act(onSplit)}
          >
            <span>Split at playhead</span>
            <kbd>S</kbd>
          </button>
          <button type="button" role="menuitem" className="tl-ctx-item" onClick={() => act(onCopy)}>
            <span>Copy</span>
            <kbd>Cmd+C</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item"
            onClick={() => act(onDuplicate)}
          >
            <span>Duplicate</span>
            <kbd>Cmd+D</kbd>
          </button>
          {clipboard && (
            <button
              type="button"
              role="menuitem"
              className="tl-ctx-item"
              onClick={() => act(onPaste)}
            >
              <span>Paste at playhead</span>
              <kbd>Cmd+V</kbd>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item tl-ctx-danger"
            onClick={() => act(onDelete)}
          >
            <span>Delete</span>
            <kbd>Del</kbd>
          </button>
        </>
      )}

      {target.kind === 'track' &&
        (() => {
          const meta = doc.tracks?.find((t) => t.id === target.trackId)
          const muted = meta?.mute === true
          const hidden = meta?.hidden === true
          const locked = meta?.locked === true
          const solo = soloTracks.includes(target.trackId)
          return (
            <>
              {target.isSound ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="tl-ctx-item"
                    onClick={() => act(() => onUpdateTrack(target.trackId, { mute: !muted }))}
                  >
                    <span>{muted ? 'Unmute track' : 'Mute track'}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="tl-ctx-item"
                    onClick={() => act(() => onToggleSolo(target.trackId))}
                  >
                    <span>{solo ? 'Unsolo track' : 'Solo track'}</span>
                  </button>
                  {(meta?.volume ?? 100) !== 100 && (
                    <button
                      type="button"
                      role="menuitem"
                      className="tl-ctx-item"
                      onClick={() => act(() => onUpdateTrack(target.trackId, { volume: 100 }))}
                    >
                      <span>Reset track fader</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="tl-ctx-item"
                  onClick={() => act(() => onUpdateTrack(target.trackId, { hidden: !hidden }))}
                >
                  <span>{hidden ? 'Show track' : 'Hide track'}</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="tl-ctx-item"
                onClick={() => act(() => onUpdateTrack(target.trackId, { locked: !locked }))}
              >
                <span>{locked ? 'Unlock track' : 'Lock track'}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="tl-ctx-item"
                onClick={() => act(() => onResetTrackHeight(target.trackId))}
              >
                <span>Reset track height</span>
              </button>
            </>
          )
        })()}

      {target.kind === 'marker' && (
        <>
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item"
            onClick={() => onOpenMarkerEdit(target.markerId, target.x, target.y)}
          >
            <span>Edit marker</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item tl-ctx-danger"
            onClick={() => act(() => onDeleteMarker(target.markerId))}
          >
            <span>Delete marker</span>
          </button>
        </>
      )}

      {target.kind === 'ruler' && (
        <>
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item"
            onClick={() => act(() => onAddMarker(target.atMs, 'orange'))}
          >
            <span>Add marker here</span>
            <kbd>M</kbd>
          </button>
          {clipboard && (
            <button
              type="button"
              role="menuitem"
              className="tl-ctx-item"
              onClick={() => act(onPaste)}
            >
              <span>Paste at playhead</span>
              <kbd>Cmd+V</kbd>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item"
            onClick={() => act(onFitTimeline)}
          >
            <span>Fit reel in view</span>
            <kbd>Shift+Z</kbd>
          </button>
          <button
            type="button"
            role="menuitem"
            className="tl-ctx-item"
            onClick={() => act(() => onZoomToFrames(target.atMs))}
          >
            <span>Zoom to single frames</span>
          </button>
        </>
      )}
    </div>
  )
}
