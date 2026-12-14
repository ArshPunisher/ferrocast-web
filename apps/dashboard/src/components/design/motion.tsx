// The alert designer's Motion tab: grouped Look-style cards with shared MotionPicker dropdowns
// (trigger + grouped popover listbox with hover/focus swatches), feel, impacts, placement,
// screenshot preview backdrop, sound beat sync, and duration. Every swatch runs the overlay's
// own engine, so what plays here is what plays in OBS.

import { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle,
  Shuffle,
  UploadSimple,
  WarningCircle,
  Waveform,
} from '@phosphor-icons/react'
import {
  COLORS_LABEL,
  EVENT_LABEL,
  FEELS,
  IDLES_PICK,
  IDLE_INFO,
  IN_INFO,
  MAX_DURATION_MS,
  MOTION_IN_PICK,
  MOTION_OUT,
  MOTION_TEXT_PICK,
  OUT_INFO,
  PALETTES,
  PARTICLES,
  PARTICLE_COLORS,
  PARTICLE_INFO,
  RECIPES,
  RECIPE_IDS,
  SIMPLE_IN,
  SIMPLE_OUT,
  SIMPLE_TEXT,
  SPOTS,
  SPOT_LABEL,
  TEXT_INFO,
  TEXT_LOOPS,
  TEXT_LOOP_INFO,
  applyRecipe,
  copyMotion,
  feelOf,
  isMotionIn,
  isMotionOut,
  motionOf,
  motionPlan,
  surpriseMotion,
  withAnimChange,
  withMotionTiming,
  type AlertIn,
  type AlertLook,
  type AlertOut,
  type EventKey,
  type Motion,
  type MotionDirection,
  type MotionIdle,
  type MotionParticles,
  type MotionRecipe,
  type ParticleColors,
  type TextAnim,
  type TextLoop,
} from '@ferrocast/api'
import { Button, InfoTip, Segmented, Select, Switch, cx, toast } from '@ferrocast/ui'
import { Range, type SectionProps } from './inspector'
import type { Scene, StageTick } from './DesignStage'
import { BackdropColour } from './BackdropColour'
import { MotionPicker } from './MotionPicker'
import { tempoOf } from '../../lib/tempo'
import { normalizePreviewScene } from '../../lib/preview-prefs'

/** What the Motion area needs from the designer around it (the stage and the test bar). */
export interface MotionStage {
  scene: Scene
  onScene: (s: Scene) => void
  /** How the preview is framed (Zoomed / Fit / Real size). */
  framing?: 'zoom' | 'fit' | 'scene' | undefined
  /** The flat colour behind the alert on the Colour backdrop. */
  colour: string
  onColour: (hex: string) => void
  /** A screenshot to preview over (an object URL), or null for the built-in backdrops. */
  onShot: (url: string | null) => void
  /** File name of the active preview screenshot, lifted across tab switches. */
  shotName?: string | null | undefined
  onShotName?: ((name: string | null) => void) | undefined
  /** Other events in this design with their own look (Copy motion from…). */
  others: { key: EventKey; look: AlertLook }[]
  tick: StageTick | null
  /** Turns the look's own sound into a URL (Find the tempo). */
  soundUrl: (id: string) => string | null
}

/** Appends `current` to `primary` only when it does not already appear in `primary` or `secondary`. */
function withExtra<T extends string>(
  primary: readonly T[],
  secondary: readonly T[],
  current: T,
): readonly T[] {
  return primary.includes(current) || secondary.includes(current) ? primary : [...primary, current]
}

const CUSTOM_RECIPE = '__custom__' as const
const MAX_SHOT = 10 * 1024 * 1024

function hasDraggedFiles(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false
  if (dt.files && dt.files.length > 0) return true
  return Array.from(dt.types ?? []).includes('Files')
}

const DIR_ICON: Record<Exclude<MotionDirection, 'auto'>, typeof ArrowDown> = {
  top: ArrowDown,
  left: ArrowRight,
  right: ArrowLeft,
  bottom: ArrowUp,
}

const DIR_LABEL: Record<MotionDirection, string> = {
  auto: 'Auto',
  top: 'Top',
  left: 'Left',
  right: 'Right',
  bottom: 'Bottom',
}

const swatchOf = (c: ParticleColors, look: AlertLook, m: Motion): string => {
  if (c === 'rainbow')
    return 'conic-gradient(#ff4d6d,#ffa424,#ffe14d,#3dd193,#33d4ff,#9a8cff,#ff4d6d)'
  if (c === 'custom') return m.custom_color
  if (c === 'brand')
    return `linear-gradient(135deg, ${look.colors.accent}, ${look.colors.highlight})`
  const p = PALETTES[c]
  return `linear-gradient(135deg, ${p[0]}, ${p[1]})`
}

export function MotionSection({
  look,
  set,
  stage,
  timing = false,
}: SectionProps & {
  stage?: MotionStage
  /** Show the length sliders (when the page has no timeline). */
  timing?: boolean
}) {
  const animTitleId = useId()
  const feelTitleId = useId()
  const impactsTitleId = useId()
  const placementTitleId = useId()
  const previewTitleId = useId()
  const previewOverId = useId()
  const soundTitleId = useId()
  const timingTitleId = useId()
  const staysTitleId = useId()

  const shotInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const shotLoadIdRef = useRef(0)

  const m = motionOf(look)
  // The tempo finder answers later: it patches the look as it is then, not as it was.
  const latest = useRef(look)
  latest.current = look
  const alive = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
      shotLoadIdRef.current += 1
    },
    [],
  )
  const [shotDrag, setShotDrag] = useState(false)
  const [localShotName, setLocalShotName] = useState<string | null>(null)
  const appliedShotName = stage?.onShotName ? (stage.shotName ?? null) : localShotName
  const setAppliedShotName = (name: string | null) => {
    if (stage?.onShotName) stage.onShotName(name)
    else setLocalShotName(name)
  }
  const [shotError, setShotError] = useState<string | null>(null)
  const [tempo, setTempo] = useState<{ busy: boolean; error: string | null }>({
    busy: false,
    error: null,
  })

  const apply = (next: AlertLook, merge = false) =>
    set(
      { anim: next.anim, motion: next.motion as Motion, duration_ms: next.duration_ms },
      { merge },
    )
  /** Changes motion settings; the ones a recipe sets make the motion "Custom". */
  const setM = (patch: Partial<Motion>, opts: { merge?: boolean; keepRecipe?: boolean } = {}) =>
    apply(
      withMotionTiming({
        ...look,
        motion: { ...m, ...patch, recipe: opts.keepRecipe ? m.recipe : null },
      }),
      opts.merge,
    )
  const setAnim = (patch: Partial<AlertLook['anim']>) => {
    const anim = { ...look.anim, ...patch }
    // Moving from a 1.0 entrance to one of these: the words come in with the hit.
    if (patch.in && isMotionIn(patch.in) && !isMotionIn(look.anim.in)) anim.text_delay_ms = 0
    apply(withAnimChange(look, { ...look, anim, motion: { ...m, recipe: null } }))
  }

  /** The letters' loop: "Still" removes the field, so a plain design stays a plain design. */
  const setLoop = (v: TextLoop) => {
    const anim = { ...look.anim }
    if (v === 'none') delete anim.text_loop
    else anim.text_loop = v
    apply(withAnimChange(look, { ...look, anim, motion: { ...m, recipe: null } }))
  }

  const plan = motionPlan(look)
  const feel = feelOf(m)

  // The beat lamp follows the playhead.
  const beatOn =
    !!stage?.tick &&
    stage.tick.phase !== 'idle' &&
    plan.beat !== null &&
    stage.tick.t % plan.beat < 110

  const pickShot = (f: File | undefined) => {
    if (!f) return
    const loadId = ++shotLoadIdRef.current
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) {
      setShotError(`“${f.name}” isn’t a supported image. Use a PNG, JPG, WebP or GIF screenshot.`)
      return
    }
    if (f.size > MAX_SHOT) {
      setShotError(
        `That screenshot is ${(f.size / 1048576).toFixed(1)} MB. Use one under 10 MB (a PNG or JPG export of your scene).`,
      )
      return
    }
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => {
      if (!alive.current || shotLoadIdRef.current !== loadId) {
        URL.revokeObjectURL(url)
        return
      }
      stage?.onShot(url)
      setAppliedShotName(f.name)
      setShotError(null)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      if (!alive.current || shotLoadIdRef.current !== loadId) return
      setShotError(
        `“${f.name}” couldn’t be opened. It may be damaged; try exporting the screenshot again.`,
      )
    }
    img.src = url
  }

  const findTempo = async () => {
    const ref = look.sound.ref
    const url = ref ? stage?.soundUrl(ref) : null
    if (!url) return
    setTempo({ busy: true, error: null })
    try {
      const bpm = await tempoOf(url)
      if (!alive.current) return
      const now = latest.current
      apply(withMotionTiming({ ...now, motion: { ...motionOf(now), bpm, beat: true } }))
      setTempo({ busy: false, error: null })
      toast({ tone: 'ok', message: `Your sound runs at about ${bpm} BPM.` })
    } catch (e) {
      if (!alive.current) return
      setTempo({ busy: false, error: e instanceof Error ? e.message : String(e) })
    }
  }

  const loopValue: TextLoop = look.anim.text_loop ?? 'none'

  return (
    <div className="fc-look-cards">
      {stage && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<Shuffle size={15} />}
            onClick={() => apply(surpriseMotion(look))}
          >
            Surprise me
          </Button>
          <div className="min-w-[11rem] flex-1">
            <Select
              aria-label="Copy motion from another alert"
              value=""
              disabled={!stage.others.length}
              className="h-9"
              onChange={(e) => {
                const o = stage.others.find((x) => x.key === e.target.value)
                if (!o) return
                apply(copyMotion(o.look, look))
                toast({
                  tone: 'ok',
                  message: `Copied the motion from your ${EVENT_LABEL[o.key].toLowerCase()} alert.`,
                })
              }}
            >
              <option value="">
                {stage.others.length ? 'Copy motion from…' : 'No other alert to copy from'}
              </option>
              {stage.others.map((o) => (
                <option key={o.key} value={o.key}>
                  {EVENT_LABEL[o.key]} alert
                </option>
              ))}
            </Select>
          </div>
        </div>
      )}

      <section aria-labelledby={animTitleId} className="fc-look-card">
        <h3 id={animTitleId} className="fc-look-card-title">
          Animation
        </h3>
        <MotionPicker<MotionRecipe | typeof CUSTOM_RECIPE>
          testId="motion-recipe"
          label="Recipes"
          value={m.recipe ?? CUSTOM_RECIPE}
          groups={[{ options: RECIPE_IDS }]}
          info={{
            ...RECIPES,
            [CUSTOM_RECIPE]: { name: 'Custom', desc: 'Your own mix below' },
          }}
          kind="recipe"
          triggerSwatch={m.recipe ? undefined : { kind: 'in', id: look.anim.in }}
          look={look}
          onChange={(id) => {
            if (id !== CUSTOM_RECIPE) apply(applyRecipe(look, id))
          }}
        />
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <MotionPicker<AlertIn>
            testId="motion-in"
            label="Entrance"
            value={look.anim.in}
            groups={[
              { label: 'Motion', options: withExtra(MOTION_IN_PICK, SIMPLE_IN, look.anim.in) },
              { label: 'Simple', options: SIMPLE_IN },
            ]}
            info={IN_INFO}
            kind="in"
            look={look}
            onChange={(v) => setAnim({ in: v })}
          />
          <MotionPicker<TextAnim>
            testId="motion-text"
            label="Text"
            value={look.anim.text}
            groups={[
              {
                label: 'Motion',
                options: withExtra(MOTION_TEXT_PICK, SIMPLE_TEXT, look.anim.text),
              },
              { label: 'Simple', options: SIMPLE_TEXT },
            ]}
            info={TEXT_INFO}
            kind="text"
            look={look}
            onChange={(v) => setAnim({ text: v })}
          />
          <MotionPicker<TextLoop>
            testId="motion-loop"
            label="Letters while showing"
            value={loopValue}
            groups={[{ options: withExtra(TEXT_LOOPS, [], loopValue) }]}
            info={TEXT_LOOP_INFO}
            kind="loop"
            look={look}
            onChange={(v) => setLoop(v)}
          />
          <MotionPicker<AlertOut>
            testId="motion-out"
            label="Exit"
            value={look.anim.out}
            groups={[
              { label: 'Motion', options: withExtra(MOTION_OUT, SIMPLE_OUT, look.anim.out) },
              { label: 'Simple', options: SIMPLE_OUT },
            ]}
            info={OUT_INFO}
            kind="out"
            look={look}
            onChange={(v) => setAnim({ out: v })}
          />
        </div>
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <MotionPicker<MotionIdle>
            testId="motion-idle"
            label="While on screen"
            value={m.idle}
            groups={[{ options: withExtra(IDLES_PICK, [], m.idle) }]}
            info={IDLE_INFO}
            kind="idle"
            look={look}
            onChange={(v) => setM({ idle: v })}
          />
          <MotionPicker<MotionParticles>
            testId="motion-parts"
            label="Particles"
            value={m.particles}
            groups={[{ options: withExtra(PARTICLES, [], m.particles) }]}
            info={PARTICLE_INFO}
            kind="parts"
            look={look}
            onChange={(v) => setM({ particles: v })}
          />
          <div
            role="group"
            aria-label="Particle colour"
            className="flex flex-wrap items-center gap-2 pt-0.5"
          >
            <span className="mr-1 text-[13.5px] font-medium text-text-2">Particle colour</span>
            {PARTICLE_COLORS.filter((c) => c !== 'custom').map((c) => (
              <button
                key={c}
                type="button"
                aria-label={COLORS_LABEL[c]}
                title={COLORS_LABEL[c]}
                aria-pressed={m.colors === c}
                onClick={() => setM({ colors: c })}
                className={cx(
                  'fc-press size-[30px] rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-text',
                  m.colors === c &&
                    'shadow-[0_0_0_2px_var(--fc-surface-2),0_0_0_4px_var(--fc-arc)]',
                )}
                style={{ background: swatchOf(c, look, m) }}
              />
            ))}
            <label
              title={COLORS_LABEL.custom}
              className={cx(
                'relative size-[30px] cursor-pointer rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] has-[:focus-visible]:shadow-[var(--fc-focus)]',
                m.colors === 'custom' &&
                  'shadow-[0_0_0_2px_var(--fc-surface-2),0_0_0_4px_var(--fc-arc)]',
              )}
              style={{ background: m.custom_color }}
            >
              <input
                type="color"
                aria-label={
                  m.colors === 'custom'
                    ? 'Your own particle colour (in use)'
                    : 'Pick your own particle colour'
                }
                value={/^#[0-9a-f]{6}$/i.test(m.custom_color) ? m.custom_color : '#ff5aa5'}
                onChange={(e) =>
                  setM({ colors: 'custom', custom_color: e.target.value }, { merge: true })
                }
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          </div>
        </div>
      </section>

      <section aria-labelledby={feelTitleId} className="fc-look-card">
        <h3 id={feelTitleId} className="fc-look-card-title">
          Feel
        </h3>
        <Segmented
          label="Feel preset"
          size="sm"
          even
          value={feel ?? ''}
          options={(['calm', 'lively', 'punchy'] as const).map((f) => ({
            value: f,
            label: f[0]?.toUpperCase() + f.slice(1),
          }))}
          onChange={(f) => setM({ ...FEELS[f as keyof typeof FEELS] }, { keepRecipe: true })}
        />
        <Range
          label="Bounce"
          value={m.bounce}
          min={0}
          max={100}
          format={(v) => (v < 20 ? 'Firm' : v < 55 ? 'Some' : v < 80 ? 'Lots' : 'Wild')}
          onChange={(v, merge) => setM({ bounce: v }, { merge, keepRecipe: true })}
        />
        <Range
          label="Speed"
          value={m.speed}
          min={60}
          max={160}
          step={5}
          format={(v) => `${(v / 100).toFixed(2).replace(/\.?0+$/, '')}×`}
          onChange={(v, merge) => setM({ speed: v }, { merge, keepRecipe: true })}
        />
        <Range
          label="Letters arrive"
          value={m.stagger}
          min={0}
          max={90}
          step={2}
          format={(v) => (v === 0 ? 'All together' : `${v} ms apart`)}
          onChange={(v, merge) => setM({ stagger: v }, { merge, keepRecipe: true })}
        />
      </section>

      <section aria-labelledby={impactsTitleId} className="fc-look-card">
        <div className="flex items-center gap-1">
          <h3 id={impactsTitleId} className="fc-look-card-title">
            Impacts
          </h3>
          <InfoTip label="About impacts">
            Impacts come with the Motion entrances and exits above; the Simple ones have none.
          </InfoTip>
        </div>
        <div className="flex flex-col gap-3">
          <Switch
            checked={m.shake}
            onChange={(shake) => setM({ shake })}
            label="Screen shake"
            description="Rattles the scene on landing"
          />
          <Switch
            checked={m.flash}
            onChange={(flash) => setM({ flash })}
            label="Flash"
            description="A bright frame on the hit"
          />
          <Switch
            checked={m.zoom_punch}
            onChange={(zoom_punch) => setM({ zoom_punch })}
            label="Zoom punch"
            description="The whole scene bumps forward"
          />
          <Switch
            checked={m.by_amount}
            onChange={(by_amount) => setM({ by_amount }, { keepRecipe: true })}
            label="Bigger tips hit harder"
            description="More shake, particles and volume as the amount grows"
          />
        </div>
      </section>

      <section aria-labelledby={placementTitleId} className="fc-look-card">
        <h3 id={placementTitleId} className="fc-look-card-title">
          Placement
        </h3>
        <div className="flex flex-col gap-3">
          <div role="group" aria-label="Where it sits" className="flex flex-col gap-1.5">
            <span className="text-[14px] font-medium text-text-2" aria-hidden="true">
              Where it sits
            </span>
            <div className="grid w-max grid-cols-3 gap-1.5 rounded-[12px] border border-line bg-inset p-1.5">
              {SPOTS.map((s) => {
                const active = m.position === s
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={SPOT_LABEL[s]}
                    title={SPOT_LABEL[s]}
                    aria-pressed={active}
                    onClick={() => setM({ position: s }, { keepRecipe: true })}
                    className={cx(
                      'fc-press flex h-8 w-11 items-center justify-center rounded-[7px] border transition-[background-color,border-color,box-shadow] duration-150 focus-visible:relative focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none max-[479px]:h-10 max-[479px]:w-12 motion-reduce:transition-none',
                      active
                        ? 'fc-picked border-transparent shadow-[var(--fc-shadow-1)]'
                        : 'border-line-strong/80 bg-surface-1 text-text-3/60 hover:border-text-3 hover:bg-surface-2 hover:text-text-2',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cx(
                        'block rounded-full bg-current',
                        active ? 'h-1.5 w-4' : 'size-1.5',
                      )}
                    />
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-line pt-3">
            <div className="flex items-center gap-1">
              <span className="text-[14px] font-medium text-text-2">Comes in from</span>
              <InfoTip label="About Comes in from">
                Used by Elastic drop, Dash in, Flip and shine, Slide and blur.
              </InfoTip>
            </div>
            <Segmented<MotionDirection>
              label="Comes in from"
              size="sm"
              even
              value={m.direction}
              options={(['auto', 'top', 'left', 'right', 'bottom'] as const).map((d) => {
                const I = d === 'auto' ? null : DIR_ICON[d]
                return {
                  value: d,
                  title: DIR_LABEL[d],
                  label: I ? (
                    <>
                      <I
                        size={15}
                        weight="bold"
                        aria-hidden="true"
                        className="pointer-events-none"
                      />
                      <span className="sr-only">{DIR_LABEL[d]}</span>
                    </>
                  ) : (
                    DIR_LABEL[d]
                  ),
                }
              })}
              onChange={(d) => setM({ direction: d }, { keepRecipe: true })}
            />
          </div>

          {stage?.framing === 'zoom' && (
            <p className="m-0 text-[13px] leading-snug text-text-3">
              Zoomed preview centres it. Open the rainbow Backdrop dot for Real size (as on stream).
            </p>
          )}
        </div>
      </section>

      {stage && (
        <section aria-labelledby={previewTitleId} className="fc-look-card">
          <h3 id={previewTitleId} className="fc-look-card-title">
            Preview
          </h3>
          <div role="group" aria-labelledby={previewOverId} className="flex flex-col gap-1.5">
            <div className="flex min-h-6 items-center gap-1">
              <span id={previewOverId} className="text-[14.5px] font-medium text-text-2">
                Preview over
              </span>
              <InfoTip label="About preview screenshot">
                Only for this preview; the screenshot never leaves this computer.
              </InfoTip>
            </div>
            <div
              data-shot-upload=""
              data-dragover={shotDrag ? 'true' : undefined}
              onDragEnter={(e) => {
                if (!hasDraggedFiles(e.dataTransfer)) return
                e.preventDefault()
                dragDepthRef.current += 1
                setShotDrag(true)
              }}
              onDragOver={(e) => {
                if (!hasDraggedFiles(e.dataTransfer)) return
                e.preventDefault()
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
                setShotDrag(true)
              }}
              onDragLeave={() => {
                if (dragDepthRef.current > 0) dragDepthRef.current -= 1
                if (dragDepthRef.current === 0) setShotDrag(false)
              }}
              onDrop={(e) => {
                if (!hasDraggedFiles(e.dataTransfer)) return
                e.preventDefault()
                dragDepthRef.current = 0
                setShotDrag(false)
                pickShot(e.dataTransfer.files?.[0])
              }}
              className={cx('fc-drop-box', shotDrag && 'is-dragover')}
            >
              <div className="fc-upload-row flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Preview backdrop"
                  value={normalizePreviewScene(stage.scene)}
                  onChange={(e) => {
                    shotLoadIdRef.current += 1
                    setAppliedShotName(null)
                    setShotError(null)
                    stage.onShot(null)
                    stage.onScene(e.target.value as Scene)
                  }}
                  className="min-w-[120px] flex-1"
                >
                  <option value="bright">Bright snow</option>
                  <option value="mixed">Mixed arena</option>
                  <option value="dark">Dark night</option>
                  <option value="checker">Checker</option>
                  <option value="colour">Colour</option>
                </Select>
                <input
                  ref={shotInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    pickShot(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  icon={<UploadSimple size={15} />}
                  onClick={() => shotInputRef.current?.click()}
                  className="h-10 shrink-0 px-3"
                >
                  Your screenshot
                </Button>
              </div>
              {stage.scene === 'colour' && (
                <BackdropColour value={stage.colour} onChange={stage.onColour} className="mt-2" />
              )}
              <p className="fc-spec-note m-0 mt-1.5 text-[13px] leading-[1.45] text-text-3">
                {shotDrag
                  ? 'Drop screenshot to preview over.'
                  : 'Drop a screenshot or upload (PNG, JPG, WebP or GIF up to 10 MB).'}
              </p>
              {appliedShotName !== null && (
                <div
                  role="status"
                  className="fc-upload-feedback is-done mt-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-text">
                    <CheckCircle
                      size={16}
                      weight="fill"
                      className="shrink-0 text-ok"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 truncate">{appliedShotName}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      shotLoadIdRef.current += 1
                      stage.onShot(null)
                      setAppliedShotName(null)
                      setShotError(null)
                    }}
                    className="fc-press shrink-0 rounded-[6px] px-2 py-1 text-[13px] font-semibold text-text-2 hover:bg-surface-3 hover:text-text max-[479px]:min-h-10"
                  >
                    Clear
                  </button>
                </div>
              )}
              {shotError !== null && (
                <div
                  role="alert"
                  className="fc-upload-feedback is-error mt-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="flex min-w-0 items-start gap-1.5 text-[13px] leading-snug font-medium text-danger">
                    <WarningCircle
                      size={16}
                      weight="fill"
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">{shotError}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => shotInputRef.current?.click()}
                    className="fc-press shrink-0 rounded-[6px] border border-line-strong bg-surface-1 px-2.5 py-1 text-[13px] font-semibold text-text hover:bg-surface-2 max-[479px]:min-h-10"
                  >
                    Pick another
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <section aria-labelledby={soundTitleId} className="fc-look-card">
        <h3 id={soundTitleId} className="fc-look-card-title">
          Sound
        </h3>
        <div className="flex flex-col gap-3">
          <Switch
            checked={m.impact_sounds}
            onChange={(impact_sounds) => setM({ impact_sounds }, { keepRecipe: true })}
            label="Impact sounds"
            description="Simple hits on each landing, at this alert’s volume. They play with the alert’s own sound, never instead of it."
          />
          <Switch
            checked={m.beat}
            onChange={(beat) => setM({ beat }, { keepRecipe: true })}
            label="Land on the beat"
            description="Waits so the hit falls on a beat of your alert sound. Works with the entrances above, not the simple ones."
          />
        </div>
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <Range
                label="Music tempo"
                tip={
                  <InfoTip label="About music tempo">
                    Set this to your alert sound’s tempo. With your own sound picked, Ferrocast can
                    find it for you.
                  </InfoTip>
                }
                value={m.bpm}
                min={70}
                max={170}
                format={(v) => `${v} BPM`}
                onChange={(v, merge) => setM({ bpm: v }, { merge, keepRecipe: true })}
              />
            </div>
            <span
              aria-hidden="true"
              className={cx(
                'mt-5 size-3 shrink-0 rounded-full',
                beatOn ? 'bg-accent' : 'bg-line-strong',
              )}
            />
          </div>
          {look.sound.ref && stage && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={<Waveform size={15} />}
                busy={tempo.busy}
                onClick={() => void findTempo()}
              >
                Find your sound’s tempo
              </Button>
            </div>
          )}
          {tempo.error && (
            <p role="alert" className="m-0 text-[14px] text-danger">
              {tempo.error}
            </p>
          )}
        </div>
      </section>

      {timing && (
        <section aria-labelledby={timingTitleId} className="fc-look-card">
          <div className="flex items-center gap-1">
            <h3 id={timingTitleId} className="fc-look-card-title">
              Timing
            </h3>
            <InfoTip label="About timing">
              The motion designer’s entrances and exits take their length from Feel.
            </InfoTip>
          </div>
          {!isMotionIn(look.anim.in) && (
            <Range
              label="Entrance length"
              value={look.anim.in_ms}
              min={150}
              max={1500}
              step={50}
              unit="ms"
              onChange={(v, merge) => set({ anim: { ...look.anim, in_ms: v } }, { merge })}
            />
          )}
          {!isMotionOut(look.anim.out) && (
            <Range
              label="Exit length"
              value={look.anim.out_ms}
              min={150}
              max={1500}
              step={50}
              unit="ms"
              onChange={(v, merge) => set({ anim: { ...look.anim, out_ms: v } }, { merge })}
            />
          )}
          <Range
            label="Text delay"
            value={look.anim.text_delay_ms}
            min={0}
            max={3000}
            step={100}
            format={(v) => `${(v / 1000).toFixed(1)} s`}
            onChange={(v, merge) => set({ anim: { ...look.anim, text_delay_ms: v } }, { merge })}
          />
          <Range
            label="Alert length"
            value={look.duration_ms}
            min={2000}
            max={MAX_DURATION_MS}
            step={500}
            format={(v) => `${(v / 1000).toFixed(1)} s`}
            onChange={(v, merge) =>
              set(
                { duration_ms: Math.max(v, look.anim.in_ms + look.anim.out_ms + 1000) },
                { merge },
              )
            }
          />
        </section>
      )}

      <section aria-labelledby={staysTitleId} className="fc-look-card">
        <h3 id={staysTitleId} className="fc-look-card-title">
          How long it stays
        </h3>
        <Segmented
          label="How long it stays"
          size="sm"
          even
          value={look.duration_ms <= 4500 ? '4' : look.duration_ms <= 7500 ? '6' : '9'}
          options={[
            { value: '4', label: 'Short' },
            { value: '6', label: 'Normal' },
            { value: '9', label: 'Long' },
          ]}
          onChange={(v) =>
            set({
              duration_ms: Math.max(Number(v) * 1000, look.anim.in_ms + look.anim.out_ms + 1000),
            })
          }
        />
      </section>
    </div>
  )
}
