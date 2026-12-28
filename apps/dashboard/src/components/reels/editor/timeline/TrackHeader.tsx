import { useEffect, useRef, useState } from 'react'
import { Eye, EyeSlash, Lock, LockOpen } from '@phosphor-icons/react'
import type { Track, TrackId } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { useWheel } from '../use-wheel'
import { formatVolDb } from './math'
import { clampTrackRowHeight, defaultRowHeightForTrack, defaultTrackCodeAndName } from './prefs'

export interface TrackHeaderProps {
  trackId: TrackId
  meta: Track | undefined
  isSound: boolean
  solo: boolean
  heightPx: number
  meterLevel?: number
  meterRefCallback?: (trackId: TrackId, el: HTMLSpanElement | null) => void
  onUpdateTrack: (id: TrackId, patch: Partial<Omit<Track, 'id'>>) => void
  onToggleSolo: (id: TrackId) => void
  onResizeHeight: (id: TrackId, nextHeightPx: number, groupSameKind: boolean) => void
  onResetHeight: (id: TrackId) => void
  onContextMenu: (id: TrackId, isSound: boolean, x: number, y: number) => void
}

/** Design A sticky track header: code badge, inline rename on double-click, Eye / M / S / Lock controls, live meter, bottom resize grip. */
export function TrackHeader({
  trackId,
  meta,
  isSound,
  solo,
  heightPx,
  meterRefCallback,
  onUpdateTrack,
  onToggleSolo,
  onResizeHeight,
  onResetHeight,
  onContextMenu,
}: TrackHeaderProps) {
  const { code, name: defaultName } = defaultTrackCodeAndName(trackId)
  const displayName = meta?.name ?? defaultName
  const muted = meta?.mute === true
  const hidden = meta?.hidden === true
  const locked = meta?.locked === true
  const vol = meta?.volume ?? 100

  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState(displayName)
  const inputRef = useRef<HTMLInputElement>(null)
  const cleanupDragRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupDragRef.current?.(), [])

  useEffect(() => {
    if (editingName) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editingName])

  const commitRename = () => {
    setEditingName(false)
    const trimmed = draftName.trim().slice(0, 40)
    if (trimmed === displayName) return
    onUpdateTrack(trackId, { name: trimmed === defaultName ? '' : trimmed })
  }

  const cancelRename = () => {
    setEditingName(false)
    setDraftName(displayName)
  }

  const startHeightResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const startY = e.clientY
    const startH = heightPx
    const groupAll = e.altKey

    const onMove = (ev: PointerEvent) => {
      const next = clampTrackRowHeight(startH + (ev.clientY - startY))
      onResizeHeight(trackId, next, groupAll)
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      cleanupDragRef.current = null
    }

    const onUp = () => cleanup()
    cleanupDragRef.current?.()
    cleanupDragRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Shift and scroll up: taller, as over the clips.
  const rowRef = useRef<HTMLDivElement>(null)
  useWheel(rowRef, (e) => {
    if (!e.shiftKey) return
    e.preventDefault()
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX
    if (delta === 0) return
    onResizeHeight(trackId, clampTrackRowHeight(heightPx + (delta < 0 ? 8 : -8)), e.altKey)
  })

  const compact = heightPx < 44
  const showMeterRow = isSound && !compact

  return (
    <div
      ref={rowRef}
      className={cx(
        'tl-hdr',
        isSound && 'tl-hdr-sound',
        muted && 'tl-hdr-muted',
        hidden && 'tl-hdr-hidden',
        locked && 'tl-hdr-locked',
        compact && 'tl-hdr-compact',
      )}
      data-tl-hdr={trackId}
      style={{ height: `${heightPx}px` }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onContextMenu(trackId, isSound, e.clientX, e.clientY)
      }}
    >
      <div className="tl-hdr-top">
        <span className="tl-hdr-code" aria-hidden="true">
          {code}
        </span>

        {editingName ? (
          <input
            ref={inputRef}
            className="tl-hdr-input"
            type="text"
            maxLength={40}
            aria-label={`Rename ${displayName}`}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') commitRename()
              else if (e.key === 'Escape') cancelRename()
            }}
            onPointerDown={(e) => e.stopPropagation()}
          />
        ) : (
          <span
            className="tl-hdr-name"
            title={`${displayName} · double-click to rename`}
            onDoubleClick={(e) => {
              e.stopPropagation()
              setDraftName(displayName)
              setEditingName(true)
            }}
          >
            {displayName}
          </span>
        )}

        <div className="tl-hdr-btns" onPointerDown={(e) => e.stopPropagation()}>
          {isSound ? (
            <>
              <button
                type="button"
                className={cx('tl-hdr-btn', muted && 'tl-hdr-btn-mute')}
                aria-label={muted ? `Unmute ${displayName}` : `Mute ${displayName}`}
                aria-pressed={muted}
                title={muted ? 'Unmute track' : 'Mute track'}
                onClick={() => onUpdateTrack(trackId, { mute: !muted })}
              >
                M
              </button>
              <button
                type="button"
                className={cx('tl-hdr-btn', solo && 'tl-hdr-btn-solo')}
                aria-label={solo ? `Unsolo ${displayName}` : `Solo ${displayName}`}
                aria-pressed={solo}
                title={solo ? 'Unsolo track' : 'Solo track'}
                onClick={() => onToggleSolo(trackId)}
              >
                S
              </button>
            </>
          ) : (
            <button
              type="button"
              className={cx('tl-hdr-btn', hidden && 'tl-hdr-btn-active')}
              aria-label={hidden ? `Show ${displayName}` : `Hide ${displayName}`}
              aria-pressed={hidden}
              title={hidden ? 'Show track' : 'Hide track'}
              onClick={() => onUpdateTrack(trackId, { hidden: !hidden })}
            >
              {hidden ? <EyeSlash size={12} weight="bold" /> : <Eye size={12} weight="bold" />}
            </button>
          )}
          <button
            type="button"
            className={cx('tl-hdr-btn', locked && 'tl-hdr-btn-active')}
            aria-label={locked ? `Unlock ${displayName}` : `Lock ${displayName}`}
            aria-pressed={locked}
            title={locked ? 'Unlock track' : 'Lock track'}
            onClick={() => onUpdateTrack(trackId, { locked: !locked })}
          >
            {locked ? <Lock size={12} weight="bold" /> : <LockOpen size={12} />}
          </button>
        </div>
      </div>

      {showMeterRow && (
        <div className="tl-hdr-sub">
          <div className="tl-hdr-meter" aria-hidden="true">
            <span className="tl-hdr-meter-fill" ref={(el) => meterRefCallback?.(trackId, el)} />
          </div>
          <span className="tl-hdr-db">{formatVolDb(vol)}</span>
        </div>
      )}

      <div
        className="tl-hdr-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Resize ${displayName} height`}
        tabIndex={-1}
        title={`Drag height · double-click reset (${defaultRowHeightForTrack(trackId)}px)`}
        onPointerDown={startHeightResize}
        onDoubleClick={(e) => {
          e.stopPropagation()
          onResetHeight(trackId)
        }}
      />
    </div>
  )
}
