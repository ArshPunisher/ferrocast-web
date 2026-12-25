// Theme bundles in the gallery: the featured carousel, theme cards, and the sheet that shows
// everything a theme brings (its five scenes and its alert) before you use it.

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CaretLeft,
  CaretRight,
  Copy,
  Lightning,
  PaintBrushBroad,
  Play,
  Trash,
  Warning,
} from '@phosphor-icons/react'
import { MOTION_LABEL, SCENE_LABEL, STYLE_LABEL, previewAlert, type Design } from '@ferrocast/api'
import { Badge, Button, Dialog, IconButton, cx } from '@ferrocast/ui'
import { DesignStage } from './DesignStage'
import { BrandChip } from './brand-chip'
import { ScenePreview } from './previews'

type Theme = Extract<Design, { kind: 'theme' }>

/** Scenes in the order a show runs; unknown keys go last. */
const SHOW_ORDER = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending']
const rank = (k: string) => {
  const i = SHOW_ORDER.indexOf(k)
  return i === -1 ? SHOW_ORDER.length : i
}

export const isTheme = (d: Design): d is Theme => d.kind === 'theme'

/** The gallery tab a design lives on: small scenes (a rotator, a countdown) sit with widgets. */
export function galleryTab(d: Design): 'themes' | 'alerts' | 'widgets' {
  if (d.kind === 'scene') return d.content.width < 1280 ? 'widgets' : 'themes'
  return d.kind === 'theme' ? 'themes' : d.kind === 'alert' ? 'alerts' : 'widgets'
}

/** "5 scenes + alerts", the line every theme card and sheet uses. */
export function bundleLine(t: Theme): string {
  const n = t.content.scenes.length
  return `${n} scene${n === 1 ? '' : 's'}${t.content.alert_design ? ' + alerts' : ''}`
}

/** True while at least `ratio` of the element is on screen (previews only play then). */
function useInView<T extends Element>(ratio = 0.6) {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setSeen(!!e && e.intersectionRatio >= ratio), {
      threshold: [0, ratio, 1],
    })
    io.observe(el)
    return () => io.disconnect()
  }, [ratio])
  return [ref, seen] as const
}

function Tags({ design, className }: { design: Design; className?: string }) {
  return (
    <span className={cx('flex flex-wrap items-center gap-1.5', className)}>
      <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[13.5px] font-semibold text-text-2">
        {STYLE_LABEL[design.tags.style]}
      </span>
      <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[13.5px] font-semibold text-text-2">
        {MOTION_LABEL[design.tags.motion]}
      </span>
    </span>
  )
}

/** The big, swipeable row at the top of Themes. Only the card in view plays. */
export function FeaturedThemes({
  themes,
  onOpen,
  onUse,
  paused = false,
}: {
  themes: Theme[]
  onOpen: (t: Theme) => void
  onUse: (t: Theme) => void
  /** Stops the cards playing, e.g. while a dialog covers them. */
  paused?: boolean
}) {
  const track = useRef<HTMLDivElement>(null)
  const scroll = (dir: 1 | -1) => {
    const el = track.current
    if (!el) return
    const card = el.querySelector<HTMLElement>('[data-card]')
    el.scrollBy({ left: dir * ((card?.offsetWidth ?? el.clientWidth) + 14), behavior: 'smooth' })
  }
  if (themes.length === 0) return null
  return (
    <section aria-labelledby="featured-themes" className="mb-8">
      <div className="mb-3 flex items-center gap-2">
        <h2 id="featured-themes" className="font-display text-lg font-extrabold tracking-tight">
          Featured
        </h2>
        <span className="flex-1" />
        <IconButton
          size="sm"
          variant="secondary"
          label="Previous featured theme"
          onClick={() => scroll(-1)}
        >
          <CaretLeft size={15} />
        </IconButton>
        <IconButton
          size="sm"
          variant="secondary"
          label="Next featured theme"
          onClick={() => scroll(1)}
        >
          <CaretRight size={15} />
        </IconButton>
      </div>
      <div
        ref={track}
        className="-mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto scroll-smooth px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0"
      >
        {themes.map((t) => (
          <FeaturedCard
            key={t.id}
            theme={t}
            paused={paused}
            onOpen={() => onOpen(t)}
            onUse={() => onUse(t)}
          />
        ))}
      </div>
    </section>
  )
}

function FeaturedCard({
  theme,
  paused,
  onOpen,
  onUse,
}: {
  theme: Theme
  paused: boolean
  onOpen: () => void
  onUse: () => void
}) {
  const [ref, seen] = useInView<HTMLElement>(0.7)
  const titleId = `featured-${theme.id}`
  return (
    <article
      ref={ref}
      data-card
      aria-labelledby={titleId}
      className="relative w-[86%] shrink-0 snap-start overflow-hidden rounded-panel border border-line bg-surface-1 sm:w-[62%] lg:w-[46%] 2xl:w-[40%]"
    >
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left focus-visible:outline-none"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ScenePreview design={theme} live={seen && !paused} lazy />
      </button>
      {/* Under the picture, not on it: every scene has its own text near the bottom. */}
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <h3
            id={titleId}
            className="truncate font-display text-lg font-extrabold tracking-tight"
            title={theme.name}
          >
            {theme.name}
          </h3>
          <p className="truncate text-[14.5px] font-medium text-text-3" title={bundleLine(theme)}>
            {bundleLine(theme)}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="secondary" icon={<Play size={13} />} onClick={onOpen}>
            Preview
          </Button>
          <Button size="sm" variant="primary" icon={<Lightning size={14} />} onClick={onUse}>
            Use theme
          </Button>
        </div>
      </div>
    </article>
  )
}

/** A theme in the grid: its starting scene (plays on hover), what's inside, two actions. */
export function ThemeCard({
  theme,
  onOpen,
  onUse,
  isNew,
  paused = false,
  pulled,
}: {
  theme: Theme
  onOpen: () => void
  onUse: () => void
  isNew?: boolean
  /** Stops the card playing, e.g. while a dialog covers it. */
  paused?: boolean | undefined
  /** Set when this installed Store theme was pulled from the Store. */
  pulled?: { reason: string; busy?: boolean; onUninstall: () => void } | undefined
}) {
  const [hover, setHover] = useState(false)
  const titleId = `theme-${theme.id}`
  return (
    <article
      aria-labelledby={titleId}
      className="group relative flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1 transition-[border-color,box-shadow] duration-150 focus-within:border-line-strong hover:border-line-strong hover:shadow-2"
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
    >
      <button
        type="button"
        onClick={onOpen}
        className="relative block w-full focus-visible:outline-none"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ScenePreview design={theme} live={hover && !paused} lazy />
        {/* A solid chip, no backdrop blur: on Linux WebKit (the desktop webview) one blurred
            chip per card over a live scene stalled painting and ate memory without limit. */}
        <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/75 px-2.5 py-1 font-mono text-[13px] font-semibold text-white">
          {bundleLine(theme)}
        </span>
        {isNew && (
          <Badge tone="accent" className="absolute top-2.5 right-2.5 bg-surface-1 shadow-1">
            New
          </Badge>
        )}
      </button>
      <div className="flex flex-col gap-1.5 px-3.5 pt-3">
        <div className="flex items-center gap-2">
          <h3
            id={titleId}
            className="min-w-0 flex-1 truncate font-display text-[18px] font-extrabold tracking-tight"
            title={theme.name}
          >
            {theme.name}
          </h3>
          {theme.built_in ? (
            <BrandChip />
          ) : pulled ? (
            <Badge tone="warn">Removed</Badge>
          ) : (
            <Badge tone="accent">Mine</Badge>
          )}
        </div>
        {pulled ? (
          <p className="flex items-start gap-1.5 rounded-control border border-warn/35 bg-warn-soft px-2.5 py-2 text-[13.5px] leading-snug text-text">
            <Warning
              size={15}
              weight="fill"
              className="mt-0.5 shrink-0 text-warn"
              aria-hidden="true"
            />
            <span className="min-w-0">
              <strong className="font-semibold">Removed from Store:</strong> {pulled.reason}
            </span>
          </p>
        ) : (
          <p
            className="line-clamp-2 text-[14.5px] leading-snug text-text-3"
            title={theme.description}
          >
            {theme.description}
          </p>
        )}
        <Tags design={theme} />
      </div>
      <div className="mt-auto flex gap-2 px-3.5 pt-3 pb-3.5">
        <Button size="sm" variant="secondary" onClick={onOpen} className="flex-1">
          Preview
        </Button>
        {pulled ? (
          <Button
            size="sm"
            variant="danger"
            busy={!!pulled.busy}
            icon={<Trash size={14} aria-hidden="true" />}
            onClick={pulled.onUninstall}
            className="flex-[2]"
          >
            Uninstall
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={onUse} className="flex-[2]">
            Use theme
          </Button>
        )}
      </div>
    </article>
  )
}

/** Everything in a theme: switch between its scenes and its alert, then use it. */
export function ThemeSheet({
  theme,
  alertDesign,
  onClose,
  onUse,
  onUseScreen,
  onUseAlert,
  onDuplicate,
  onMakeYours,
  primary,
  onUninstall,
  warning,
  pictures,
}: {
  theme: Theme | null
  alertDesign: Design | null
  onClose: () => void
  onUse: (t: Theme) => void
  onUseScreen?: (t: Theme, sceneKey: string) => void
  onUseAlert?: (a: Design) => void
  /** Left out for a theme that is not on this PC yet (a Store pack to install first). */
  onDuplicate?: (t: Theme) => void
  /** "Make it yours": colour, font and logo, promoted next to Use theme. */
  onMakeYours?: (t: Theme) => void
  /** Replaces "Use theme" as the main button (Install, Update, Uninstall). */
  primary?: {
    label: string
    variant?: 'primary' | 'danger'
    busy?: boolean
    disabled?: boolean
    onClick: () => void
  }
  /** Takes an installed Store pack off this PC (it can be undone). */
  onUninstall?: () => void
  /** Notice shown above the preview (for example, why a Store pack was removed). */
  warning?: string | null
  /** A Store pack not on this PC yet: its own pictures per scene key. Its artwork only
      arrives with the install, so drawing the scene would show it without its background. */
  pictures?: Readonly<Record<string, string>> | undefined
}) {
  const [view, setView] = useState<string>('')
  // A picture that fails to load falls back to drawing the scene.
  const [failedPics, setFailedPics] = useState<ReadonlySet<string>>(() => new Set())
  const pictureFor = (key: string) => {
    const url = pictures?.[key]
    return url && !failedPics.has(url) ? url : null
  }
  const dropPicture = (url: string) => setFailedPics((s) => new Set(s).add(url))
  // The big preview first; then, once the dialog has opened, one thumbnail per frame so
  // no single frame has to draw five scenes.
  const [thumbs, setThumbs] = useState(0)
  useEffect(() => {
    if (!theme) return
    setThumbs(0)
    let frame = 0
    let shown = 0
    const total = theme.content.scenes.length
    const step = () => {
      shown += 1
      setThumbs(shown)
      if (shown < total) frame = requestAnimationFrame(step)
    }
    const t = window.setTimeout(() => (frame = requestAnimationFrame(step)), 240)
    return () => {
      window.clearTimeout(t)
      cancelAnimationFrame(frame)
    }
  }, [theme])
  const alert = useMemo(
    () =>
      alertDesign?.kind === 'alert'
        ? previewAlert(alertDesign, 'sub', { id: `sheet-${alertDesign.id}` })
        : null,
    [alertDesign],
  )
  if (!theme) return null
  const scenes = [...theme.content.scenes].sort((a, b) => rank(a.key) - rank(b.key))
  const current = view || scenes.find((s) => s.key === 'starting_soon')?.key || scenes[0]?.key || ''
  const views = [
    ...scenes.map((s) => ({ key: s.key, label: SCENE_LABEL[s.key] ?? s.name })),
    ...(alert ? [{ key: '__alert', label: 'Alerts' }] : []),
  ]
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={theme.name}
      description={theme.description}
      footer={
        <>
          <span className="mr-auto hidden text-[14px] text-text-3 sm:block">
            {bundleLine(theme)}
            {alertDesign ? `, alert style ${alertDesign.name}` : ''}
          </span>
          {onUninstall && (
            <Button variant="ghost" icon={<Trash size={14} />} onClick={onUninstall}>
              Uninstall
            </Button>
          )}
          {onMakeYours && (
            <Button
              variant="secondary"
              icon={<PaintBrushBroad size={14} />}
              onClick={() => onMakeYours(theme)}
            >
              Make it yours
            </Button>
          )}
          {onDuplicate && (
            <Button
              variant="secondary"
              icon={<Copy size={14} />}
              onClick={() => onDuplicate(theme)}
            >
              Duplicate & customise
            </Button>
          )}
          {primary ? (
            <Button
              variant={primary.variant ?? 'primary'}
              busy={!!primary.busy}
              disabled={!!primary.disabled}
              onClick={primary.onClick}
            >
              {primary.label}
            </Button>
          ) : (
            <Button variant="primary" icon={<Lightning size={14} />} onClick={() => onUse(theme)}>
              Use theme
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {warning && (
          <div
            role="status"
            data-testid="theme-sheet-warning"
            className="flex items-start gap-2.5 rounded-panel border border-warn/35 bg-warn-soft px-3.5 py-2.5 text-[14px] text-text"
          >
            <Warning
              size={17}
              weight="fill"
              className="mt-0.5 shrink-0 text-warn"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1 leading-snug">{warning}</p>
          </div>
        )}
        <div className="overflow-hidden rounded-[12px] border border-line">
          {current === '__alert' ? (
            <DesignStage alert={alert} loop autoplay label={`${theme.name} alert preview`} />
          ) : pictureFor(current) ? (
            <img
              key={current}
              data-testid="theme-sheet-picture"
              src={pictureFor(current)!}
              onError={() => dropPicture(pictureFor(current)!)}
              alt={`${theme.name}, ${views.find((v) => v.key === current)?.label ?? current}`}
              draggable={false}
              className="block aspect-video w-full object-cover"
            />
          ) : (
            <ScenePreview key={current} design={theme} sceneKey={current} live />
          )}
        </div>
        {((current === '__alert' && alertDesign && onUseAlert) ||
          (current !== '__alert' && scenes.length > 1 && onUseScreen)) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13.5px] font-medium text-text-2">
              {current === '__alert'
                ? 'Alert style preview'
                : `Screen: ${views.find((v) => v.key === current)?.label ?? current}`}
            </span>
            {current === '__alert' && alertDesign && onUseAlert ? (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[44px] sm:min-h-[32px]"
                onClick={() => onUseAlert(alertDesign)}
              >
                Use just this alert style
              </Button>
            ) : (
              scenes.length > 1 &&
              onUseScreen && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px] sm:min-h-[32px]"
                  onClick={() => onUseScreen(theme, current)}
                >
                  Use just this screen
                </Button>
              )
            )}
          </div>
        )}
        <div
          role="tablist"
          aria-label={`${theme.name} scenes`}
          className="fc-focus-inset -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-flow-col sm:auto-cols-fr sm:overflow-visible sm:px-0"
        >
          {views.map((v, i) => (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={current === v.key}
              onClick={() => setView(v.key)}
              className={cx(
                'fc-press flex w-[124px] shrink-0 flex-col gap-1.5 rounded-[10px] border p-1.5 text-left sm:w-auto sm:min-w-0',
                current === v.key
                  ? 'fc-picked border-transparent'
                  : 'border-line hover:border-line-strong',
              )}
            >
              {/* The placeholder is this box's own look, not a child that is swapped for the
                  scene: a press that starts on a node that is gone by the time the button is
                  released is no click in Chromium, so a tab pressed while the thumbnails were
                  still arriving did nothing. */}
              <span
                aria-hidden="true"
                className={cx(
                  'block overflow-hidden rounded-[7px]',
                  v.key !== '__alert' && i >= thumbs && 'aspect-video animate-pulse bg-surface-3',
                )}
              >
                {v.key === '__alert' ? (
                  <span className="grid aspect-video place-items-center bg-[radial-gradient(circle_at_50%_40%,var(--color-accent-soft),var(--color-surface-3))] text-accent-text">
                    <Lightning size={22} weight="fill" />
                  </span>
                ) : pictureFor(v.key) ? (
                  <img
                    src={pictureFor(v.key)!}
                    onError={() => dropPicture(pictureFor(v.key)!)}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className="block aspect-video w-full object-cover"
                  />
                ) : i < thumbs ? (
                  <ScenePreview design={theme} sceneKey={v.key} />
                ) : null}
              </span>
              <span
                className="truncate px-0.5 text-[13.5px] font-semibold text-text"
                title={v.label}
              >
                {v.label}
              </span>
            </button>
          ))}
        </div>
        <Tags design={theme} />
      </div>
    </Dialog>
  )
}
