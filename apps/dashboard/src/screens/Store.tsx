// The Store: the online packs, the built-in designs and your own, one screen. "All designs" has the
// kind chips and a search; "My designs" has Edit and a way to make a new one. A card opens that
// item's own page (`#/store/<id>`) with the picture gallery or live preview, what it is, its scenes
// and the actions. Install, update and uninstall keep their one-click Undo, ferrocast:// links
// always ask first, and render performance is measured locally on this PC.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowSquareOut,
  Check,
  Copy,
  DownloadSimple,
  FileArrowUp,
  LinkSimple,
  MagnifyingGlass,
  MonitorPlay,
  Package,
  Plus,
  ShieldCheck,
  Star,
  Storefront,
  Trash,
} from '@phosphor-icons/react'
import {
  errorSentence,
  newAlertDesign,
  parseFerrocastStoreLink,
  safeCreatorLinkUrl,
  storeNeedsAppText,
  type Design,
  type StoreCreator,
  type StoreItem,
  type StoreLinkPreview,
  type StoreUndoSummary,
  type ThemeDesign,
  storeApi,
} from '@ferrocast/api'
import { Badge, Button, Dialog, IconButton, Input, Skeleton, cx, toast } from '@ferrocast/ui'
import { LoadError, PageHeader, Panel } from '../components/Panel'
import { type MenuItem } from '../components/Menu'
import { EntryCard } from '../components/store/EntryCard'
import { PerfPill } from '../components/store/badges'
import { ItemPage } from '../components/store/ItemPage'
import { AllDesigns, MyDesigns, type BrowseCtx } from '../components/store/StoreBrowse'
import { useStoreUndoConfirm } from '../components/design/store-undo'
import { AssetPackDialog } from '../components/design/AssetPackDialog'
import { MakeItYoursDialog } from '../components/design/theme-obs'
import {
  FindInObsDialog,
  ImportDesignDialog,
  UseDialog,
  useExport,
} from '../components/design/dialogs'
import { externalLink } from '../lib/external'
import { useAction, useClient, useResource } from '../lib/hooks'
import { useWidePage } from '../lib/wide'
import { go, href, type Route } from '../lib/router'
import { isCloud } from '../lib/boot'
import { useLive } from '../lib/store'
import { latestOnly } from '../lib/store-state'
import { rememberPrevAlert } from '../lib/store-undo'
import { buildLibrary, actionOf, findEntry, type LibraryEntry } from '../lib/store-catalog'
import { useStoreData } from '../lib/store-data'
import { estimateItemPerf, measureItemLocally, type LocalPerfReport } from '../lib/store-perf'

/** Creator profile view (`#/store/creator/<id>`): safe external links, stats, and all its items. */
function CreatorPage({
  creator,
  entries,
  ctx,
}: {
  creator: StoreCreator
  entries: LibraryEntry[]
  ctx: BrowseCtx
}) {
  const totalInstalls = entries.reduce((acc, e) => acc + (e.store?.stats.installs ?? 0), 0)
  const avgRating =
    entries.length > 0
      ? (
          entries.reduce((acc, e) => acc + (e.store?.stats.rating_avg ?? 0), 0) / entries.length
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
          Back to Store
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
            <span className="tabular-nums">{entries.length} packages</span>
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

      <ul
        aria-label={`Packages by ${creator.name}`}
        className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5"
      >
        {entries.map((e) => (
          <li key={e.key} className="min-w-0">
            <EntryCard
              entry={e}
              creator={creator}
              perf={ctx.perfFor(e)}
              busy={!!e.store && ctx.busyId === e.store.id}
              playing={ctx.playing === e.key}
              onPlay={(on) => ctx.setPlaying(e.key, on)}
              onPrimary={() => ctx.onPrimary(e)}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

const IMPORTS = [
  {
    key: 'file',
    icon: FileArrowUp,
    title: 'Design file',
    text: 'Import a .ferrodesign someone shared',
  },
  {
    key: 'se',
    icon: DownloadSimple,
    title: 'StreamElements',
    text: 'Bring your commands, points and tips across',
  },
  {
    key: 'pack',
    icon: Package,
    title: 'Asset pack',
    text: 'Drop a zip of PNG, WebM and MP3 files',
  },
  {
    key: 'obs',
    icon: MonitorPlay,
    title: 'Find in OBS',
    text: 'Spot old widgets and swap them for Ferrocast',
  },
] as const

export function Store({ route }: { route: Extract<Route, { name: 'store' }> }) {
  // A catalog and its grid use the whole window.
  useWidePage()
  const client = useClient()
  const api = useMemo(() => storeApi(client), [client])
  const { run } = useAction()
  const conn = useLive((s) => s.conn)
  const cloud = isCloud(conn)
  // The Store's packs are the PC's own: cloud mode and a phone show the designs without them.
  const canStore = !cloud && conn?.remote === undefined
  const list = useResource((c) => c.designs())
  const active = useResource((c) => c.activeAlertDesign())
  const data = useStoreData(list.reload, canStore)
  const { exportDesign } = useExport()

  const [search, setSearch] = useState('')
  const [using, setUsing] = useState<{
    design: Design
    scenes?: string[]
    layouts?: ThemeDesign[]
  } | null>(null)
  const [styling, setStyling] = useState<ThemeDesign | null>(null)
  const [deleting, setDeleting] = useState<Design | null>(null)
  const [dialog, setDialog] = useState<'file' | 'pack' | 'obs' | null>(null)
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const [perfCache, setPerfCache] = useState<Map<string, LocalPerfReport>>(() => new Map())
  // A "Re-measure" the person asked for outlives the background batch that measured the same item.
  const [manualPerf, setManualPerf] = useState<Map<string, LocalPerfReport>>(() => new Map())

  // Deep link dialog state (`ferrocast://...` always asks before installing).
  const [linkDialogOpen, setLinkDialogOpen] = useState(false)
  const [linkInput, setLinkInput] = useState('ferrocast://store/install/aurora-pulse')
  const [linkPreview, setLinkPreview] = useState<StoreLinkPreview | null>(null)
  const [linkError, setLinkError] = useState<string | null>(null)
  const [linkBusy, setLinkBusy] = useState(false)
  // A link result that arrives late must not replace the link on screen now.
  const links = useRef(latestOnly())

  const designs = list.data
  const all = useMemo(
    () => buildLibrary({ designs: designs ?? [], items: data.items, installed: data.installed }),
    [designs, data.items, data.installed],
  )
  const mineCount = useMemo(() => all.filter((e) => e.source === 'mine').length, [all])
  const catalogCount = all.length - mineCount

  // Measure each catalog item on this machine, a few at a time so a long catalog can't freeze
  // the page (cards show the quick estimate until their turn).
  useEffect(() => {
    if (data.items.length === 0) return
    let cancelled = false
    const next = new Map<string, LocalPerfReport>()
    const items = data.items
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
  }, [data.items])

  const perfFor = (e: LibraryEntry): LocalPerfReport | null =>
    e.store
      ? (manualPerf.get(e.store.id) ?? perfCache.get(e.store.id) ?? estimateItemPerf(e.store))
      : null

  /** Closes the link dialog and makes any lookup still in flight stale. */
  const closeLinkDialog = useCallback(() => {
    links.current.invalidate()
    setLinkDialogOpen(false)
    setLinkPreview(null)
    setLinkError(null)
    setLinkBusy(false)
  }, [])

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
    if (route.install) void resolveAndAsk(route.install)
  }, [route.install, resolveAndAsk])

  /** An install confirmed in the link dialog: the dialog closes only if it is still the one on
   *  screen (a link opened meanwhile is a different dialog and stays). */
  const installFromLink = async (item: StoreItem) => {
    const dialogGen = links.current.current()
    const res = await data.install(item)
    if (res && links.current.isCurrent(dialogGen)) closeLinkDialog()
  }

  // An Undo of an install that would also take overlays or the alert asks first.
  const undoConfirm = useStoreUndoConfirm(data.undo)
  const askUndo = (u: StoreUndoSummary) =>
    void undoConfirm.ask(u, data.installed.find((r) => r.item_id === u.item_id) ?? null)

  // ----------------------------------------------------------------- using a design
  const playAlert = (d: Design) =>
    void run(
      'use',
      async () => {
        await rememberPrevAlert(client, d)
        return client.useDesign(d.id)
      },
      {
        success: `${d.name} now plays your alerts.${d.built_in ? ' It is a built-in, so it keeps the small Ferrocast mark.' : ''}`,
      },
    ).then((r) => r && active.set({ design_id: r.alert_design }))

  /** `scenes`: only these screens ("Use just this screen"). */
  const startUse = (e: LibraryEntry, scenes?: string[]) => {
    const d = e.design
    if (!d || !e.local) return
    if (d.kind === 'alert') return playAlert(e.localDesigns[0] ?? d)
    if (d.kind !== 'theme') return setUsing({ design: e.localDesigns[0] ?? d })
    if (scenes) return setUsing({ design: d, scenes })
    // A pack with a landscape and a vertical theme gives both, and the dialog lets the person pick.
    return setUsing(e.layouts.length > 1 ? { design: d, layouts: e.layouts } : { design: d })
  }

  const duplicate = (e: LibraryEntry) => {
    const d = e.localDesigns[0] ?? e.design
    if (!d) return
    void run('dup', () => client.duplicateDesign(d.id), {
      success: (c) => `${c.name} added to My designs, with no Ferrocast branding.`,
    }).then((c) => {
      if (c) go({ name: 'designer', id: c.id })
    })
  }

  const startScratch = () =>
    void run('new', () => client.createDesign(newAlertDesign('My alerts')), {
      success: 'A fresh alert design is ready to edit.',
    }).then((d) => {
      if (d) go({ name: 'designer', id: d.id })
    })

  const primary = (e: LibraryEntry) => {
    const action = actionOf(e)
    if (action !== 'use' && e.store && storeNeedsAppText(e.store)) return
    if (action === 'install' && e.store) return void data.install(e.store)
    if (action === 'update' && e.store) return void data.update(e.store)
    if (action === 'use') return startUse(e)
    go({ name: 'store', item: e.slug })
  }

  const setPlaying = (key: string, on: boolean) =>
    setPlayingKey((cur) => (on ? key : cur === key ? null : cur))
  const covered = !!using || !!styling || !!deleting || !!dialog || linkDialogOpen

  const menuFor = (e: LibraryEntry): MenuItem[] => {
    const d = e.design
    return [
      // Design files are made by the app on a PC (cloud mode has no export).
      ...(cloud || !d
        ? []
        : [
            {
              key: 'export',
              label: 'Export or share',
              icon: <DownloadSimple size={15} />,
              onSelect: () => exportDesign(d),
            },
          ]),
      { key: 'dup', label: 'Duplicate', icon: <Copy size={15} />, onSelect: () => duplicate(e) },
      ...(d
        ? [
            {
              key: 'del',
              label: 'Delete',
              icon: <Trash size={15} />,
              danger: true,
              onSelect: () => setDeleting(d),
            },
          ]
        : []),
    ]
  }

  const ctx: BrowseCtx = {
    data,
    creators: data.creators,
    perfFor,
    playing: covered ? null : playingKey,
    setPlaying,
    busyId: data.busyId,
    onPrimary: primary,
    onCreator: (id) => go({ name: 'store', creator: id }),
    menuFor,
    canStore,
    cloud,
    loading: !designs && !list.error,
    error: canStore ? data.error : null,
    onRetry: () => data.reload(true),
  }

  const makeItems: MenuItem[] = [
    {
      key: 'scratch',
      label: 'Start from scratch',
      description: 'A fresh alert design, ready to edit',
      icon: <Plus size={16} />,
      onSelect: startScratch,
    },
    {
      key: 'builtin',
      label: 'Start from a built-in design',
      description: 'Open one and press Duplicate & customise',
      icon: <Copy size={16} />,
      onSelect: () => go({ name: 'store', kind: 'builtin' }),
    },
  ]
  const importItems: MenuItem[] | null = cloud
    ? null
    : IMPORTS.map((x) => ({
        key: x.key,
        label: x.title,
        description: x.text,
        icon: <x.icon size={16} />,
        onSelect: () =>
          x.key === 'se' ? go({ name: 'import', source: 'streamelements' }) : setDialog(x.key),
      }))

  // ----------------------------------------------------------------- what is on screen
  const entry = route.item ? findEntry(all, route.item) : null
  const creator = route.creator ? (data.creators.get(route.creator) ?? null) : null
  // A failed designs request is an answer too: the page shows its error instead of a skeleton for good.
  const ready = (!!designs || !!list.error) && data.status !== 'loading'
  const onItem = !!route.item
  const onCreator = !!route.creator
  const view = route.view === 'mine' ? 'mine' : 'all'

  const tabClass = (on: boolean) =>
    cx(
      'fc-press -mb-px inline-flex h-11 items-center gap-2 border-b-2 px-3.5 text-[15px] font-semibold focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
      on
        ? 'border-accent text-text'
        : 'border-transparent text-text-2 hover:border-line-strong hover:text-text',
    )
  const count = (n: number) => (
    <span
      className={cx('font-mono text-[12.5px] font-medium text-text-3', !designs && 'invisible')}
    >
      {designs ? n : 0}
    </span>
  )
  const tabs = (
    <nav aria-label="Store views" className="flex gap-1 border-b border-line">
      <a
        href={href({ name: 'store' })}
        aria-current={view === 'all' ? 'page' : undefined}
        className={tabClass(view === 'all')}
      >
        All designs
        {count(catalogCount)}
      </a>
      <a
        href={href({ name: 'store', view: 'mine' })}
        aria-current={view === 'mine' ? 'page' : undefined}
        className={tabClass(view === 'mine')}
      >
        My designs
        {count(mineCount)}
      </a>
    </nav>
  )

  const searchLabel = view === 'mine' ? 'Search my designs' : 'Search designs'

  return (
    <div className="space-y-5" data-testid="store-screen">
      {!onItem && !onCreator && (
        <PageHeader
          title="Store"
          description="Free packs, the built-in designs and the ones you make, in one place. Zero telemetry sent."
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
                  placeholder={searchLabel}
                  aria-label={searchLabel}
                  className="h-9 pl-9"
                />
              </div>
              {canStore && (
                <>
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
                    disabled={data.status === 'loading'}
                    onClick={() => data.reload(true)}
                  >
                    <ArrowClockwise
                      size={16}
                      className={data.status === 'loading' ? 'animate-spin' : undefined}
                    />
                  </IconButton>
                </>
              )}
            </div>
          }
        />
      )}

      {undoConfirm.dialog}
      {data.lastUndo && (
        <div
          role="status"
          data-testid="store-undo-bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-accent-line bg-accent-soft px-4 py-3"
        >
          <p className="text-[14px] text-text">
            Last action:{' '}
            <strong className="font-semibold capitalize">{data.lastUndo.action}</strong>{' '}
            <span className="font-semibold">{data.lastUndo.item_title}</span>
          </p>
          <Button
            size="sm"
            variant="primary"
            disabled={data.busyId !== null}
            onClick={() => data.lastUndo && askUndo(data.lastUndo)}
          >
            <ArrowCounterClockwise size={15} aria-hidden="true" />
            {data.busyId !== null ? 'Undoing…' : 'Undo'}
          </Button>
        </div>
      )}

      {onItem ? (
        !ready ? (
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-9 w-64" />
            <Skeleton className="aspect-video w-full max-w-3xl" />
          </div>
        ) : entry ? (
          <ItemPage
            key={entry.key}
            entry={entry}
            creator={entry.creatorId ? data.creators.get(entry.creatorId) : undefined}
            perf={perfFor(entry)}
            busy={!!entry.store && data.busyId === entry.store.id}
            cloud={cloud}
            designs={designs ?? []}
            playingNow={entry.localDesigns.some((d) => d.id === active.data?.design_id)}
            onUse={(scenes) => startUse(entry, scenes)}
            onUseAlert={playAlert}
            onInstall={() => entry.store && void data.install(entry.store)}
            onUpdate={() => entry.store && void data.update(entry.store)}
            onUninstall={() => entry.store && void data.uninstall(entry.store)}
            onDuplicate={() => duplicate(entry)}
            onMakeYours={() => {
              const t = entry.design
              if (t?.kind === 'theme') setStyling(t)
            }}
            onDelete={() => entry.design && setDeleting(entry.design)}
            onExport={() => entry.design && exportDesign(entry.design)}
            onRemeasure={() => {
              if (!entry.store) return
              const report = measureItemLocally(entry.store, true)
              setManualPerf((prev) => new Map(prev).set(entry.store!.id, report))
              toast({
                tone: 'info',
                message: `Measured locally: ${report.score}/100 (${report.mountMs} ms)`,
              })
            }}
            onCopyLink={() => {
              const link = `ferrocast://store/install/${entry.slug}`
              const done = () => toast({ tone: 'info', message: `Copied ${link}` })
              const failed = () =>
                toast({
                  tone: 'error',
                  message: 'Could not copy the link.',
                  hint: `Select it on the page instead: ${link}`,
                })
              if (!navigator.clipboard?.writeText) return failed()
              navigator.clipboard.writeText(link).then(done, failed)
            }}
          />
        ) : list.error ? (
          <LoadError error={list.error} onRetry={list.reload} />
        ) : ctx.error ? (
          // The catalog could not be read, so an item that is not on this PC cannot be told from one
          // that was removed: say what failed instead of "not in the Store".
          <LoadError error={ctx.error} onRetry={ctx.onRetry} />
        ) : (
          <p role="status" className="text-[14.5px] text-text-2">
            That item isn’t in the Store (it may have been removed).{' '}
            <a
              className="font-semibold text-accent-text hover:underline"
              href={href({ name: 'store' })}
            >
              Back to the Store
            </a>
          </p>
        )
      ) : onCreator ? (
        !ready ? (
          <Skeleton className="h-40 w-full" />
        ) : creator ? (
          <CreatorPage
            creator={creator}
            entries={all.filter((e) => e.source === 'store' && e.creatorId === creator.id)}
            ctx={ctx}
          />
        ) : ctx.error ? (
          <LoadError error={ctx.error} onRetry={ctx.onRetry} />
        ) : (
          <p role="status" className="text-[14.5px] text-text-2">
            That creator isn’t in the Store.{' '}
            <a
              className="font-semibold text-accent-text hover:underline"
              href={href({ name: 'store' })}
            >
              Back to the Store
            </a>
          </p>
        )
      ) : (
        <>
          {tabs}
          {view === 'mine' ? (
            <MyDesigns
              entries={all}
              q={search}
              clearSearch={() => setSearch('')}
              ctx={ctx}
              makeItems={makeItems}
              importItems={importItems}
            />
          ) : (
            <AllDesigns
              // The chip starts where the address says; another address is a fresh set of chips.
              key={`${route.kind ?? 'all'}-${route.orientation ?? ''}`}
              entries={all}
              q={search}
              clearSearch={() => setSearch('')}
              initialChip={route.kind ?? 'all'}
              vertical={route.orientation === 'vertical'}
              ctx={ctx}
              installed={data.installed}
              onUpdate={(r) => void data.update(r)}
              onUninstall={(r) => void data.uninstall(r)}
            />
          )}
        </>
      )}

      {styling && (
        <MakeItYoursDialog
          design={styling}
          onClose={() => {
            setStyling(null)
            list.reload()
          }}
        />
      )}
      <UseDialog
        key={`use-${using?.design.id ?? 'none'}-${using?.scenes?.join(',') ?? 'all'}`}
        design={using?.design ?? null}
        {...(using?.scenes ? { initialScenes: using.scenes } : {})}
        {...(using?.layouts ? { layouts: using.layouts } : {})}
        onAlertApplied={(id) => active.set({ design_id: id })}
        onClose={() => setUsing(null)}
      />
      <ImportDesignDialog
        open={dialog === 'file'}
        onClose={() => setDialog(null)}
        onImported={(r) => {
          setDialog(null)
          list.set((prev) => [...(prev ?? []), ...r.designs])
          go({ name: 'store', view: 'mine' })
        }}
      />
      <AssetPackDialog
        open={dialog === 'pack'}
        onClose={() => setDialog(null)}
        onBuilt={(d) => {
          setDialog(null)
          go({ name: 'designer', id: d.id })
        }}
      />
      <FindInObsDialog open={dialog === 'obs'} onClose={() => setDialog(null)} />
      <Dialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        size="sm"
        title="Delete design?"
        description={
          deleting
            ? `${deleting.name} will be removed from My designs. Overlays made from it keep their layout.`
            : ''
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              icon={<Trash size={15} />}
              onClick={() => {
                const d = deleting
                setDeleting(null)
                if (d)
                  void run('del', () => client.deleteDesign(d.id).then(() => true), {
                    success: `Deleted ${d.name}.`,
                  }).then((ok) => {
                    if (!ok) return
                    list.set((prev) => (prev ?? []).filter((x) => x.id !== d.id))
                    // Only if the deleted item's page is still the one open (not one opened since).
                    if (location.hash === href({ name: 'store', item: d.id }))
                      go({ name: 'store', view: 'mine' })
                  })
              }}
            >
              Delete
            </Button>
          </>
        }
      />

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
            <div className="flex gap-2">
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
                placeholder="ferrocast://store/install/aurora-pulse"
                className="font-mono text-[13px]"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={linkBusy}
                onClick={() => void resolveAndAsk(linkInput.trim())}
              >
                Inspect
              </Button>
            </div>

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
                        const id = linkPreview.item.id
                        closeLinkDialog()
                        go({ name: 'store', item: id })
                      }}
                    >
                      View details
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={
                        data.busyId === linkPreview.item.id ||
                        !!linkPreview.installed ||
                        !!storeNeedsAppText(linkPreview.item)
                      }
                      onClick={() => void installFromLink(linkPreview.item)}
                    >
                      {linkPreview.installed
                        ? `Already installed (v${linkPreview.installed.version})`
                        : (storeNeedsAppText(linkPreview.item) ??
                          (data.busyId === linkPreview.item.id
                            ? 'Installing…'
                            : 'Confirm & Install'))}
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
