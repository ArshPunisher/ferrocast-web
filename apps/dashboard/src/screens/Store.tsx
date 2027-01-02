// Community Theme Store (Phase 3 #18, R37): browse & search themes, alerts, widgets,
// overlays, and safe sandboxed plugins, inspect creator pages, measure render performance
// locally on this PC, install/update/uninstall with one-click undo, and confirm ferrocast:// links.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowSquareOut,
  Check,
  Cpu,
  DownloadSimple,
  Gauge,
  LinkSimple,
  LockKey,
  MagnifyingGlass,
  Package,
  ShieldCheck,
  Star,
  Storefront,
  Trash,
  Warning,
  X,
} from '@phosphor-icons/react'
import {
  catalogNotPublished,
  describeError,
  errorSentence,
  isCatalogNotPublishedError,
  parseFerrocastStoreLink,
  safeCreatorLinkUrl,
  storeApi,
  storeInstalledPulledReason,
  storeNeedsAppText,
  type StoreCatalogResponse,
  type StoreCategory,
  type StoreCreator,
  type StoreInstalledItem,
  type StoreItem,
  type StoreLinkPreview,
  type StoreUndoSummary,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  IconButton,
  InfoTip,
  Input,
  Skeleton,
  cx,
  toast,
  useToastAvoid,
} from '@ferrocast/ui'
import { LoadError, PageHeader, Panel } from '../components/Panel'
import { StoreCardPreview } from '../components/store/StorePreviews'
import { StoreDetailModal } from '../components/store/StoreDetailModal'
import { useStoreUndoConfirm } from '../components/design/store-undo'
import { externalLink } from '../lib/external'
import { useClient } from '../lib/hooks'
import { useWidePage } from '../lib/wide'
import { go, href, type Route } from '../lib/router'
import { filterInstalled, latestOnly, withInstalled } from '../lib/store-state'
import { copyStoreInstallLink, readSaved, toggleSaved } from '../lib/store-saved'
import {
  estimateItemPerf,
  measureItemLocally,
  perfException,
  type LocalPerfReport,
} from '../lib/store-perf'

type FilterKind = 'all' | StoreCategory | 'installed' | 'saved'

const CATEGORY_TABS: { id: FilterKind; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'theme', label: 'Themes' },
  { id: 'alert', label: 'Alerts' },
  { id: 'widget', label: 'Widgets' },
  { id: 'overlay', label: 'Overlays' },
  { id: 'plugin', label: 'Plugins & Shaders' },
  { id: 'installed', label: 'Installed' },
  { id: 'saved', label: 'Saved' },
]

const KIND_LABEL: Record<StoreCategory, string> = {
  theme: 'Theme bundle',
  alert: 'Alert',
  widget: 'Widget',
  overlay: 'Overlay scene',
  plugin: 'Plugin / Shader',
}

interface CardTag {
  key: string
  label: string
  tone: 'neutral' | 'accent'
  icon?: ReactNode
  title?: string
}

/** How many leading tags fit on one line alongside the `+N` overflow chip. */
export function fitSingleRowTags(
  tagWidths: readonly number[],
  availableWidth: number,
  moreWidth: number,
  gap = 6,
): number {
  const n = tagWidths.length
  if (n === 0 || availableWidth <= 0) return n
  const totalWidth = tagWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, n - 1) * gap
  if (totalWidth <= availableWidth + 0.5) return n
  let prefix = 0
  let fit = 0
  for (let i = 0; i < n - 1; i++) {
    prefix += tagWidths[i]!
    const used = prefix + (i + 1) * gap + moreWidth
    if (used <= availableWidth + 0.5) fit = i + 1
    else break
  }
  return Math.max(1, fit)
}

function SingleRowTags({ tags }: { tags: readonly CardTag[] }) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [visibleCount, setVisibleCount] = useState(tags.length)
  const tagKey = tags.map((t) => `${t.key}:${t.label}`).join('\u0000')
  const fullList = tags.map((t) => t.label).join(', ')

  const recompute = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const availW = row.getBoundingClientRect().width
    if (availW <= 0) {
      setVisibleCount((prev) => (prev === tags.length ? prev : tags.length))
      return
    }
    const widths = [...row.querySelectorAll<HTMLElement>('[data-measure-tag]')].map(
      (el) => el.getBoundingClientRect().width,
    )
    const moreW =
      row.querySelector<HTMLElement>('[data-measure-overflow]')?.getBoundingClientRect().width ?? 34
    const next = fitSingleRowTags(widths, availW, moreW, 6)
    setVisibleCount((prev) => (prev === next ? prev : next))
  }, [tags])

  useLayoutEffect(() => {
    recompute()
  }, [recompute, tagKey])

  useEffect(() => {
    const row = rowRef.current
    if (!row || typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(() => recompute())
    ro.observe(row)
    return () => ro.disconnect()
  }, [recompute, tagKey])

  const shownCount = Math.min(visibleCount, tags.length)
  const overflowCount = tags.length - shownCount

  return (
    <div
      ref={rowRef}
      data-testid="store-tags-row"
      className="relative flex min-h-6 min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden"
    >
      {/* Hidden strip measures exact badge pixel widths on the active card width without flash. */}
      <div
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 flex flex-nowrap items-center gap-1.5 whitespace-nowrap"
      >
        {tags.map((t) => (
          <span key={t.key} data-measure-tag={t.key} className="inline-flex shrink-0">
            <Badge tone={t.tone}>
              {t.icon}
              <span>{t.label}</span>
            </Badge>
          </span>
        ))}
        <span
          data-measure-overflow
          className="inline-flex shrink-0 items-center rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[12px] font-semibold tabular-nums"
        >
          +{Math.max(1, tags.length - 1)}
        </span>
      </div>

      {tags.slice(0, shownCount).map((t) => (
        <Badge
          key={t.key}
          tone={t.tone}
          className={
            shownCount === 1 && overflowCount > 0
              ? 'min-w-0 truncate'
              : 'shrink-0 whitespace-nowrap'
          }
        >
          {t.icon}
          <span className={shownCount === 1 && overflowCount > 0 ? 'truncate' : undefined}>
            {t.label}
          </span>
        </Badge>
      ))}
      {overflowCount > 0 && (
        <span
          role="img"
          aria-label={fullList}
          title={fullList}
          data-testid="store-tags-more"
          className="inline-flex shrink-0 items-center rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-text-2"
        >
          +{overflowCount}
        </span>
      )}
    </div>
  )
}

/** Shows only the Heavy exception badge on Store cards; light and balanced packs show nothing. */
function PerfPill({ perf }: { perf: LocalPerfReport }) {
  const heavy = perfException(perf.tier)
  if (!heavy) return null
  return (
    <Badge tone="accent" className="shrink-0 whitespace-nowrap">
      <Gauge size={12} aria-hidden="true" />
      <span>{heavy}</span>
    </Badge>
  )
}

function safetyDescriptor(item: StoreItem): Omit<CardTag, 'key'> {
  if (item.package.format === 'ferrodesign') {
    return {
      label: 'Pure data',
      tone: 'neutral',
      icon: <ShieldCheck size={12} aria-hidden="true" />,
    }
  }
  if (item.package.format === 'ferroalert') {
    return {
      label: 'Sandboxed',
      tone: 'accent',
      icon: <LockKey size={12} aria-hidden="true" />,
    }
  }
  return {
    label: item.plugin_kind === 'effect' ? 'Shader (sandboxed)' : 'Plugin (sandboxed)',
    tone: 'accent',
    icon: <Cpu size={12} aria-hidden="true" />,
  }
}

/** Creator profile view (`#/store/creator/<id>`): safe external links, stats, and all items. */
function CreatorPage({
  creator,
  items,
  perfMap,
  busyId,
  onSelectItem,
  onInstall,
  onUpdate,
  onUninstall,
}: {
  creator: StoreCreator
  items: StoreItem[]
  perfMap: Map<string, LocalPerfReport>
  busyId: string | null
  onSelectItem: (id: string) => void
  onInstall: (id: string) => void
  onUpdate: (id: string) => void
  onUninstall: (id: string) => void
}) {
  const creatorItems = items.filter((i) => i.creator_id === creator.id)
  const totalInstalls = creatorItems.reduce((acc, i) => acc + i.stats.installs, 0)
  const avgRating =
    creatorItems.length > 0
      ? (
          creatorItems.reduce((acc, i) => acc + i.stats.rating_avg, 0) / creatorItems.length
        ).toFixed(1)
      : '-'
  const rawLinks: [string, string | null][] = [
    ['Website', safeCreatorLinkUrl(creator.links.website)],
    ['GitHub', safeCreatorLinkUrl(creator.links.github)],
    ['Twitch', safeCreatorLinkUrl(creator.links.twitch)],
    ['YouTube', safeCreatorLinkUrl(creator.links.youtube)],
  ]
  const linkList = rawLinks.filter((pair): pair is [string, string] => pair[1] !== null)

  return (
    <div className="space-y-6" data-testid="store-creator-page">
      <div>
        <Button size="sm" variant="ghost" onClick={() => go({ name: 'store' })}>
          <ArrowLeft size={15} aria-hidden="true" />
          Back to Community Store
        </Button>
      </div>
      <Panel
        title={
          <span className="flex items-center gap-2">
            <span>{creator.name}</span>
            {creator.verified && (
              <Badge tone="accent">
                <ShieldCheck size={12} aria-hidden="true" />
                <span>Verified creator</span>
              </Badge>
            )}
          </span>
        }
        icon={<Storefront weight="fill" />}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-[13.5px] text-text-3">
            <span className="font-mono">{creator.handle}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{creatorItems.length} packages</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {totalInstalls.toLocaleString('en-US')} catalog installs
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Star size={14} weight="fill" className="text-molten-text" aria-hidden="true" />
              {avgRating}
            </span>
          </div>
          {creator.bio && (
            <p className="max-w-2xl text-[15px] leading-relaxed text-text-2">{creator.bio}</p>
          )}
          {linkList.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {linkList.map(([label, url]) => (
                <a
                  key={label}
                  {...externalLink(url)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 text-[13px] font-semibold text-text-2 hover:border-arc hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  <span>{label}</span>
                  <ArrowSquareOut size={13} aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <section
        aria-label={`Packages by ${creator.name}`}
        className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
      >
        {creatorItems.map((item) => (
          <StoreItemCard
            key={item.id}
            item={item}
            creator={creator}
            perf={perfMap.get(item.id) ?? estimateItemPerf(item)}
            busy={busyId === item.id}
            onOpen={() => onSelectItem(item.id)}
            onInstall={() => onInstall(item.id)}
            onUpdate={() => onUpdate(item.id)}
            onUninstall={() => onUninstall(item.id)}
          />
        ))}
      </section>
    </div>
  )
}

function StoreItemCard({
  item,
  creator,
  perf,
  busy,
  onOpen,
  onCreator,
  onInstall,
  onUpdate,
  onUninstall,
}: {
  item: StoreItem
  creator: StoreCreator | undefined
  perf: LocalPerfReport
  busy: boolean
  onOpen: () => void
  onCreator?: ((id: string) => void) | undefined
  onInstall: () => void
  onUpdate: () => void
  onUninstall: () => void
}) {
  const isInstalled = item.installed_version !== null
  const needsApp = storeNeedsAppText(item)
  const safety = safetyDescriptor(item)
  const heavy = perfException(perf.tier)
  const cardTags: CardTag[] = [
    { key: 'kind', label: KIND_LABEL[item.kind], tone: 'neutral' },
    { key: 'safety', ...safety },
    ...(heavy
      ? [
          {
            key: 'perf',
            label: heavy,
            tone: 'accent' as const,
            icon: <Gauge size={12} aria-hidden="true" />,
            title: 'Needs a strong PC',
          },
        ]
      : []),
  ]
  return (
    <article
      aria-label={item.title}
      data-testid={`store-card-${item.id}`}
      className={cx(
        'flex h-full flex-col gap-3 rounded-panel border bg-surface-1 p-3.5 shadow-1 hover:border-line-strong',
        isInstalled ? 'border-accent-line' : 'border-line',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div
          onClick={onOpen}
          aria-hidden="true"
          className="cursor-pointer overflow-hidden rounded-[12px]"
        >
          <StoreCardPreview item={item} />
        </div>

        <SingleRowTags tags={cardTags} />

        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={onOpen}
              title={item.title}
              className="min-w-0 flex-1 truncate text-left font-display text-[17px] font-extrabold tracking-tight text-text hover:text-arc focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              {item.title}
            </button>
            <span className="shrink-0 font-mono text-[12px] text-text-3">v{item.version}</span>
          </div>
          <p
            className="mt-1 line-clamp-2 min-h-[2.45rem] text-[13.5px] leading-snug text-text-2"
            title={item.summary}
          >
            {item.summary}
          </p>
        </div>
      </div>

      <div className="mt-auto space-y-2.5 border-t border-line pt-2.5">
        <div className="flex flex-nowrap items-center justify-between gap-2 text-[12.5px] text-text-3">
          {creator && onCreator ? (
            <button
              type="button"
              onClick={() => onCreator(creator.id)}
              title={creator.name}
              className="inline-flex min-w-0 items-center gap-1 truncate font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              <span className="truncate">{creator.name}</span>
              {creator.verified && (
                <ShieldCheck size={13} className="shrink-0" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="min-w-0 truncate">{creator ? creator.name : item.creator_id}</span>
          )}
          <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap tabular-nums">
            <span className="inline-flex items-center gap-0.5">
              <Star size={13} weight="fill" className="text-molten-text" aria-hidden="true" />
              {item.stats.rating_avg.toFixed(1)} ({item.stats.rating_count})
            </span>
            <span aria-hidden="true">·</span>
            <span>{item.stats.installs.toLocaleString('en-US')} installs</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={onOpen}
            className="h-8 flex-1 whitespace-nowrap"
          >
            Preview
          </Button>
          {needsApp && !isInstalled ? (
            <Button
              size="sm"
              variant="secondary"
              disabled
              title={needsApp}
              className="h-8 flex-1 justify-center"
            >
              <span className="truncate">{needsApp}</span>
            </Button>
          ) : item.update_available && !needsApp ? (
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={onUpdate}
              className="h-8 flex-1 whitespace-nowrap"
            >
              <DownloadSimple size={14} aria-hidden="true" />
              <span className="truncate">{busy ? 'Updating…' : `Update to ${item.version}`}</span>
            </Button>
          ) : isInstalled ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={onUninstall}
              className="h-8 flex-1 whitespace-nowrap"
            >
              <Trash size={14} aria-hidden="true" />
              <span>{busy ? 'Removing…' : 'Uninstall'}</span>
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={onInstall}
              className="h-8 flex-1 whitespace-nowrap"
            >
              <DownloadSimple size={14} aria-hidden="true" />
              <span>{busy ? 'Installing…' : 'Install'}</span>
            </Button>
          )}
        </div>
      </div>
    </article>
  )
}

/** The catalog address answers "not found": nothing is published yet. Said plainly, since the
 * internet is fine, and what still works is named. */
function CatalogNotPublished({ onCheck }: { onCheck: () => void }) {
  return (
    <div
      role="status"
      data-testid="store-not-published"
      className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-accent-line bg-accent-soft px-4 py-4"
    >
      <div className="min-w-0 flex-1 sm:min-w-[240px]">
        <p className="text-[15px] font-semibold text-text">
          The Community Store catalog isn’t published yet
        </p>
        <p className="mt-1 text-[14px] text-text-2">
          Your internet connection is fine: there is no catalog at the Store’s address yet. What you
          installed keeps working.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={href({ name: 'designs' })}
          className="fc-press inline-flex h-8 items-center rounded-control border border-line-strong bg-surface-3 px-3 text-[14.5px] font-semibold text-text hover:border-text-3"
        >
          Browse built-in designs
        </a>
        <Button size="sm" variant="secondary" onClick={onCheck}>
          <ArrowClockwise size={15} aria-hidden="true" />
          Check again
        </Button>
      </div>
    </div>
  )
}

export function Store({ route }: { route: Extract<Route, { name: 'store' }> }) {
  // A catalog and its rail use the whole window.
  useWidePage()
  const client = useClient()
  const api = useMemo(() => storeApi(client), [client])

  const [catalog, setCatalog] = useState<StoreCatalogResponse | null>(null)
  const [catalogError, setCatalogError] = useState<unknown>(null)
  const [installedFallback, setInstalledFallback] = useState<StoreInstalledItem[]>([])
  const [lastUndo, setLastUndo] = useState<StoreUndoSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [filter, setFilter] = useState<FilterKind>('all')
  const [saved, setSaved] = useState(readSaved)
  const [search, setSearch] = useState('')
  // Trust: pure data, and what runs in a sandbox (custom alerts, plugins). Both on shows everything.
  const [trust, setTrust] = useState({ data: true, sandbox: true })
  const [busyId, setBusyId] = useState<string | null>(null)
  const [undoBusy, setUndoBusy] = useState(false)

  const [perfCache, setPerfCache] = useState<Map<string, LocalPerfReport>>(() => new Map())

  // Deep link dialog state (`ferrocast://...` always asks before installing).
  const [linkDialogOpen, setLinkDialogOpen] = useState(false)
  const [linkInput, setLinkInput] = useState('')
  const [linkPreview, setLinkPreview] = useState<StoreLinkPreview | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [linkBusy, setLinkBusy] = useState(false)

  // Only the newest load may change the screen: a slow refresh that started before an install must
  // not bring back the pre-install flags, and a link result that arrives late must not replace the
  // link on screen now.
  const loads = useRef(latestOnly())
  const links = useRef(latestOnly())

  const loadAll = useCallback(
    async (fresh = false) => {
      const gen = loads.current.next()
      if (fresh) setRefreshing(true)
      else setLoading(true)
      const [catRes, instRes] = await Promise.allSettled([api.catalog(fresh), api.installed()])
      if (!loads.current.isCurrent(gen)) return
      if (instRes.status === 'fulfilled') {
        setInstalledFallback(instRes.value.installed)
        setLastUndo(instRes.value.last_undo)
      }
      if (catRes.status === 'fulfilled') {
        setCatalog(catRes.value)
        setCatalogError(null)
        setInstalledFallback(catRes.value.installed)
        setLastUndo(catRes.value.last_undo)
      } else {
        setCatalogError(catRes.reason)
        // Keep the catalog for browsing offline, but its installed flags follow the installed list
        // that did load (what was just removed is no longer offered for removal).
        if (instRes.status === 'fulfilled') {
          const inst = instRes.value
          setCatalog((prev) => (prev ? withInstalled(prev, inst.installed, inst.last_undo) : prev))
        }
      }
      setLoading(false)
      setRefreshing(false)
    },
    [api],
  )

  useEffect(() => {
    void loadAll(false)
    const l = loads.current
    return () => l.invalidate()
  }, [loadAll])

  /** Closes the link dialog and makes any lookup still in flight stale. */
  const closeLinkDialog = useCallback(() => {
    links.current.invalidate()
    setLinkDialogOpen(false)
    setLinkPreview(null)
    setLinkError(null)
    setLinkBusy(false)
  }, [])

  const communityItems = useMemo(() => (catalog?.items ?? []).filter((i) => !i.core), [catalog])

  const pulledItems = useMemo(() => {
    const out: { rec: StoreInstalledItem; reason: string }[] = []
    for (const rec of installedFallback) {
      const reason = storeInstalledPulledReason(rec)
      if (reason !== null) out.push({ rec, reason })
    }
    return out
  }, [installedFallback])

  // Measure each catalog item on this machine, a few at a time so a long catalog can't freeze
  // the page (cards show the quick estimate until their turn).
  useEffect(() => {
    if (!catalog) return
    let cancelled = false
    const next = new Map<string, LocalPerfReport>()
    const items = communityItems
    let i = 0
    const step = () => {
      if (cancelled) return
      for (const end = Math.min(items.length, i + 8); i < end; i++) {
        next.set(items[i]!.id, measureItemLocally(items[i]!))
      }
      setPerfCache(new Map(next))
      if (i < items.length) window.setTimeout(step, 0)
    }
    step()
    return () => {
      cancelled = true
    }
  }, [catalog, communityItems])

  const resolveAndAsk = useCallback(
    async (uri: string) => {
      const gen = links.current.next()
      setLinkInput(uri)
      setLinkDialogOpen(true)
      setLinkError(null)
      setLinkPreview(null)
      setLinkBusy(false)
      if (!parseFerrocastStoreLink(uri)) {
        setLinkError(
          'That link does not match ferrocast://store/install/<id> or ferrocast://store/item/<id>.',
        )
        return
      }
      setLinkBusy(true)
      try {
        const preview = await api.resolveLink(uri)
        if (links.current.isCurrent(gen)) setLinkPreview(preview)
      } catch (e) {
        if (links.current.isCurrent(gen)) setLinkError(errorSentence(e))
      } finally {
        if (links.current.isCurrent(gen)) setLinkBusy(false)
      }
    },
    [api],
  )

  // Handle `#/store?link=ferrocast://...` automatically by opening the confirmation dialog ONLY.
  useEffect(() => {
    if (route.install) {
      void resolveAndAsk(route.install)
    }
  }, [route.install, resolveAndAsk])

  const doInstall = async (id: string) => {
    // The dialog this install was confirmed in: it closes only if that is still the one on screen
    // (a link opened meanwhile is a different dialog and stays).
    const dialog = links.current.current()
    setBusyId(id)
    try {
      const res = await api.install(id)
      toast({
        tone: 'ok',
        message: `${res.installed?.title ?? 'Item'} installed.`,
        hint: res.designs.length
          ? `${res.designs.length} design${res.designs.length === 1 ? '' : 's'} added to Designs. One-click Undo is ready.`
          : 'One-click Undo is ready.',
      })
      if (links.current.isCurrent(dialog)) closeLinkDialog()
      await loadAll(false)
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusyId(null)
    }
  }

  const doUpdate = async (id: string) => {
    setBusyId(id)
    try {
      const res = await api.update(id)
      toast({
        tone: 'ok',
        message: `Updated ${res.installed?.title ?? id} to v${res.installed?.version ?? ''}.`,
      })
      await loadAll(false)
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusyId(null)
    }
  }

  const doUninstall = async (id: string) => {
    const wasPulled = pulledItems.some((p) => p.rec.item_id === id)
    setBusyId(id)
    try {
      await api.uninstall(id)
      toast({
        tone: 'info',
        message: wasPulled
          ? 'Uninstalled removed Store package.'
          : 'Removed from Store installs. Click Undo to restore.',
      })
      await loadAll(false)
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusyId(null)
    }
  }

  const performUndo = async (u: StoreUndoSummary): Promise<boolean> => {
    setUndoBusy(true)
    try {
      const res = await api.undo(u.token)
      toast({
        tone: 'ok',
        message: `Undid ${res.reverted_action} for ${res.item_title}.`,
      })
      await loadAll(false)
      return true
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
      return false
    } finally {
      setUndoBusy(false)
    }
  }
  // An Undo of an install that would also take overlays or the alert asks first.
  const undoConfirm = useStoreUndoConfirm(performUndo)
  const doUndo = async () => {
    if (!lastUndo) return
    await undoConfirm.ask(
      lastUndo,
      installedFallback.find((r) => r.item_id === lastUndo.item_id) ?? null,
    )
  }

  const creatorsById = useMemo(() => {
    const map = new Map<string, StoreCreator>()
    for (const c of catalog?.creators ?? []) map.set(c.id, c)
    return map
  }, [catalog])

  const selectedCreator = route.creator ? (creatorsById.get(route.creator) ?? null) : null
  const selectedItem = route.item ? (communityItems.find((i) => i.id === route.item) ?? null) : null

  const filteredItems = useMemo(() => {
    const all = communityItems
    // Featured packs first (the store's own picks); the catalog's order holds inside each group.
    const list = [...all.filter((i) => i.featured), ...all.filter((i) => !i.featured)]
    const q = search.trim().toLowerCase()
    return list.filter((item) => {
      if (filter === 'installed' && !item.installed_version) return false
      if (filter === 'saved' && !saved.has(item.id)) return false
      if (item.package.format === 'ferrodesign' ? !trust.data : !trust.sandbox) return false
      if (filter !== 'all' && filter !== 'installed' && filter !== 'saved' && item.kind !== filter)
        return false
      if (!q) return true
      const creatorName = creatorsById.get(item.creator_id)?.name.toLowerCase() ?? ''
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        creatorName.includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      )
    })
  }, [communityItems, filter, search, trust, creatorsById, saved])

  // The Saved view is empty because nothing is saved (not because a filter hides what is).
  const noneSaved =
    filter === 'saved' && !search.trim() && !communityItems.some((i) => saved.has(i.id))

  const installedShown = useMemo(
    () => filterInstalled(installedFallback, search),
    [installedFallback, search],
  )
  // The notices (Updated, Undid, Removed) sit above the installed rows instead of over their
  // Update and Uninstall buttons, which are what a person reaches for right after one.
  const installedListRef = useRef<HTMLUListElement>(null)
  useToastAvoid(installedListRef, installedShown.length > 0, [installedShown.length])

  /** How many items each category holds (the rail's numbers), whatever the search says. */
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: communityItems.length }
    for (const it of communityItems) c[it.kind] = (c[it.kind] ?? 0) + 1
    return c
  }, [communityItems])

  const catalogSource = catalog?.source ?? 'cloud'
  const catalogRefreshError = catalog?.refresh_error ?? null
  const bundledNotPublished =
    !catalogError &&
    !!catalog &&
    catalogSource === 'bundled' &&
    isCatalogNotPublishedError(catalogRefreshError)
  const offlineBundled =
    !catalogError && !!catalog && catalogSource === 'bundled' && !bundledNotPublished
  const cachedFallback = !catalogError && !!catalog && catalogSource === 'cache'
  const emptyCloudCatalog =
    !catalogError && !!catalog && catalogSource === 'cloud' && communityItems.length === 0

  const selectedItemPerf = selectedItem
    ? (perfCache.get(selectedItem.id) ?? estimateItemPerf(selectedItem))
    : null

  return (
    <div className="space-y-6" data-testid="store-screen">
      <PageHeader
        title="Community Store"
        description="Signed themes, alerts, widgets, overlays, and sandboxed plugins."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <MagnifyingGlass
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-icon"
                aria-hidden="true"
              />
              <Input
                type="search"
                data-keep-placeholder
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search packages, creators…"
                aria-label="Search Community Store"
                className="h-9 pr-8 pl-9"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-text-3 hover:text-text"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                links.current.invalidate()
                setLinkError(null)
                setLinkPreview(null)
                setLinkBusy(false)
                setLinkDialogOpen(true)
              }}
            >
              <LinkSimple size={15} aria-hidden="true" />
              Open ferrocast:// link
            </Button>
            <IconButton
              size="sm"
              variant="ghost"
              label="Refresh catalog"
              disabled={refreshing}
              onClick={() => void loadAll(true)}
            >
              <ArrowClockwise size={16} className={refreshing ? 'animate-spin' : undefined} />
            </IconButton>
          </div>
        }
      />

      {undoConfirm.dialog}
      {lastUndo && (
        <div
          role="status"
          data-testid="store-undo-bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-accent-line bg-accent-soft px-4 py-3"
        >
          <p className="text-[14px] text-text">
            Last action: <strong className="font-semibold capitalize">{lastUndo.action}</strong>{' '}
            <span className="font-semibold">{lastUndo.item_title}</span>
          </p>
          <Button size="sm" variant="primary" disabled={undoBusy} onClick={() => void doUndo()}>
            <ArrowCounterClockwise size={15} aria-hidden="true" />
            {undoBusy ? 'Undoing…' : 'Undo'}
          </Button>
        </div>
      )}

      {catalog?.stale && (
        <div
          role="status"
          data-testid="store-stale-banner"
          className="flex items-start gap-2.5 rounded-panel border border-warn/30 bg-warn-soft px-4 py-3 text-[13.5px] text-text"
        >
          <Warning size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
          <div>
            <p className="font-semibold">This catalog snapshot is older than 7 days.</p>
            <p className="text-text-2">
              Installed themes, alerts, and plugins continue working normally.
            </p>
          </div>
        </div>
      )}

      {catalog && ((route.creator && !selectedCreator) || (route.item && !selectedItem)) && (
        <p role="status" className="mb-3 text-[14.5px] text-text-2">
          {route.creator && !selectedCreator
            ? 'That creator isn’t in the Store.'
            : 'That item isn’t in the Store (it may have been removed).'}{' '}
          <a
            className="font-semibold text-accent-text hover:underline"
            href={href({ name: 'store' })}
          >
            Back to the Store
          </a>
        </p>
      )}

      {selectedCreator && catalog ? (
        <CreatorPage
          creator={selectedCreator}
          items={communityItems}
          perfMap={perfCache}
          busyId={busyId}
          onSelectItem={(id) => go({ name: 'store', item: id })}
          onInstall={(id) => void doInstall(id)}
          onUpdate={(id) => void doUpdate(id)}
          onUninstall={(id) => void doUninstall(id)}
        />
      ) : (
        <>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
            <aside
              aria-label="Store filters"
              className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--fc-top,56px)+16px)] lg:w-[190px] min-[1400px]:w-[214px]"
            >
              <div role="group" aria-label="Store categories" className="flex flex-col gap-0.5">
                <span className="px-2.5 pb-1 text-[13px] font-semibold tracking-wide text-text-3 uppercase">
                  Categories
                </span>
                <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:pb-0">
                  {CATEGORY_TABS.map((t) => {
                    const n =
                      t.id === 'installed'
                        ? installedFallback.length
                        : t.id === 'saved'
                          ? communityItems.filter((i) => saved.has(i.id)).length
                          : counts[t.id]
                    const active = filter === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFilter(t.id)}
                        className={cx(
                          'fc-press flex h-9 shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-control px-2.5 text-left text-[14px] font-semibold focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                          'max-lg:rounded-full max-lg:border max-lg:px-3',
                          active
                            ? 'fc-picked max-lg:border-transparent'
                            : 'text-text-2 hover:bg-surface-2 hover:text-text max-lg:border-line',
                        )}
                      >
                        <span>{t.label}</span>
                        {n !== undefined && (
                          <span className="font-mono text-[12.5px] font-medium opacity-80">
                            {n}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
              <fieldset className="flex flex-col gap-1">
                <legend className="px-2.5 pb-1 text-[13px] font-semibold tracking-wide text-text-3 uppercase">
                  Trust
                </legend>
                <label className="flex min-h-8 cursor-pointer items-center gap-2 px-2.5 text-[14px] text-text-2">
                  <input
                    type="checkbox"
                    checked={trust.data}
                    onChange={(e) => setTrust({ ...trust, data: e.target.checked })}
                    className="size-4 accent-[var(--fc-accent)]"
                  />
                  Pure data
                </label>
                <label className="flex min-h-8 cursor-pointer items-center gap-2 px-2.5 text-[14px] text-text-2">
                  <input
                    type="checkbox"
                    checked={trust.sandbox}
                    onChange={(e) => setTrust({ ...trust, sandbox: e.target.checked })}
                    className="size-4 accent-[var(--fc-accent)]"
                  />
                  Sandboxed
                </label>
              </fieldset>
              <p className="hidden rounded-control border border-line bg-surface-2 p-2.5 text-[13.5px] text-text-2 lg:block">
                <strong className="font-semibold text-text">
                  {installedFallback.length} installed
                </strong>
                <br />
                Verified on this PC. Works offline.{' '}
                <InfoTip label="About verification">
                  Every package has a fingerprint that is checked on this PC before it is used, so
                  what you install is what the creator published.
                </InfoTip>
              </p>
            </aside>
            <div className="min-w-0 flex-1 space-y-5">
              {catalogError ? (
                catalogNotPublished(catalogError) ? (
                  <CatalogNotPublished onCheck={() => void loadAll(true)} />
                ) : (
                  <LoadError error={catalogError} onRetry={() => void loadAll(true)} />
                )
              ) : bundledNotPublished ? (
                <CatalogNotPublished onCheck={() => void loadAll(true)} />
              ) : offlineBundled ? (
                <div
                  role="status"
                  data-testid="store-offline-banner"
                  className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-line bg-surface-2 px-4 py-4"
                >
                  <div className="min-w-0 flex-1 sm:min-w-[240px]">
                    <p className="text-[15px] font-semibold text-text">
                      The Community Store can’t be reached right now
                    </p>
                    <p className="mt-1 text-[14px] text-text-2">
                      Connect to the internet and try again to browse community packs. What you
                      already have continues working.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={href({ name: 'designs' })}
                      className="fc-press inline-flex h-8 items-center rounded-control border border-line-strong bg-surface-3 px-3 text-[14.5px] font-semibold text-text hover:border-text-3"
                    >
                      Browse built-in designs
                    </a>
                    <Button
                      size="sm"
                      variant="secondary"
                      busy={refreshing}
                      onClick={() => void loadAll(true)}
                    >
                      <ArrowClockwise size={15} aria-hidden="true" />
                      Try again
                    </Button>
                  </div>
                </div>
              ) : cachedFallback ? (
                <div
                  role="status"
                  data-testid="store-cached-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface-2 px-4 py-3"
                >
                  <p className="min-w-0 flex-1 text-[14px] text-text-2">
                    {catalogRefreshError
                      ? 'Couldn’t reach the Store. Showing your saved catalog. Installed items keep working.'
                      : 'Showing your saved Store catalog.'}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    busy={refreshing}
                    onClick={() => void loadAll(true)}
                  >
                    <ArrowClockwise size={14} aria-hidden="true" />
                    Try again
                  </Button>
                </div>
              ) : null}

              {pulledItems.length > 0 && (
                <div
                  role="status"
                  data-testid="store-pulled-banner"
                  className="flex flex-col gap-2.5 rounded-panel border border-warn/35 bg-warn-soft px-4 py-3 text-[14px] text-text"
                >
                  <div className="flex items-start gap-2.5">
                    <Warning
                      size={18}
                      weight="fill"
                      className="mt-0.5 shrink-0 text-warn"
                      aria-hidden="true"
                    />
                    <p className="font-semibold">
                      {pulledItems.length === 1
                        ? '1 installed package was removed from the Store'
                        : `${pulledItems.length} installed packages were removed from the Store`}
                    </p>
                  </div>
                  <ul className="space-y-2 pl-6">
                    {pulledItems.map(({ rec, reason }) => (
                      <li
                        key={rec.item_id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-text">{rec.title}</span>
                          <span className="text-text-2">: {reason}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="danger"
                          busy={busyId === rec.item_id}
                          aria-label={`Uninstall ${rec.title}`}
                          onClick={() => void doUninstall(rec.item_id)}
                        >
                          <Trash size={14} aria-hidden="true" />
                          Uninstall
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {loading ? (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4 max-sm:grid-cols-1">
                  {[1, 2, 3, 4].map((k) => (
                    <div
                      key={k}
                      className="rounded-panel border border-line bg-surface-1 p-4 space-y-3"
                    >
                      <Skeleton className="aspect-video w-full" />
                      <Skeleton className="h-5 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                  ))}
                </div>
              ) : (
                catalog &&
                filter !== 'installed' &&
                (communityItems.length > 0 ? (
                  <>
                    {filteredItems.length === 0 ? (
                      <EmptyState
                        title={
                          noneSaved ? 'No saved packs yet' : 'No store items match that search'
                        }
                        action={
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setFilter('all')
                              setSearch('')
                              setTrust({ data: true, sandbox: true })
                            }}
                          >
                            Reset filters
                          </Button>
                        }
                      >
                        {noneSaved
                          ? 'Tap the heart in a pack’s window to keep it here.'
                          : 'Try clearing the category filter or search box.'}
                      </EmptyState>
                    ) : (
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4 max-sm:grid-cols-1">
                        {filteredItems.map((item) => (
                          <StoreItemCard
                            key={item.id}
                            item={item}
                            creator={creatorsById.get(item.creator_id)}
                            perf={perfCache.get(item.id) ?? estimateItemPerf(item)}
                            busy={busyId === item.id}
                            onOpen={() => go({ name: 'store', item: item.id })}
                            onCreator={(cid) => go({ name: 'store', creator: cid })}
                            onInstall={() => void doInstall(item.id)}
                            onUpdate={() => void doUpdate(item.id)}
                            onUninstall={() => void doUninstall(item.id)}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : emptyCloudCatalog ? (
                  <EmptyState
                    title="No community packages yet"
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        busy={refreshing}
                        onClick={() => void loadAll(true)}
                      >
                        <ArrowClockwise size={15} aria-hidden="true" />
                        Refresh
                      </Button>
                    }
                  >
                    Signed themes, alerts, widgets and plugins appear here when published.
                  </EmptyState>
                ) : null)
              )}

              {/* Always shown when Installed tab active OR when catalog fails so installed packages keep working */}
              {(filter === 'installed' || !!catalogError || installedFallback.length > 0) && (
                <Panel
                  id="store-installed-panel"
                  title={`Installed from Store (${installedShown.length === installedFallback.length ? installedFallback.length : `${installedShown.length} of ${installedFallback.length}`})`}
                  description="Verified on this PC. Keeps working even when the catalog is unavailable."
                  icon={<Package weight="fill" />}
                >
                  {installedFallback.length === 0 ? (
                    <p className="text-[14px] text-text-3">
                      No Community Store items installed yet.
                    </p>
                  ) : installedShown.length === 0 ? (
                    <p role="status" className="break-words text-[14px] text-text-3">
                      No installed items match “{search.trim()}”. Clear the search to see them all.
                    </p>
                  ) : (
                    <ul ref={installedListRef} className="divide-y divide-line">
                      {installedShown.map((rec) => {
                        const pulledReason = storeInstalledPulledReason(rec)
                        return (
                          <li
                            key={rec.item_id}
                            data-testid={`installed-row-${rec.item_id}`}
                            className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-text">{rec.title}</span>
                                <Badge tone="neutral">v{rec.version}</Badge>
                                <Badge tone="neutral">{rec.format}</Badge>
                                {pulledReason !== null && (
                                  <Badge tone="warn">Removed from Store</Badge>
                                )}
                                {pulledReason === null &&
                                  rec.update_available &&
                                  rec.latest_version && (
                                    <Badge tone="accent">v{rec.latest_version} available</Badge>
                                  )}
                              </div>
                              <p className="text-[13px] text-text-3">
                                By {rec.creator_name} · Verified on this PC{' '}
                                <InfoTip label={`About the fingerprint of ${rec.title}`}>
                                  Fingerprint {rec.package_sha256.slice(0, 12)}…
                                </InfoTip>
                              </p>
                              {pulledReason !== null && (
                                <p className="mt-1 flex items-start gap-1.5 text-[13.5px] font-medium text-warn">
                                  <Warning
                                    size={14}
                                    weight="fill"
                                    className="mt-0.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    Removed from Store: {pulledReason}. Existing scenes stay
                                    untouched.
                                  </span>
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {pulledReason === null &&
                                rec.update_available &&
                                !catalogError &&
                                (() => {
                                  const needsApp = storeNeedsAppText(
                                    communityItems.find((i) => i.id === rec.item_id) ?? {
                                      needs_newer_app: false,
                                      min_app_version: null,
                                    },
                                  )
                                  return needsApp ? (
                                    <Button size="sm" variant="secondary" disabled>
                                      {needsApp}
                                    </Button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      disabled={busyId === rec.item_id}
                                      onClick={() => void doUpdate(rec.item_id)}
                                    >
                                      Update
                                    </Button>
                                  )
                                })()}
                              <Button
                                size="sm"
                                variant={pulledReason !== null ? 'danger' : 'ghost'}
                                disabled={busyId === rec.item_id}
                                onClick={() => void doUninstall(rec.item_id)}
                              >
                                <Trash size={14} aria-hidden="true" />
                                Uninstall
                              </Button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </Panel>
              )}
            </div>
          </div>
        </>
      )}

      {/* Pack window */}
      {selectedItem && catalog && (
        <StoreDetailModal
          item={selectedItem}
          items={communityItems}
          creator={creatorsById.get(selectedItem.creator_id)}
          perf={selectedItemPerf}
          busy={busyId === selectedItem.id}
          saved={saved.has(selectedItem.id)}
          onToggleSaved={() => setSaved((cur) => toggleSaved(cur, selectedItem.id))}
          onCopyLink={() => void copyStoreInstallLink(selectedItem.id)}
          onInstall={() => void doInstall(selectedItem.id)}
          onUpdate={() => void doUpdate(selectedItem.id)}
          onUninstall={() => void doUninstall(selectedItem.id)}
          onOpenItem={(id) => go({ name: 'store', item: id })}
          onOpenCreator={() => go({ name: 'store', creator: selectedItem.creator_id })}
          onClose={() => go({ name: 'store' })}
        />
      )}

      {/* ferrocast:// Confirmation Dialog — ALWAYS asks first */}
      {linkDialogOpen && (
        <Dialog
          open
          onClose={() => {
            closeLinkDialog()
            if (route.install) go({ name: 'store' })
          }}
          title="Open ferrocast:// install link"
          size="md"
        >
          <div className="space-y-4" data-testid="ferrocast-link-dialog">
            <p className="text-[14px] text-text-2">
              Ferrocast links always ask for your confirmation before downloading or installing
              anything.
            </p>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!linkBusy && linkInput.trim()) void resolveAndAsk(linkInput.trim())
              }}
            >
              <Input
                value={linkInput}
                onChange={(e) => {
                  // An edit makes the lookup in flight, and what it found, no longer about this text.
                  links.current.invalidate()
                  setLinkInput(e.target.value)
                  setLinkPreview(null)
                  setLinkError(null)
                  setLinkBusy(false)
                }}
                aria-label="Ferrocast install URI"
                placeholder={
                  catalog?.items[0]?.id
                    ? `ferrocast://store/install/${catalog.items[0].id}`
                    : 'ferrocast://store/install/pixel-pier'
                }
                className="font-mono text-[13px]"
              />
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                disabled={linkBusy || !linkInput.trim()}
              >
                Inspect
              </Button>
            </form>

            {linkError && (
              <p className="text-[13.5px] font-medium text-danger" role="alert">
                {linkError}
              </p>
            )}

            {linkPreview && (
              <div className="rounded-control border border-accent-line bg-surface-2 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[17px] font-extrabold text-text">
                      {linkPreview.action === 'view' ? '' : 'Install '}“{linkPreview.item.title}”
                      {linkPreview.action === 'view' ? '' : '?'}
                    </h3>
                    <p className="text-[13px] text-text-3">
                      By {linkPreview.creator.name} ({linkPreview.creator.handle}) · v
                      {linkPreview.item.version}
                    </p>
                  </div>
                  <span className="shrink-0">
                    <PerfPill perf={estimateItemPerf(linkPreview.item)} />
                  </span>
                </div>
                <ul className="space-y-1 text-[13px] text-text-2">
                  {linkPreview.safety_notes.map((n, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <Check size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
                      <span>{n}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      closeLinkDialog()
                      if (route.install) go({ name: 'store' })
                    }}
                  >
                    Cancel
                  </Button>
                  {linkPreview.action === 'view' ? (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const { id, core } = linkPreview.item
                        closeLinkDialog()
                        if (core) go({ name: 'designs' })
                        else go({ name: 'store', item: id })
                      }}
                    >
                      {linkPreview.item.core ? 'Open in Designs' : 'View details'}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={
                        busyId === linkPreview.item.id ||
                        !!linkPreview.item.core ||
                        !!linkPreview.installed ||
                        !!storeNeedsAppText(linkPreview.item)
                      }
                      onClick={() => void doInstall(linkPreview.item.id)}
                    >
                      {linkPreview.item.core
                        ? 'Already built into Ferrocast'
                        : linkPreview.installed
                          ? `Already installed (v${linkPreview.installed.version})`
                          : (storeNeedsAppText(linkPreview.item) ??
                            (busyId === linkPreview.item.id ? 'Installing…' : 'Confirm & Install'))}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </Dialog>
      )}
    </div>
  )
}
