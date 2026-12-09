// The bar under the editor's preview (owner pick A, 6 Dec): the backdrop (three mountain
// swatches first, four chroma/contrast colour dots, and a rainbow dot that opens the rest), the
// sound switch, and the choice of how the preview behaves: Live (the alert stays on screen and
// updates as you edit) or Play once (it plays in once, and plays again only when you press it).

import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Broadcast, Play, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react'
import { IconButton, cx } from '@ferrocast/ui'
import type { Scene } from './DesignStage'
import { BackdropColour } from './BackdropColour'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from '../stage/backdrop'
import { normalizePreviewScene, type PreviewMode } from '../../lib/preview-prefs'

/** The quick flat-colour backdrops: chroma and contrast checks. */
export const BACKDROP_DOTS = [
  { name: 'white', hex: '#ffffff' },
  { name: 'black', hex: '#000000' },
  { name: 'green', hex: '#00b140' },
  { name: 'blue', hex: '#3a5f8a' },
] as const

const MOUNTAIN_IDS = ['bright', 'mixed', 'dark'] as const
type MountainBackdropId = (typeof MOUNTAIN_IDS)[number]

/** Mountain scene swatches shown first in the alert preview bar (default Bright snow first). */
export const MOUNTAIN_BACKDROPS = MOUNTAIN_IDS.map((id) =>
  CANVAS_BACKDROPS.find((b) => b.id === id)!,
)

const SCENE_OPTIONS = (['bright', 'mixed', 'dark', 'checker'] as const).map((id) =>
  CANVAS_BACKDROPS.find((b) => b.id === id)!,
)

const BACKDROP_SWATCH_STYLE: Readonly<Record<CanvasBackdropId, CSSProperties>> = {
  bright: {
    backgroundImage: [
      'radial-gradient(115% 68% at 78% 102%, #6d8cb0 50%, transparent 52%)',
      'radial-gradient(130% 72% at 22% 104%, #9fb9d4 50%, transparent 52%)',
      'linear-gradient(155deg, #f8fbff 0%, #d4e6f7 58%, #bfd4ea 100%)',
    ].join(', '),
  },
  mixed: {
    backgroundImage: [
      'radial-gradient(115% 68% at 78% 102%, #0e1422 50%, transparent 52%)',
      'radial-gradient(130% 72% at 22% 104%, #273452 50%, transparent 52%)',
      'linear-gradient(155deg, #2b3c5e 0%, #7d6272 55%, #38486c 100%)',
    ].join(', '),
  },
  dark: {
    backgroundImage: [
      'radial-gradient(115% 68% at 78% 102%, #050811 50%, transparent 52%)',
      'radial-gradient(130% 72% at 22% 104%, #11192f 50%, transparent 52%)',
      'linear-gradient(155deg, #0b1222 0%, #192b4d 58%, #17223d 100%)',
    ].join(', '),
  },
  checker: {
    backgroundImage:
      'repeating-conic-gradient(var(--fc-surface-3) 0% 25%, var(--fc-surface-2) 0% 50%)',
    backgroundSize: '8px 8px',
  },
}

const isMountainBackdrop = (id: CanvasBackdropId | 'colour'): id is MountainBackdropId =>
  id === 'bright' || id === 'mixed' || id === 'dark'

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
  const resolvedScene = normalizePreviewScene(scene)
  const mountain = isMountainBackdrop(resolvedScene) ? resolvedScene : null
  const dot = resolvedScene === 'colour' ? colour.toLowerCase() : null
  const custom =
    !mountain && (resolvedScene !== 'colour' || !BACKDROP_DOTS.some((d) => d.hex === dot))
  // Selected swatches keep their offset selection ring; on keyboard focus they add an inner text
  // ring and push the Arc halo outward so focus stays distinct on both selected and unselected swatches.
  const swatchClass = (selected: boolean, bordered = true) =>
    cx(
      'fc-press size-6 shrink-0 rounded-full max-[899px]:size-8',
      bordered && 'border border-line-strong',
      selected
        ? 'outline outline-2 outline-offset-2 outline-accent-text focus-visible:outline-2 focus-visible:outline-offset-[4px] focus-visible:outline-accent-text focus-visible:shadow-[0_0_0_1.5px_var(--fc-surface-1),0_0_0_3px_var(--fc-text)]'
        : 'focus-visible:outline-none focus-visible:shadow-[var(--fc-focus)]',
    )
  return (
    <div
      data-testid="preview-bar"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-line py-3"
    >
      <div ref={wrap} className="relative flex min-h-9 min-w-0 flex-wrap items-center gap-2.5">
        <span id={`${id}-l`} className="mr-0.5 text-[14.5px] font-semibold text-text-2">
          Backdrop
        </span>
        <div
          role="group"
          aria-labelledby={`${id}-l`}
          className="flex flex-wrap items-center gap-2 sm:gap-2.5"
        >
          {MOUNTAIN_BACKDROPS.map((b) => (
            <button
              key={b.id}
              type="button"
              aria-label={`Backdrop ${b.label}`}
              title={b.label}
              aria-pressed={mountain === b.id}
              onClick={() => onScene(b.id)}
              style={BACKDROP_SWATCH_STYLE[b.id]}
              className={swatchClass(mountain === b.id)}
            />
          ))}
          {BACKDROP_DOTS.map((d) => (
            <button
              key={d.hex}
              type="button"
              aria-label={`Backdrop ${d.name}`}
              title={d.name}
              aria-pressed={dot === d.hex}
              onClick={() => {
                onColour(d.hex)
                onScene('colour')
              }}
              style={{ backgroundColor: d.hex }}
              className={swatchClass(dot === d.hex)}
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
            className={swatchClass(custom && !open, false)}
          />
        </div>
        {open && (
          <div
            id={`${id}-more`}
            role="group"
            aria-label="More backdrops"
            className="absolute bottom-full left-0 z-20 mb-2 flex w-72 flex-col gap-3 rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {SCENE_OPTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={resolvedScene === s.id}
                  onClick={() => onScene(s.id)}
                  className={cx(
                    'fc-press flex h-9 items-center gap-2 rounded-control border px-2 text-left text-[13px] font-semibold leading-tight whitespace-nowrap',
                    resolvedScene === s.id
                      ? 'fc-picked border-transparent'
                      : 'border-line text-text-2 hover:border-line-strong hover:text-text',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 rounded-full border border-line-strong"
                    style={BACKDROP_SWATCH_STYLE[s.id]}
                  />
                  <span>{s.label}</span>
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
