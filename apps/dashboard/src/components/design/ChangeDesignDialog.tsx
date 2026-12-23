import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'
import { Check, Swatches, WarningCircle } from '@phosphor-icons/react'
import {
  describeError,
  previewAlert,
  type AlertDesign,
  type Design,
  type EventKey,
  type ThemeDesign,
} from '@ferrocast/api'
import { Badge, Button, Dialog, Input, Skeleton, cx } from '@ferrocast/ui'
import { DEFAULT_ALERT_ID } from '@ferrocast/designs/constants'
import { builtinCharacterFirst } from '../../lib/alert-order'
import { useClient } from '../../lib/hooks'
import { DesignStage } from './DesignStage'

const STORE_ORIGIN_PREFIX = 'store:'

/** True once the element has come near the screen: each thumbnail draws a full alert, and
 * drawing them all when the dialog opens kept Safari (and the Mac app) busy for seconds. */
function useNearView<T extends Element>() {
  const ref = useRef<T>(null)
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (near || !el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true)
      },
      { rootMargin: '200px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near])
  return [ref, near] as const
}

function titleFromSlug(slug: string): string {
  return slug
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

/** Human-readable origin label for an alert design ("From <Theme> theme", "Built-in", or "Your design"). */
export function alertDesignOrigin(design: Design, themes: readonly ThemeDesign[] = []): string {
  if (design.built_in) return 'Built-in'
  const matches = themes.filter((t) => t.content.alert_design === design.id)
  if (matches.length > 0) {
    const preferred =
      matches.find((t) => t.content.scenes.some((s) => s.width >= s.height)) ?? matches[0]!
    return `From ${preferred.name} theme`
  }
  const from = design.origin.from
  if (from?.startsWith(STORE_ORIGIN_PREFIX)) {
    const slug = from.slice(STORE_ORIGIN_PREFIX.length).trim()
    if (slug) return `From ${titleFromSlug(slug)} theme`
  }
  return 'Your design'
}

/** Top card on the Look tab showing the active alert design, origin, and "Change design" action. */
export function AlertDesignCard({
  design,
  draftName,
  ev,
  themes,
  mediaUrl,
  triggerRef,
  changeDisabled = false,
  onRename,
  onOpenChangeDesign,
}: {
  design: AlertDesign
  draftName: string
  ev: EventKey
  themes?: readonly ThemeDesign[] | undefined
  mediaUrl?: ((id: string) => string | null) | undefined
  triggerRef?: RefObject<HTMLButtonElement | null> | undefined
  changeDisabled?: boolean | undefined
  onRename: (name: string) => void
  onOpenChangeDesign: () => void
}) {
  const headingId = useId()
  const preview = useMemo(() => previewAlert(design, ev), [design, ev])
  const title = design.built_in ? design.name : draftName || design.name
  const origin = useMemo(() => alertDesignOrigin(design, themes), [design, themes])

  return (
    <section aria-labelledby={headingId} data-testid="alert-design-card" className="fc-look-card">
      <h3 id={headingId} className="fc-look-card-title">
        Alert design
      </h3>
      <div className="fc-design-summary">
        <div className="fc-design-thumb-mini" aria-hidden="true">
          {preview ? (
            <DesignStage
              alert={preview}
              still
              real
              fill
              framing="fit"
              {...(mediaUrl ? { mediaUrl } : {})}
              label={`${title} preview`}
              className="pointer-events-none h-full w-full rounded-none border-0 bg-transparent"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="m-0 line-clamp-2 text-[14px] leading-tight font-semibold text-text">
            {title}
          </p>
          <p className="m-0 mt-0.5 line-clamp-2 text-[13px] leading-tight text-text-3">{origin}</p>
        </div>
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          size="sm"
          icon={<Swatches size={15} />}
          disabled={changeDisabled}
          onClick={onOpenChangeDesign}
          className="fc-change-design-btn shrink-0"
        >
          Change design
        </Button>
      </div>
      {!design.built_in && (
        <label className="flex flex-col gap-1.5 text-[13.5px] font-semibold text-text-2">
          Design name
          <Input
            aria-label="Design name"
            value={draftName}
            maxLength={60}
            spellCheck={false}
            onChange={(e) => onRename(e.target.value)}
          />
        </label>
      )}
    </section>
  )
}

function DesignChoiceCard({
  design,
  ev,
  themes,
  mediaUrl,
  isLive,
  isCurrent,
  isBusy,
  anyBusy,
  onUse,
}: {
  design: AlertDesign
  ev: EventKey
  themes: readonly ThemeDesign[]
  mediaUrl?: ((id: string) => string | null) | undefined
  isLive: boolean
  isCurrent: boolean
  isBusy: boolean
  anyBusy: boolean
  onUse: (d: AlertDesign) => void
}) {
  const titleId = useId()
  const [thumbRef, near] = useNearView<HTMLDivElement>()
  const thumb = useMemo(() => (near ? previewAlert(design, ev) : null), [near, design, ev])
  const origin = useMemo(() => alertDesignOrigin(design, themes), [design, themes])

  return (
    <article
      aria-label={design.name}
      aria-current={isLive ? 'true' : undefined}
      className={cx(
        'group relative flex flex-col gap-2 rounded-panel bg-surface-2 p-2.5 transition-[transform,border-color,box-shadow] duration-150 motion-reduce:transition-none',
        isLive
          ? 'border-2 border-[var(--fc-brand-arc)] bg-accent-soft/15'
          : 'border border-line hover:-translate-y-0.5 hover:border-line-strong hover:shadow-2 focus-within:-translate-y-0.5 focus-within:border-accent-text focus-within:shadow-2 active:scale-[0.99] motion-reduce:hover:translate-y-0 motion-reduce:focus-within:translate-y-0 motion-reduce:active:scale-100',
      )}
    >
      <div
        ref={thumbRef}
        className="aspect-video max-h-[140px] w-full overflow-hidden rounded-[9px] border border-line bg-surface-3"
      >
        {thumb ? (
          <DesignStage
            alert={thumb}
            still
            real
            fill
            framing="fit"
            {...(mediaUrl ? { mediaUrl } : {})}
            label={`${design.name} thumbnail`}
            className="pointer-events-none h-full w-full rounded-none border-0 bg-transparent"
          />
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p
              id={titleId}
              className="m-0 min-w-0 truncate font-display text-[14.5px] font-bold text-text"
            >
              {design.name}
            </p>
            {isCurrent && !isLive && <Badge tone="neutral">Open</Badge>}
            {isLive && !isCurrent && (
              <Badge tone="accent" className="shrink-0">
                <Check size={12} weight="bold" aria-hidden="true" />
                In use
              </Badge>
            )}
          </div>
          <p className="m-0 truncate text-[13px] text-text-3" title={origin}>
            {origin}
          </p>
        </div>
        {isLive && isCurrent ? (
          <Badge tone="accent" className="h-6 shrink-0 px-2.5">
            <Check size={12} weight="bold" aria-hidden="true" />
            In use
          </Badge>
        ) : (
          <button
            type="button"
            disabled={anyBusy}
            aria-busy={isBusy || undefined}
            aria-describedby={titleId}
            onClick={() => onUse(design)}
            className={cx(
              'inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-control border px-3 text-[13.5px] font-semibold whitespace-nowrap select-none max-sm:min-h-10',
              'transition-[background-color,border-color,color,box-shadow] duration-150 ease-out motion-reduce:transition-none',
              'border-line-strong bg-surface-1 text-text',
              'group-hover:border-transparent group-hover:bg-btn-primary group-hover:text-on-btn-primary group-hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_18px_-8px_var(--fc-btn-primary)]',
              'group-focus-within:border-transparent group-focus-within:bg-btn-primary group-focus-within:text-on-btn-primary group-focus-within:shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_18px_-8px_var(--fc-btn-primary)]',
              'disabled:cursor-not-allowed disabled:opacity-50',
              "after:absolute after:inset-0 after:z-[1] after:rounded-panel after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--fc-bg),inset_0_0_0_4px_var(--fc-accent-text)]",
            )}
          >
            {isBusy && <span className="fc-busy" aria-hidden="true" />}
            {isLive ? 'Open' : 'Use'}
          </button>
        )}
      </div>
    </article>
  )
}

/** Modal dialog listing user and built-in alert designs with a thumbnail and Use action each. */
export function ChangeDesignDialog({
  open,
  onClose,
  currentDesignId,
  liveId,
  ev,
  mediaUrl,
  busySwitchId,
  themes: initialThemes,
  onThemesLoaded,
  returnFocusTo,
  skipReturnFocus = false,
  onUseDesign,
}: {
  open: boolean
  onClose: () => void
  currentDesignId: string | null
  liveId: string | null
  ev: EventKey
  mediaUrl?: ((id: string) => string | null) | undefined
  busySwitchId?: string | null | undefined
  themes?: readonly ThemeDesign[] | undefined
  onThemesLoaded?: ((themes: ThemeDesign[]) => void) | undefined
  returnFocusTo?: RefObject<HTMLElement | null> | undefined
  skipReturnFocus?: boolean | undefined
  onUseDesign: (d: AlertDesign) => void
}) {
  const client = useClient()
  const yoursHeadingId = useId()
  const builtInHeadingId = useId()
  const onThemesLoadedRef = useRef(onThemesLoaded)
  onThemesLoadedRef.current = onThemesLoaded
  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (wasOpenRef.current && !open && !skipReturnFocus) {
      const target = returnFocusTo?.current
      if (target && target.isConnected && document.activeElement !== target) {
        target.focus({ preventScroll: true })
      }
    }
    wasOpenRef.current = open
  }, [open, skipReturnFocus, returnFocusTo])
  const [retryNonce, setRetryNonce] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [alerts, setAlerts] = useState<AlertDesign[] | null>(null)
  const [themes, setThemes] = useState<ThemeDesign[]>(() => [...(initialThemes ?? [])])

  useEffect(() => {
    if (!open) return
    let alive = true
    setLoading(true)
    setError(null)
    const loadAlerts =
      typeof client.designs === 'function'
        ? client.designs('alert')
        : Promise.resolve([] as Design[])
    const loadThemes =
      typeof client.designs === 'function'
        ? client.designs('theme')
        : Promise.resolve([] as Design[])

    void loadAlerts
      .then((rawAlerts) => {
        if (!alive) return
        const alertList = rawAlerts.filter((d): d is AlertDesign => d.kind === 'alert')
        const builtIns = builtinCharacterFirst(alertList.filter((d) => d.built_in))
        const yours = alertList.filter((d) => !d.built_in)
        setAlerts([...yours, ...builtIns])
        setError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(err ?? new Error('Could not load alert designs.'))
        setAlerts(null)
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    void loadThemes
      .then((rawThemes) => {
        if (!alive) return
        const themeList = rawThemes.filter((d): d is ThemeDesign => d.kind === 'theme')
        setThemes(themeList)
        onThemesLoadedRef.current?.(themeList)
      })
      .catch(() => undefined)

    return () => {
      alive = false
    }
  }, [open, retryNonce, client])

  const shownThemes = themes.length > 0 ? themes : (initialThemes ?? [])
  const effectiveLiveId = liveId ?? DEFAULT_ALERT_ID
  const errDesc = error ? describeError(error) : null
  const yours = useMemo(() => (alerts ? alerts.filter((d) => !d.built_in) : []), [alerts])
  const builtIns = useMemo(() => (alerts ? alerts.filter((d) => d.built_in) : []), [alerts])

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busySwitchId) onClose()
      }}
      size="lg"
      panelClassName="sm:max-w-[min(900px,94vw)]"
      title="Change alert design"
      description="Pick your own or a built-in alert design to load and make live."
    >
      {loading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading alert designs"
          data-testid="change-design-loading"
          className="flex flex-col gap-3"
        >
          <p className="m-0 text-[13.5px] font-medium text-text-2">Loading alert designs…</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((k) => (
              <div
                key={k}
                className="flex flex-col gap-2 rounded-panel border border-line bg-surface-2 p-2.5"
              >
                <Skeleton className="aspect-video max-h-[140px] w-full rounded-[9px]" />
                <Skeleton className="h-4 w-32 rounded-[6px]" />
                <Skeleton className="h-8 w-16 self-end rounded-control" />
              </div>
            ))}
          </div>
        </div>
      ) : errDesc ? (
        <div
          role="alert"
          data-testid="change-design-error"
          className="flex flex-col items-start gap-3 rounded-panel border border-danger/35 bg-danger-soft p-4"
        >
          <div className="flex items-start gap-2.5">
            <WarningCircle
              size={18}
              weight="fill"
              className="mt-0.5 shrink-0 text-danger"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <p className="m-0 text-[14.5px] font-semibold text-text">{errDesc.message}</p>
              {errDesc.hint && <p className="m-0 text-[13.5px] text-text-2">{errDesc.hint}</p>}
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => setRetryNonce((n) => n + 1)}
          >
            Retry
          </Button>
        </div>
      ) : !alerts || alerts.length === 0 ? (
        <div
          role="status"
          data-testid="change-design-empty"
          className="rounded-panel border border-line bg-surface-2 p-6 text-center"
        >
          <p className="m-0 text-[15px] font-semibold text-text">No alert designs found.</p>
          <p className="m-0 mt-1 text-[13.5px] text-text-3">
            Create or install an alert design from Designs to see it here.
          </p>
        </div>
      ) : (
        <div data-testid="change-design-list" className="flex flex-col gap-5">
          {yours.length > 0 && (
            <section aria-labelledby={yoursHeadingId} className="flex flex-col gap-2.5">
              <h3 id={yoursHeadingId} className="m-0 text-[14.5px] font-semibold text-text-2">
                Your designs
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {yours.map((d) => (
                  <DesignChoiceCard
                    key={d.id}
                    design={d}
                    ev={ev}
                    themes={shownThemes}
                    mediaUrl={mediaUrl}
                    isLive={d.id === effectiveLiveId}
                    isCurrent={d.id === currentDesignId}
                    isBusy={busySwitchId === d.id}
                    anyBusy={Boolean(busySwitchId)}
                    onUse={onUseDesign}
                  />
                ))}
              </div>
            </section>
          )}
          {builtIns.length > 0 && (
            <section aria-labelledby={builtInHeadingId} className="flex flex-col gap-2.5">
              <h3 id={builtInHeadingId} className="m-0 text-[14.5px] font-semibold text-text-2">
                Built-in
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {builtIns.map((d) => (
                  <DesignChoiceCard
                    key={d.id}
                    design={d}
                    ev={ev}
                    themes={shownThemes}
                    mediaUrl={mediaUrl}
                    isLive={d.id === effectiveLiveId}
                    isCurrent={d.id === currentDesignId}
                    isBusy={busySwitchId === d.id}
                    anyBusy={Boolean(busySwitchId)}
                    onUse={onUseDesign}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </Dialog>
  )
}
