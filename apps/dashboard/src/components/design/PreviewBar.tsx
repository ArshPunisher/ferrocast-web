// The bar under the editor's preview (owner pick A, 6 Dec): the backdrop (four colour dots and
// a rainbow dot that opens the rest), the sound switch, and the choice of how the preview
// behaves: Live (the alert stays on screen and updates as you edit) or Play once (it plays in
// once, and plays again only when you press it).

import { useEffect, useId, useRef, useState } from 'react'
import { Broadcast, Play, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react'
import { IconButton, cx } from '@ferrocast/ui'
import type { Scene } from './DesignStage'
import { BackdropColour } from './BackdropColour'
import type { PreviewMode } from '../../lib/preview-prefs'

/** The quick backdrops: the colours an alert most often has to read on. */
export const BACKDROP_DOTS = [
  { name: 'white', hex: '#ffffff' },
  { name: 'black', hex: '#000000' },
  { name: 'green', hex: '#00b140' },
  { name: 'blue', hex: '#3a5f8a' },
] as const

const SCENES: { id: Scene; label: string }[] = [
  { id: 'game', label: 'Game' },
  { id: 'light', label: 'Bright' },
  { id: 'checker', label: 'Clear' },
]

export function PreviewBar({
  scene,
  colour,
  onScene,
  onColour,
  framing,
  onFraming,
  sound,
  onSound,
  mode,
  onMode,
  onPlay,
}: {
  scene: Scene
  colour: string
  onScene: (s: Scene) => void
  onColour: (hex: string) => void
  framing: 'zoom' | 'fit' | 'scene'
  onFraming: (f: 'zoom' | 'fit' | 'scene') => void
  sound: boolean
  onSound: () => void
  mode: PreviewMode
  onMode: (m: PreviewMode) => void
  /** Plays the alert in again: pressing "Play once" while it is already the mode. */
  onPlay: () => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      // The control that had focus goes with the popup: focus goes back to its button.
      if (wrap.current?.contains(document.activeElement)) more.current?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const dot = scene === 'colour' ? colour.toLowerCase() : null
  const custom = scene !== 'colour' || !BACKDROP_DOTS.some((d) => d.hex === dot)
  const ring = 'outline outline-2 outline-offset-2 outline-accent-text'
  return (
    <div
      data-testid="preview-bar"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-line py-3"
    >
      <div ref={wrap} className="relative flex min-h-9 items-center gap-2.5">
        <span id={`${id}-l`} className="mr-0.5 text-[14.5px] font-semibold text-text-2">
          Backdrop
        </span>
        <div role="group" aria-labelledby={`${id}-l`} className="flex items-center gap-2.5">
          {BACKDROP_DOTS.map((d) => (
            <button
              key={d.hex}
              type="button"
              aria-label={`Backdrop ${d.name}`}
              aria-pressed={dot === d.hex}
              onClick={() => {
                onColour(d.hex)
                onScene('colour')
              }}
              style={{ backgroundColor: d.hex }}
              className={cx(
                'fc-press size-6 shrink-0 rounded-full border border-black/25 max-[899px]:size-8',
                dot === d.hex && ring,
              )}
            />
          ))}
          <button
            ref={more}
            type="button"
            aria-label="More backdrops"
            aria-expanded={open}
            aria-controls={`${id}-more`}
            onClick={() => setOpen((v) => !v)}
            style={{
              background:
                'conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #00c7ff, #5856d6, #ff2d92, #ff3b30)',
            }}
            className={cx(
              'fc-press size-6 shrink-0 rounded-full max-[899px]:size-8',
              custom && !open && ring,
            )}
          />
        </div>
        {open && (
          <div
            id={`${id}-more`}
            role="group"
            aria-label="More backdrops"
            className="absolute bottom-full left-0 z-20 mb-2 flex w-72 flex-col gap-3 rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
          >
            <div className="flex gap-1.5">
              {SCENES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={scene === s.id}
                  onClick={() => onScene(s.id)}
                  className={cx(
                    'fc-press h-9 flex-1 rounded-control border px-1 text-[13px] font-semibold leading-tight',
                    scene === s.id
                      ? 'fc-picked border-transparent'
                      : 'border-line text-text-2 hover:border-line-strong',
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <BackdropColour
              value={colour}
              onChange={(hex) => {
                onColour(hex)
                onScene('colour')
              }}
            />
            <div role="group" aria-label="Preview size" className="flex gap-1.5">
              {(
                [
                  ['zoom', 'Zoomed'],
                  ['fit', 'Fit'],
                  ['scene', 'Real size (as on stream)'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={framing === v}
                  onClick={() => onFraming(v)}
                  className={cx(
                    'fc-press h-9 flex-1 rounded-control border px-1 text-[13px] font-semibold leading-tight',
                    framing === v
                      ? 'fc-picked border-transparent'
                      : 'border-line text-text-2 hover:border-line-strong',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="ml-auto flex min-h-9 items-center gap-2">
        <IconButton
          size="sm"
          variant="ghost"
          label={sound ? 'Mute preview' : 'Play preview sound'}
          aria-pressed={sound}
          onClick={onSound}
        >
          {sound ? <SpeakerHigh size={18} /> : <SpeakerSlash size={18} />}
        </IconButton>
        <span aria-hidden="true" className="h-6 w-px bg-line" />
        <div
          role="group"
          aria-label="Preview mode"
          className="inline-flex rounded-[10px] bg-surface-2 p-[3px]"
        >
          {(
            [
              ['once', 'Play once', Play],
              ['live', 'Live', Broadcast],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              aria-pressed={mode === v}
              title={
                v === 'live'
                  ? 'The alert stays on screen and updates as you edit'
                  : 'Plays the alert in once; press again to replay'
              }
              // Play once plays after the mode has taken effect (the Designer does it), not here,
              // where the stage would still be held and the new mode would cut the play short. When
              // it already is the mode, pressing it plays the alert again: playing lives here.
              onClick={() => (v === 'once' && mode === 'once' ? onPlay() : onMode(v))}
              className={cx(
                'fc-press inline-flex h-[30px] items-center gap-1.5 rounded-[8px] px-3 text-[14.5px] font-semibold',
                mode === v
                  ? 'bg-surface-1 text-accent-text shadow-sm'
                  : 'text-text-2 hover:text-text',
              )}
            >
              <Icon size={16} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
