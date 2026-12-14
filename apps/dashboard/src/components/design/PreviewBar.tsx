// The unified bar under the editor's preview: three quick backdrops (Mixed arena, White, Black)
// and a rainbow More backdrops button (all backdrops + preview size) on the left; preview sound
// and Play once / Live in the middle; test amount, More test options (Long name, Clear queue,
// sample source) and Send to stream (or Connect to send) on the right.

import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  Broadcast,
  Check,
  DotsThree,
  PaperPlaneTilt,
  Play,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
} from '@phosphor-icons/react'
import { Button, IconButton, Input, PopoverSurface, buttonStyle, cx } from '@ferrocast/ui'
import type { Scene } from './DesignStage'
import { BackdropColour } from './BackdropColour'
import { CANVAS_BACKDROPS, type CanvasBackdropId } from '../stage/backdrop'
import { normalizePreviewScene, type PreviewMode } from '../../lib/preview-prefs'

/** All flat-colour backdrop presets (white and black also appear as quick buttons on the bar). */
export const BACKDROP_DOTS = [
  { name: 'white', label: 'White', hex: '#ffffff' },
  { name: 'black', label: 'Black', hex: '#000000' },
  { name: 'green', label: 'Green', hex: '#00b140' },
  { name: 'blue', label: 'Blue', hex: '#3a5f8a' },
] as const

const QUICK_DOTS = BACKDROP_DOTS.filter((d) => d.name === 'white' || d.name === 'black')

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

export interface PreviewTestProps {
  hasAmount: boolean
  amount: number | null
  onAmount: (v: number | null) => void
  /** Why this amount cannot be sent; the text itself is shown in `warnings`. */
  amountError?: string | null | undefined
  longName: boolean
  onLongName: () => void
  waiting: number
  clearingQueue: boolean
  onClearQueue: () => void
  sampleCaption: string | null
  canSend: boolean
  sending: boolean
  sendDisabled: boolean
  onSend: () => void
  connectLabel: string
  connectHref: string
  notConnectedReason: string
  warnings?: ReactNode | undefined
}

function cycleButtons(container: HTMLElement | null, e: KeyboardEvent) {
  const buttons = Array.from(
    container?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
  )
  if (buttons.length === 0) return
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
    e.preventDefault()
    buttons[(i + 1) % buttons.length]?.focus()
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
    e.preventDefault()
    buttons[(i - 1 + buttons.length) % buttons.length]?.focus()
  } else if (e.key === 'Home') {
    e.preventDefault()
    buttons[0]?.focus()
  } else if (e.key === 'End') {
    e.preventDefault()
    buttons[buttons.length - 1]?.focus()
  }
}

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
  test,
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
  test?: PreviewTestProps | undefined
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const [testOpen, setTestOpen] = useState(false)
  const id = useId()
  const moreBtn = useRef<HTMLButtonElement>(null)
  const moreMenu = useRef<HTMLElement>(null)
  const testMoreBtn = useRef<HTMLButtonElement>(null)
  const testMenu = useRef<HTMLElement>(null)

  const resolvedScene = normalizePreviewScene(scene)
  const dot = resolvedScene === 'colour' ? colour.toLowerCase() : null
  const mixedSelected = resolvedScene === 'mixed'
  const quickDotSelected = resolvedScene === 'colour' && QUICK_DOTS.some((d) => d.hex === dot)
  const moreSelected = !mixedSelected && !quickDotSelected

  // Selected swatches keep their offset selection ring; on keyboard focus they add an inner text
  // ring and push the Arc halo outward so focus stays distinct on both selected and unselected swatches.
  const swatchClass = (selected: boolean, bordered = true) =>
    cx(
      'fc-press relative size-6 shrink-0 rounded-full @max-[459px]:size-8 @max-[459px]:after:absolute @max-[459px]:after:-inset-1 @max-[459px]:after:content-[""]',
      bordered && 'border border-line-strong',
      selected
        ? 'outline outline-2 outline-offset-2 outline-accent-text focus-visible:outline-2 focus-visible:outline-offset-[4px] focus-visible:outline-accent-text focus-visible:shadow-[0_0_0_1.5px_var(--fc-surface-1),0_0_0_3px_var(--fc-text)]'
        : 'focus-visible:outline-none focus-visible:shadow-[var(--fc-focus)]',
    )

  const modeLabelClass = test?.hasAmount
    ? 'hidden @[400px]:@max-[459px]:inline @[680px]:inline'
    : 'hidden @[400px]:@max-[459px]:inline @[560px]:inline'

  const moreTestLabel = test
    ? test.waiting > 0
      ? `More test options (${test.waiting} in queue)`
      : 'More test options'
    : ''

  return (
    <div data-testid="preview-bar" className="@container border-t border-line pt-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 @[460px]:flex-nowrap @[460px]:justify-between @[460px]:gap-x-1.5 @[560px]:gap-x-2">
        <div className="flex w-full min-w-0 items-center justify-between gap-2 @[460px]:w-auto @[460px]:flex-1 @[460px]:gap-1.5 @[560px]:gap-2">
          <div className="relative flex shrink-0 items-center">
            <span id={`${id}-l`} className="sr-only">
              Backdrop
            </span>
            <div
              role="group"
              aria-labelledby={`${id}-l`}
              className="flex items-center gap-1.5 @[460px]:gap-1 @[560px]:gap-2"
            >
              <button
                type="button"
                aria-label="Backdrop Mixed arena"
                title="Mixed arena"
                aria-pressed={mixedSelected}
                onClick={() => onScene('mixed')}
                style={BACKDROP_SWATCH_STYLE.mixed}
                className={swatchClass(mixedSelected)}
              />
              {QUICK_DOTS.map((d) => (
                <button
                  key={d.hex}
                  type="button"
                  aria-label={`Backdrop ${d.name}`}
                  title={d.label}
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
                ref={moreBtn}
                type="button"
                aria-label="More backdrops"
                title="More backdrops"
                aria-expanded={moreOpen}
                aria-controls={moreOpen ? `${id}-more` : undefined}
                onClick={() => setMoreOpen((v) => !v)}
                onKeyDown={(e) => {
                  if (!moreOpen && e.key === 'ArrowDown') {
                    e.preventDefault()
                    setMoreOpen(true)
                    requestAnimationFrame(() =>
                      moreMenu.current?.querySelector<HTMLButtonElement>('button')?.focus(),
                    )
                  }
                }}
                style={{
                  background:
                    'conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #00c7ff, #5856d6, #ff2d92, #ff3b30)',
                }}
                className={swatchClass(moreSelected, false)}
              />
            </div>
            <PopoverSurface
              open={moreOpen}
              onClose={(reason) => {
                setMoreOpen(false)
                if (reason === 'escape' || reason === 'tab') {
                  moreBtn.current?.focus({ preventScroll: true })
                }
              }}
              anchorRef={moreBtn}
              surfaceRef={moreMenu}
              placement="top"
              align="start"
              gap={8}
              edgePadding={8}
              closeOnTab
              id={`${id}-more`}
              role="group"
              aria-label="More backdrops"
              onKeyDown={(e) => {
                if (e.target instanceof HTMLInputElement) return
                cycleButtons(moreMenu.current, e)
              }}
              className="z-[70] flex w-72 flex-col gap-3 rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
            >
              <div className="grid grid-cols-2 gap-1.5">
                {SCENE_OPTIONS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={resolvedScene === s.id}
                    onClick={() => onScene(s.id)}
                    className={cx(
                      'fc-press flex h-9 items-center gap-2 rounded-control border px-2 text-left text-[13px] font-semibold leading-tight whitespace-nowrap focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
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
              <div className="flex items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Flat colour presets"
                  className="flex items-center gap-2"
                >
                  {BACKDROP_DOTS.map((d) => (
                    <button
                      key={d.hex}
                      type="button"
                      aria-label={`Backdrop ${d.name}`}
                      title={d.label}
                      aria-pressed={dot === d.hex}
                      onClick={() => {
                        onColour(d.hex)
                        onScene('colour')
                      }}
                      style={{ backgroundColor: d.hex }}
                      className={cx(
                        'fc-press size-6 shrink-0 rounded-full border border-line-strong',
                        dot === d.hex
                          ? 'outline outline-2 outline-offset-2 outline-accent-text focus-visible:outline-2 focus-visible:outline-offset-[4px] focus-visible:outline-accent-text focus-visible:shadow-[0_0_0_1.5px_var(--fc-surface-1),0_0_0_3px_var(--fc-text)]'
                          : 'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                      )}
                    />
                  ))}
                </div>
                <BackdropColour
                  value={colour}
                  onChange={(hex) => {
                    onColour(hex)
                    onScene('colour')
                  }}
                />
              </div>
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
                      'fc-press h-9 flex-1 rounded-control border px-1 text-[13px] font-semibold leading-tight focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                      framing === v
                        ? 'fc-picked border-transparent'
                        : 'border-line text-text-2 hover:border-line-strong',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </PopoverSurface>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 @[460px]:gap-1 @[560px]:mx-auto @[560px]:gap-1.5">
            <IconButton
              size="sm"
              variant="ghost"
              label={sound ? 'Mute preview' : 'Play preview sound'}
              aria-pressed={sound}
              onClick={onSound}
              className="@max-[459px]:size-10"
            >
              {sound ? <SpeakerHigh size={18} /> : <SpeakerSlash size={18} />}
            </IconButton>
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
                  aria-label={label}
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
                    'fc-press inline-flex h-[30px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[14px] font-semibold whitespace-nowrap focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none @max-[459px]:h-[34px] @max-[399px]:px-2 @[460px]:@max-[559px]:px-2',
                    test?.hasAmount && '@[560px]:@max-[679px]:px-2',
                    mode === v
                      ? 'bg-surface-1 text-accent-text shadow-sm'
                      : 'text-text-2 hover:text-text',
                  )}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span className={modeLabelClass}>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {test && (
          <div className="flex w-full items-center justify-end gap-1.5 @[460px]:w-auto @[460px]:shrink-0 @[460px]:gap-1 @[560px]:gap-2">
            {test.hasAmount && (
              <label className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium text-text-3 @max-[459px]:mr-auto">
                <span className="sr-only @[560px]:not-sr-only">Amount</span>
                <div className="w-20 @[460px]:@max-[559px]:w-16">
                  <Input
                    type="number"
                    min={0}
                    step={50}
                    inputMode="decimal"
                    data-keep-placeholder
                    value={test.amount ?? ''}
                    placeholder="750"
                    onChange={(e) =>
                      test.onAmount(e.target.value ? Math.max(0, Number(e.target.value)) : null)
                    }
                    className="h-10! px-2.5 text-[14.5px] tabular-nums placeholder:opacity-100 [appearance:textfield] @[460px]:h-8! @[460px]:@max-[559px]:px-2 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    aria-label="Test amount"
                    aria-invalid={test.amountError ? true : undefined}
                    aria-describedby={test.amountError ? 'test-amount-error' : undefined}
                  />
                </div>
              </label>
            )}
            <button
              ref={testMoreBtn}
              type="button"
              aria-label={moreTestLabel}
              title={moreTestLabel}
              aria-haspopup="menu"
              aria-expanded={testOpen}
              aria-controls={testOpen ? `${id}-test-menu` : undefined}
              onClick={() => setTestOpen((v) => !v)}
              onKeyDown={(e) => {
                if (!testOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                  e.preventDefault()
                  setTestOpen(true)
                }
              }}
              data-testid="more-test-options"
              className={cx(
                'fc-press inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-control text-icon transition-[background-color,color,transform] duration-150 ease-out hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none @max-[459px]:h-10',
                test.waiting > 0 ? 'min-w-8 px-2 @max-[459px]:min-w-10' : 'w-8 @max-[459px]:w-10',
              )}
            >
              <DotsThree size={18} weight="bold" aria-hidden="true" />
              {test.waiting > 0 && (
                <span
                  aria-hidden="true"
                  className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-soft px-1.5 font-mono text-[12px] font-bold text-accent-text tabular-nums"
                >
                  {test.waiting}
                </span>
              )}
            </button>
            <PopoverSurface
              open={testOpen}
              onClose={(reason) => {
                setTestOpen(false)
                if (reason === 'escape' || reason === 'tab') {
                  testMoreBtn.current?.focus({ preventScroll: true })
                }
              }}
              anchorRef={testMoreBtn}
              surfaceRef={testMenu}
              placement="top"
              align="end"
              gap={8}
              edgePadding={8}
              closeOnTab
              focusOnOpen="first"
              id={`${id}-test-menu`}
              className="z-[70] min-w-56 max-w-[calc(100vw-16px)] rounded-[12px] border border-line-strong bg-surface-1 p-1 shadow-pop"
            >
              <ul
                role="menu"
                aria-label="More test options"
                onKeyDown={(e) => {
                  if (
                    e.key === 'ArrowDown' ||
                    e.key === 'ArrowUp' ||
                    e.key === 'Home' ||
                    e.key === 'End'
                  ) {
                    cycleButtons(testMenu.current, e)
                  }
                }}
                className="m-0 flex list-none flex-col p-0"
              >
                <li role="none">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={test.longName}
                    onClick={() => {
                      test.onLongName()
                      setTestOpen(false)
                      testMoreBtn.current?.focus({ preventScroll: true })
                    }}
                    className="group flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[14.5px] font-semibold text-text hover:bg-pick hover:text-on-pick focus-visible:bg-pick focus-visible:text-on-pick focus-visible:outline-none"
                  >
                    <span className="inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-line-strong group-hover:border-current group-focus-visible:border-current">
                      {test.longName && <Check size={12} weight="bold" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">Long name</span>
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={test.clearingQueue}
                    onClick={() => {
                      setTestOpen(false)
                      testMoreBtn.current?.focus({ preventScroll: true })
                      test.onClearQueue()
                    }}
                    className="group flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[14.5px] font-semibold text-text hover:bg-pick hover:text-on-pick focus-visible:bg-pick focus-visible:text-on-pick focus-visible:outline-none disabled:opacity-40"
                  >
                    <Trash
                      size={15}
                      aria-hidden="true"
                      className="shrink-0 text-icon group-hover:text-inherit group-focus-visible:text-inherit"
                    />
                    <span className="min-w-0 flex-1">
                      {test.waiting > 0 ? `Clear queue (${test.waiting})` : 'Clear queue'}
                    </span>
                  </button>
                </li>
              </ul>
              {test.sampleCaption && (
                <div
                  data-testid="sample-caption"
                  className="mt-1 border-t border-line px-2.5 py-1.5 text-[13px] font-medium text-text-3"
                >
                  {test.sampleCaption}
                </div>
              )}
            </PopoverSurface>
            {test.canSend ? (
              <Button
                size="sm"
                variant="primary"
                icon={<PaperPlaneTilt size={15} />}
                busy={test.sending}
                disabled={test.sendDisabled}
                aria-label="Send to stream"
                onClick={test.onSend}
                className="min-h-8 @max-[459px]:min-h-10 @max-[459px]:px-2.5 @[460px]:@max-[559px]:px-2.5"
              >
                <span>
                  Send<span className="sr-only @[560px]:not-sr-only"> to stream</span>
                </span>
              </Button>
            ) : (
              <>
                <a
                  href={test.connectHref}
                  title={test.notConnectedReason}
                  aria-describedby="alerts-not-connected"
                  className={buttonStyle({
                    variant: 'secondary',
                    size: 'sm',
                    className:
                      'min-h-8 @max-[459px]:min-h-10 @max-[459px]:px-2.5 @[460px]:@max-[559px]:px-2 @[460px]:@max-[559px]:text-[13.5px]',
                  })}
                >
                  {test.connectLabel}
                </a>
                <span
                  id="alerts-not-connected"
                  data-testid="alerts-not-connected"
                  className="sr-only"
                >
                  {test.notConnectedReason}
                </span>
              </>
            )}
          </div>
        )}
      </div>
      {test?.warnings}
    </div>
  )
}
