// The Themes library (Themes tab of Designs): Store themes, the built-ins and your own in one
// grid. Cards show the theme itself, as the Store window does: a Store pack's own preview picture,
// else the theme's first scene drawn still (never a gradient made up from its colours). The scene
// only plays for the one card the pointer is on, and in the preview sheet. Install, Update, Installed
// and Undo come from the Store API; an empty or unreachable Store never hides the built-ins.

import { useEffect, useMemo, useState, type FocusEvent, type ReactNode } from 'react'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  DeviceMobile,
  DownloadSimple,
  MagnifyingGlass,
  Sparkle,
  Storefront,
  Trash,
  Warning,
} from '@phosphor-icons/react'
import {
  storeNeedsAppText,
  type Design,
  type StoreItem,
  type StoreUndoSummary,
  type ThemeDesign,
} from '@ferrocast/api'
import { Badge, Button, Input, Select, Skeleton, cx } from '@ferrocast/ui'
import { LoadError } from '../Panel'
import { useThemeStore } from '../../lib/theme-store'
import { go } from '../../lib/router'
import { shotsFor } from '../../lib/store-detail'
import { estimateItemPerf } from '../../lib/store-perf'
import { copyStoreInstallLink, readSaved, toggleSaved } from '../../lib/store-saved'
import {
  PILLS,
  PILL_LABEL,
  SORT_LABEL,
  actionOf,
  badgeOf,
  buildLibrary,
  canSortByUse,
  filterEntries,
  pillCounts,
  posterOf,
  sortEntries,
  undoOf,
  type LibraryEntry,
  type PillId,
  type SortId,
} from '../../lib/themes-library'
import { BrandChip } from './brand-chip'
import { ThemeSheet } from './gallery'
import { useStoreUndoConfirm } from './store-undo'
import { ScenePreview } from './previews'
import { StoreDetailModal } from '../store/StoreDetailModal'
import { useStorePictures } from '../store/StorePreviews'
import { MakeItYoursDialog } from './theme-obs'

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3'

function bundleText(e: LibraryEntry): string {
  if (e.scenes === null) return 'Store pack'
  return `${e.scenes} scene${e.scenes === 1 ? '' : 's'}${e.alerts ? ' + alerts' : ''}`
}

/** The chips on a thumbnail: Animated and Vertical. */
function Chips({ entry }: { entry: LibraryEntry }) {
  const animated = entry.pills.includes('animated')
  return (
    <>
      {/* Small and in the corner: the scenes count is on the line under the title. */}
      <span className="absolute top-2.5 right-2.5 flex gap-1.5">
        {animated && (
          <span
            className="inline-flex h-6 items-center gap-1 rounded-full px-2 text-[12.5px] font-semibold"
            style={{ background: 'rgb(0 0 0 / 0.55)', color: '#f5f7fa' }}
          >
            <Sparkle size={12} weight="fill" />
            Animated
          </span>
        )}
        {entry.vertical && (
          <span
            className="inline-flex h-6 items-center gap-1 rounded-full px-2 text-[12.5px] font-semibold"
            style={{ background: 'rgb(0 0 0 / 0.55)', color: '#f5f7fa' }}
          >
            <DeviceMobile size={12} />
            Vertical
          </span>
        )}
      </span>
    </>
  )
}

/**
 * Last resort, for a theme with neither a design nor a picture to draw (a Store pack the Store
 * has not described yet): its own colours and its name.
 */
function Poster({ entry }: { entry: LibraryEntry }) {
  const p = useMemo(() => posterOf(entry), [entry])
  return (
    <div
      data-testid="theme-poster"
      aria-hidden="true"
      className="relative flex aspect-video w-full items-center justify-center overflow-hidden p-4"
      style={{
        background: `linear-gradient(135deg, ${p.from}, ${p.to} 55%, ${p.accent} 150%)`,
      }}
    >
      {/* On a solid plate of the theme's own ground, so the name reads whatever the gradient does. */}
      <span
        className="line-clamp-2 max-w-full rounded-[12px] px-4 py-2 text-center font-display text-[24px] leading-tight font-extrabold tracking-tight"
        style={{ background: p.from, color: p.ink }}
      >
        {entry.name}
      </span>
      <Chips entry={entry} />
    </div>
  )
}

/** The theme's first scene, drawn still (it plays on hover). */
function SceneStill({ entry, live }: { entry: LibraryEntry; live: boolean }) {
  if (!entry.design) return <Poster entry={entry} />
  return (
    <div
      data-live={String(live)}
      className="relative aspect-video w-full overflow-hidden bg-surface-2"
    >
      <ScenePreview design={entry.design} live={live} lazy className="absolute inset-0" />
      <Chips entry={entry} />
    </div>
  )
}

/** A Store pack's own preview picture; if it can't load, the drawn thumbnail stands in. */
function StoreShot({
  entry,
  item,
  fallback,
}: {
  entry: LibraryEntry
  item: StoreItem
  fallback: ReactNode
}) {
  const pictures = useStorePictures(item)
  const [bad, setBad] = useState(false)
  const shots = shotsFor(pictures, 'landscape')
  const shot = shots.find((s) => s.key !== 'alert') ?? shots[0]
  if (!shot || bad) return <>{fallback}</>
  return (
    <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
      <img
        data-testid="theme-picture"
        src={shot.url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setBad(true)}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <Chips entry={entry} />
    </div>
  )
}

function Card({
  entry,
  creator,
  lastUndo,
  busy,
  hovered,
  onHover,
  onOpen,
  onPrimary,
  onUndo,
}: {
  entry: LibraryEntry
  creator: string | null
  lastUndo: StoreUndoSummary | null
  busy: boolean
  hovered: boolean
  onHover: (on: boolean) => void
  onOpen: () => void
  onPrimary: () => void
  onUndo: (u: StoreUndoSummary) => void
}) {
  const titleId = `lib-${entry.key.replace(/[^a-z0-9_-]/gi, '_')}`
  const action = actionOf(entry)
  // A pack for a newer Ferrocast is listed, but can't be installed or updated yet.
  const needsApp = action !== 'use' && entry.store ? storeNeedsAppText(entry.store) : null
  const undo = undoOf(entry, lastUndo)
  const badges = badgeOf(entry)
  const genre = entry.pills.find((p) => p !== 'animated' && p !== 'vertical')
  const meta = [genre ? PILL_LABEL[genre] : null, bundleText(entry)].filter(Boolean).join(' · ')
  return (
    <article
      aria-labelledby={titleId}
      data-testid={`theme-card-${entry.key}`}
      className="group relative flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1 transition-[border-color,box-shadow] duration-150 focus-within:border-line-strong hover:border-line-strong hover:shadow-2"
      onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(false)}
    >
      <button
        type="button"
        onClick={onOpen}
        className="relative block w-full focus-visible:outline-none"
        tabIndex={-1}
        aria-hidden="true"
      >
        {entry.store && !(hovered && entry.design) ? (
          <StoreShot
            entry={entry}
            item={entry.store}
            fallback={<SceneStill entry={entry} live={false} />}
          />
        ) : (
          // The one card that plays is the one the pointer is on; the rest are stills.
          <SceneStill entry={entry} live={hovered && !!entry.design} />
        )}
      </button>
      <div className="flex flex-col gap-1.5 px-3.5 pt-3">
        <div className="flex items-center gap-2">
          <h3
            id={titleId}
            className="min-w-0 flex-1 truncate font-display text-[18px] font-extrabold tracking-tight"
            title={entry.name}
          >
            {entry.name}
          </h3>
          {entry.source === 'builtin' && <BrandChip />}
          {entry.source === 'mine' && <Badge tone="accent">Mine</Badge>}
          {badges.includes('Removed') && <Badge tone="warn">Removed</Badge>}
          {badges.includes('Update') && <Badge tone="accent">Update</Badge>}
          {badges.includes('Installed') && <Badge tone="ok">Installed</Badge>}
        </div>
        {entry.pulledReason ? (
          <p
            data-testid={`theme-pulled-warning-${entry.installed?.item_id ?? entry.key}`}
            className="flex items-start gap-1.5 rounded-control border border-warn/35 bg-warn-soft px-2.5 py-2 text-[13.5px] leading-snug text-text"
          >
            <Warning
              size={15}
              weight="fill"
              className="mt-0.5 shrink-0 text-warn"
              aria-hidden="true"
            />
            <span className="min-w-0">
              <strong className="font-semibold">Removed from Store:</strong> {entry.pulledReason}
            </span>
          </p>
        ) : (
          <p className="line-clamp-2 text-[14.5px] leading-snug text-text-3" title={entry.summary}>
            {entry.summary}
          </p>
        )}
        <p className="text-[13.5px] font-medium text-text-2">{meta}</p>
        {entry.source === 'store' &&
          (creator || (entry.installs !== null && entry.installs > 0)) && (
            <p className="flex flex-wrap items-center gap-x-2 text-[13.5px] text-text-3">
              {creator && <span>{creator}</span>}
              {entry.installs !== null && entry.installs > 0 && (
                <span className="tabular-nums">
                  {entry.installs.toLocaleString('en-US')} installs
                </span>
              )}
            </p>
          )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2 px-3.5 pt-3 pb-3.5">
        <Button size="sm" variant="secondary" onClick={onOpen} className="flex-1">
          Preview
        </Button>
        <Button
          size="sm"
          variant={action === 'uninstall' ? 'danger' : 'primary'}
          busy={busy}
          disabled={!!needsApp}
          icon={
            action === 'use' ? undefined : action === 'uninstall' ? (
              <Trash size={14} aria-hidden="true" />
            ) : (
              <DownloadSimple size={14} aria-hidden="true" />
            )
          }
          onClick={onPrimary}
          className="flex-[2]"
        >
          {needsApp
            ? needsApp
            : action === 'install'
              ? 'Install'
              : action === 'update'
                ? `Update to ${entry.store?.version ?? ''}`.trim()
                : action === 'uninstall'
                  ? 'Uninstall'
                  : 'Use theme'}
        </Button>
        {undo && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            icon={<ArrowCounterClockwise size={14} />}
            onClick={() => onUndo(undo)}
            className="w-full"
          >
            Undo {undo.action}
          </Button>
        )}
      </div>
    </article>
  )
}

export function ThemesLibrary({
  designs,
  loading,
  error,
  onRetry,
  onChanged,
  onUse,
  onUseAlert,
  onDuplicate,
  onCount,
  paused,
  initialPill = 'all',
}: {
  designs: Design[] | null
  loading: boolean
  error: unknown
  onRetry: () => void
  /** What is installed changed: the designs list reloads. */
  onChanged: () => void
  /** `scenes`: only these screens ("Use just this screen"). `layouts`: a pack that has a landscape
   *  and a vertical theme gives both, and the dialog lets the person pick. */
  onUse: (d: ThemeDesign, scenes?: string[], layouts?: ThemeDesign[]) => void
  onUseAlert: (a: Design) => void
  onDuplicate: (d: ThemeDesign) => void
  /** How many themes the library holds (the tab's number). */
  onCount: (n: number) => void
  /** A dialog covers the grid. */
  paused: boolean
  initialPill?: PillId | 'all'
}) {
  const store = useThemeStore(onChanged)
  const [pill, setPill] = useState<PillId | 'all'>(initialPill)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortId>('featured')
  const [hover, setHover] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [styling, setStyling] = useState<ThemeDesign | null>(null)
  const [saved, setSaved] = useState(readSaved)

  const all = useMemo(
    () =>
      buildLibrary({
        designs: designs ?? [],
        items: store.items,
        installed: store.installed,
      }),
    [designs, store.items, store.installed],
  )
  const pulledEntries = useMemo(() => all.filter((e) => e.state === 'pulled'), [all])
  const canUse = canSortByUse(all)
  // "Most used" only while the Store gives counts; otherwise it is not offered.
  const sortNow: SortId = sort === 'used' && !canUse ? 'featured' : sort
  const counts = useMemo(() => pillCounts(all), [all])
  const shown = useMemo(
    () => sortEntries(filterEntries(all, { pill, query }), sortNow),
    [all, pill, query, sortNow],
  )
  useEffect(() => {
    if (designs) onCount(all.length)
  }, [designs, all.length, onCount])

  const open = openKey ? (all.find((e) => e.key === openKey) ?? null) : null
  const sheetEntry = open && (open.design || open.store) ? open : null
  const filtered = pill !== 'all' || query.trim() !== ''
  const visiblePills = PILLS.filter((p) => counts[p.id] > 0 || p.id === pill)
  const creatorName = (e: LibraryEntry) =>
    (e.creatorId ? store.creators.get(e.creatorId)?.name : null) ??
    e.installed?.creator_name ??
    null

  // An Undo of an install that would also take overlays or the alert asks first.
  const undoConfirm = useStoreUndoConfirm(store.undo)
  const askUndo = (u: StoreUndoSummary) =>
    void undoConfirm.ask(u, store.installed.find((r) => r.item_id === u.item_id) ?? null)

  const startUse = (e: LibraryEntry, scenes?: string[]) => {
    if (!e.design) return
    if (scenes) return onUse(e.design, scenes)
    return e.layouts.length > 1 ? onUse(e.design, undefined, e.layouts) : onUse(e.design)
  }

  const primary = (e: LibraryEntry) => {
    const action = actionOf(e)
    if (action !== 'use' && e.store && storeNeedsAppText(e.store)) return
    if (action === 'install' && e.store) return void store.install(e.store)
    if (action === 'update' && e.store) return void store.update(e.store)
    if (action === 'uninstall' && e.installed) {
      return void store.uninstall({ id: e.installed.item_id, title: e.name })
    }
    if (e.design && e.local) return startUse(e)
    // An update on a pack whose copy is not found: open it, so nothing is silently skipped.
    setOpenKey(e.key)
  }
  const busyOf = (e: LibraryEntry) => {
    const id = e.store?.id ?? e.installed?.item_id
    return !!id && store.busyId === id
  }

  // The genre row scrolls sideways on a phone and a browser leaves a half-hidden chip where it is
  // when it takes keyboard focus: bring it fully into view.
  const keepInView = (e: FocusEvent<HTMLElement>) =>
    e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  const chip = (on: boolean) =>
    cx(
      'fc-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[14px] font-medium',
      on
        ? 'fc-picked border-transparent'
        : 'border-line text-text-2 hover:border-line-strong hover:text-text',
    )
  const railRow = (on: boolean) =>
    cx(
      'fc-press flex h-9 w-full items-center justify-between gap-2 rounded-control px-2.5 text-left text-[14px] font-semibold',
      on ? 'fc-picked' : 'text-text-2 hover:bg-surface-2 hover:text-text',
    )

  const sheetPrimary =
    open?.state === 'pulled' && open.installed
      ? {
          label: 'Uninstall',
          variant: 'danger' as const,
          busy: busyOf(open),
          onClick: () => {
            if (!open.installed) return
            void store.uninstall({ id: open.installed.item_id, title: open.name }).then((r) => {
              if (r) setOpenKey(null)
            })
          },
        }
      : open && open.store && actionOf(open) !== 'use'
        ? {
            label:
              storeNeedsAppText(open.store) ??
              (actionOf(open) === 'install' ? 'Install' : `Update to ${open.store.version}`),
            busy: busyOf(open),
            disabled: !!storeNeedsAppText(open.store),
            onClick: () => primary(open),
          }
        : undefined

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start" data-testid="themes-library">
      <aside
        aria-label="Filters"
        className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--fc-top,56px)+16px)] lg:w-[190px] min-[1400px]:w-[214px]"
      >
        <div className="flex items-center gap-2 lg:flex-col lg:items-stretch lg:gap-4">
          <label className="relative block min-w-0 flex-1 lg:flex-none">
            <span className="sr-only">Search themes</span>
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-icon"
              aria-hidden="true"
            />
            <Input
              type="search"
              data-keep-placeholder
              placeholder="Search themes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 pl-9"
            />
          </label>
          <label className="flex w-[148px] shrink-0 flex-col gap-1.5 lg:order-last lg:w-auto">
            <span className="hidden px-2.5 text-[13px] font-semibold tracking-wide text-text-3 uppercase lg:block">
              Sort by
            </span>
            <Select
              aria-label="Sort by"
              value={sortNow}
              onChange={(e) => setSort(e.target.value as SortId)}
              className="h-9"
            >
              {(['featured', 'used', 'newest', 'name'] as SortId[])
                .filter((s) => s !== 'used' || canUse)
                .map((s) => (
                  <option key={s} value={s}>
                    {SORT_LABEL[s]}
                  </option>
                ))}
            </Select>
          </label>
        </div>
        <div role="group" aria-label="Genre" className="flex flex-col gap-0.5">
          <span className="px-2.5 pb-1 text-[13px] font-semibold tracking-wide text-text-3 uppercase">
            Genre
          </span>
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
            <button
              type="button"
              aria-pressed={pill === 'all'}
              onClick={() => setPill('all')}
              onFocus={keepInView}
              className={cx(chip(pill === 'all'), 'lg:hidden')}
            >
              All
            </button>
            <button
              type="button"
              aria-pressed={pill === 'all'}
              onClick={() => setPill('all')}
              className={cx(railRow(pill === 'all'), 'hidden lg:flex')}
            >
              <span>All</span>
              <span
                className={cx(
                  'font-mono text-[12.5px] font-medium opacity-80',
                  !designs && 'invisible',
                )}
              >
                {counts.all}
              </span>
            </button>
            {visiblePills.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={pill === p.id}
                onClick={() => setPill(pill === p.id ? 'all' : p.id)}
                onFocus={keepInView}
                className={cx(
                  railRow(pill === p.id),
                  'max-lg:h-8 max-lg:w-auto max-lg:rounded-full max-lg:border max-lg:px-3',
                  pill !== p.id && 'max-lg:border-line',
                )}
              >
                <span>{p.label}</span>
                <span className="font-mono text-[12.5px] font-medium opacity-80">
                  {counts[p.id]}
                </span>
              </button>
            ))}
          </div>
        </div>
        <p className="hidden rounded-control border border-line bg-surface-2 p-2.5 text-[13.5px] text-text-2 lg:block">
          Hover a card to play its live loop before you use it.
        </p>
      </aside>

      <div className="min-w-0 flex-1">
        {store.lastUndo && (
          <div
            role="status"
            data-testid="themes-undo-bar"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-accent-line bg-accent-soft px-4 py-3"
          >
            <p className="text-[14px] text-text">
              Last action:{' '}
              <strong className="font-semibold capitalize">{store.lastUndo.action}</strong>{' '}
              <span className="font-semibold">{store.lastUndo.item_title}</span>
            </p>
            <Button
              size="sm"
              variant="primary"
              disabled={store.busyId !== null}
              icon={<ArrowCounterClockwise size={14} />}
              onClick={() => store.lastUndo && askUndo(store.lastUndo)}
            >
              Undo
            </Button>
          </div>
        )}

        {store.status === 'offline' && (
          <div
            role="status"
            data-testid="themes-offline"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface-2 px-4 py-2.5"
          >
            <p className="min-w-0 flex-1 text-[14px] text-text-2">
              {store.refreshError && store.refreshError.code !== 'store_unreachable'
                ? store.source === 'cache'
                  ? `${store.refreshError.message} Showing your cached Store themes alongside your designs.`
                  : store.refreshError.message
                : store.source === 'cache'
                  ? 'The Store can’t be reached right now. Showing your cached Store themes alongside your designs.'
                  : all.length === 0
                    ? 'The Store can’t be reached right now. Connect to the internet and try again to download themes.'
                    : 'The Store can’t be reached right now. These are your built-in and own themes.'}
            </p>
            <Button
              size="sm"
              variant="ghost"
              busy={store.refreshing}
              icon={<ArrowClockwise size={14} aria-hidden="true" />}
              onClick={() => store.reload(true)}
            >
              Try again
            </Button>
          </div>
        )}

        {pulledEntries.length > 0 && (
          <div
            role="status"
            data-testid="themes-pulled-banner"
            className="mb-4 flex flex-col gap-2.5 rounded-panel border border-warn/35 bg-warn-soft px-4 py-3 text-[14px] text-text"
          >
            <div className="flex items-start gap-2.5">
              <Warning
                size={18}
                weight="fill"
                className="mt-0.5 shrink-0 text-warn"
                aria-hidden="true"
              />
              <p className="font-semibold">
                {pulledEntries.length === 1
                  ? '1 installed theme was removed from the Store'
                  : `${pulledEntries.length} installed themes were removed from the Store`}
              </p>
            </div>
            <ul className="space-y-2 pl-6">
              {pulledEntries.map((e) => (
                <li
                  key={e.key}
                  className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-text">{e.name}</span>
                    {e.pulledReason && <span className="text-text-2"> — {e.pulledReason}</span>}
                  </div>
                  {e.installed && (
                    <Button
                      size="sm"
                      variant="danger"
                      busy={busyOf(e)}
                      aria-label={`Uninstall ${e.name}`}
                      icon={<Trash size={14} aria-hidden="true" />}
                      onClick={() =>
                        e.installed &&
                        void store.uninstall({ id: e.installed.item_id, title: e.name })
                      }
                    >
                      Uninstall
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error ? (
          <LoadError error={error} onRetry={onRetry} />
        ) : (loading && !designs) || (all.length === 0 && store.status === 'loading') ? (
          <div className={GRID}>
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-[4/3]" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-panel border border-dashed border-line-strong px-4 py-10 text-center">
            <b className="text-base text-text">
              {!filtered && all.length === 0
                ? store.status === 'offline'
                  ? 'No themes synced yet'
                  : 'No themes yet'
                : pill === 'vertical' && !query.trim()
                  ? 'No vertical themes yet'
                  : 'Nothing matches these filters'}
            </b>
            {!filtered && all.length === 0 && (
              <p className="max-w-[44ch] text-[14.5px] text-text-3">
                {store.status === 'offline'
                  ? 'Connect to the internet and try again to browse Ferrocast and Community themes.'
                  : 'Themes arrive here from the Store without an app update, or you can import a design file.'}
              </p>
            )}
            {pill === 'vertical' && !query.trim() && all.length > 0 && (
              <p className="max-w-[44ch] text-[14.5px] text-text-3">
                Themes with a layout for a vertical canvas arrive in the Store without an app
                update.
              </p>
            )}
            {filtered && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPill('all')
                  setQuery('')
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <>
            <h2 className="mb-3 font-display text-lg font-extrabold tracking-tight">
              {filtered ? 'Matching themes' : 'All themes'}
            </h2>
            <div className={GRID} aria-live="polite" aria-busy={store.status === 'loading'}>
              {shown.map((e) => (
                <Card
                  key={e.key}
                  entry={e}
                  creator={creatorName(e)}
                  lastUndo={store.lastUndo}
                  busy={busyOf(e)}
                  hovered={hover === e.key && !paused && !sheetEntry && !styling}
                  onHover={(on) => setHover((cur) => (on ? e.key : cur === e.key ? null : cur))}
                  onOpen={() => setOpenKey(e.key)}
                  onPrimary={() => primary(e)}
                  onUndo={askUndo}
                />
              ))}
              {store.status === 'loading' && (
                <Skeleton aria-hidden="true" className="aspect-[4/3]" />
              )}
            </div>
          </>
        )}

        {store.status === 'empty' && (
          <p
            data-testid="themes-store-empty"
            className="mt-6 flex items-center justify-center gap-2 text-center text-[14.5px] text-text-3"
          >
            <Storefront size={16} aria-hidden="true" />
            More themes arrive here without an app update.
          </p>
        )}
      </div>

      {undoConfirm.dialog}
      {sheetEntry?.store && !sheetEntry.design ? (
        <StoreDetailModal
          item={sheetEntry.store}
          items={store.items}
          creator={store.creators.get(sheetEntry.store.creator_id)}
          perf={estimateItemPerf(sheetEntry.store)}
          busy={busyOf(sheetEntry)}
          saved={saved.has(sheetEntry.store.id)}
          onToggleSaved={() => setSaved((cur) => toggleSaved(cur, sheetEntry.store!.id))}
          onCopyLink={() => void copyStoreInstallLink(sheetEntry.store!.id)}
          onInstall={() => void store.install(sheetEntry.store!)}
          onUpdate={() => void store.update(sheetEntry.store!)}
          onUninstall={() =>
            void store.uninstall({ id: sheetEntry.store!.id, title: sheetEntry.name }).then((r) => {
              if (r) setOpenKey(null)
            })
          }
          onOpenItem={(id) => {
            const next = all.find((x) => x.store?.id === id)
            if (next) setOpenKey(next.key)
            else {
              setOpenKey(null)
              go({ name: 'store', item: id })
            }
          }}
          onOpenCreator={() => {
            const cid = sheetEntry.store!.creator_id
            setOpenKey(null)
            go({ name: 'store', creator: cid })
          }}
          onClose={() => setOpenKey(null)}
        />
      ) : (
        <ThemeSheet
          key={`sheet-${sheetEntry?.key ?? 'none'}`}
          theme={sheetEntry?.design ?? null}
          alertDesign={
            sheetEntry?.local && sheetEntry.design?.content.alert_design
              ? ((designs ?? []).find((d) => d.id === sheetEntry.design?.content.alert_design) ??
                null)
              : null
          }
          onClose={() => setOpenKey(null)}
          onUse={(t) => {
            setOpenKey(null)
            if (sheetEntry && sheetEntry.design?.id === t.id) startUse(sheetEntry)
            else onUse(t)
          }}
          {...(sheetEntry?.local && sheetEntry.state !== 'pulled'
            ? {
                onUseScreen: (t: ThemeDesign, key: string) => {
                  setOpenKey(null)
                  onUse(t, [key])
                },
                onUseAlert: (a: Design) => {
                  setOpenKey(null)
                  onUseAlert(a)
                },
                onDuplicate: (t: ThemeDesign) => {
                  setOpenKey(null)
                  onDuplicate(t)
                },
                onMakeYours: (t: ThemeDesign) => {
                  setOpenKey(null)
                  setStyling(t)
                },
              }
            : {})}
          {...(sheetEntry?.state === 'pulled' && sheetEntry.pulledReason
            ? {
                warning: `Removed from the Store: ${sheetEntry.pulledReason}. Existing overlays stay untouched; uninstall when you’re ready.`,
              }
            : {})}
          {...(sheetPrimary ? { primary: sheetPrimary } : {})}
          {...(sheetEntry?.state === 'installed' || sheetEntry?.state === 'update'
            ? {
                onUninstall: () => {
                  const target =
                    sheetEntry.store ??
                    (sheetEntry.installed
                      ? { id: sheetEntry.installed.item_id, title: sheetEntry.name }
                      : null)
                  if (target) {
                    void store.uninstall(target).then((r) => {
                      if (r) setOpenKey(null)
                    })
                  }
                },
              }
            : {})}
        />
      )}
      {styling && (
        <MakeItYoursDialog
          design={styling}
          onClose={() => {
            setStyling(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}
