// The design gallery, in tabs like a store: Themes (a featured row of full theme bundles,
// then every theme), Alerts, Widgets, and My designs. Previews play the real thing on hover
// or tap; style chips, a motion menu and search narrow each tab. The Import menu brings
// designs in (a .ferrodesign, StreamElements, an asset pack, OBS).

import { useMemo, useRef, useState } from 'react'
import {
  ArrowClockwise,
  Check,
  Copy,
  DotsThree,
  DownloadSimple,
  FileArrowUp,
  MagnifyingGlass,
  MonitorPlay,
  Package,
  PaintBrushBroad,
  Plus,
  Trash,
  Warning,
} from '@phosphor-icons/react'
import {
  EVENT_KEYS,
  EVENT_LABEL,
  STYLE_LABEL,
  STYLE_TAGS,
  intoUser,
  newAlertDesign,
  previewAlert,
  storeApi,
  storeInstalledPulledReason,
  withSuggestedSounds,
  type AlertDesign,
  type Design,
  type DesignKind,
  type StoreInstalledItem,
  type ThemeDesign,
  type EventKey,
  type MotionTag,
  type StyleTag,
} from '@ferrocast/api'
import { DEFAULT_ALERT_ID } from '@ferrocast/designs/constants'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  Segmented,
  Skeleton,
  cx,
} from '@ferrocast/ui'
import { LoadError, PageHeader } from '../components/Panel'
import { Menu } from '../components/Menu'
import { DesignStage, type StageHandle } from '../components/design/DesignStage'
import { BrandChip } from '../components/design/brand-chip'
import { EVENT_ICON } from '../components/design/inspector'
import { ScenePreview, WidgetPreview } from '../components/design/previews'
import {
  FindInObsDialog,
  ImportDesignDialog,
  UseDialog,
  useExport,
} from '../components/design/dialogs'
import { AssetPackDialog } from '../components/design/AssetPackDialog'
import { ThemeCard, ThemeSheet, galleryTab, isTheme } from '../components/design/gallery'
import { ThemesLibrary } from '../components/design/ThemesLibrary'
import { MakeItYoursDialog } from '../components/design/theme-obs'
import { useAction, useClient, useResource } from '../lib/hooks'
import { rememberPrevAlert } from '../lib/store-undo'
import { go, href, type GalleryTab } from '../lib/router'
import type { PillId } from '../lib/themes-library'
import { isCloud } from '../lib/boot'
import { sparkyFirst } from '../lib/alert-order'
import { useLive } from '../lib/store'
import { useWidePage } from '../lib/wide'

const inTab = (t: GalleryTab, d: Design) => t === 'mine' || galleryTab(d) === t
const KIND_NAME: Record<DesignKind, string> = {
  alert: 'Alerts',
  theme: 'Theme',
  scene: 'Scene',
  widget: 'Widget',
}
const TABS: { id: GalleryTab; label: string }[] = [
  { id: 'themes', label: 'Themes' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'widgets', label: 'Widgets' },
  { id: 'mine', label: 'My designs' },
]
const MOTION_GROUPS: { value: '' | 'calm' | 'lively'; label: string; tags: MotionTag[] }[] = [
  { value: '', label: 'Any motion', tags: [] },
  { value: 'calm', label: 'Calm', tags: ['still', 'smooth'] },
  { value: 'lively', label: 'Lively', tags: ['lively', 'bouncy'] },
]

/** How a card relates to the alert that plays now: it is that design, or the copy made from it. */
export type InUse = 'self' | 'copy' | null

export function alertInUse(d: Design, live: Design | undefined): InUse {
  if (d.kind !== 'alert' || !live) return null
  if (live.id === d.id) return 'self'
  if (
    d.built_in &&
    !live.built_in &&
    (live.origin.source ? live.origin.source === d.id : live.origin.from === d.name)
  ) {
    return 'copy'
  }
  return null
}

function Tile({
  design,
  ev,
  inUse,
  pulled,
  onUse,
  onDuplicate,
  onDelete,
}: {
  design: Design
  ev: EventKey
  inUse: InUse
  pulled?: { reason: string; busy?: boolean; onUninstall: () => void } | undefined
  onUse: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const stage = useRef<StageHandle>(null)
  const [hover, setHover] = useState(false)
  const { exportDesign } = useExport()
  const cloud = isCloud(useLive((s) => s.conn))
  const alert = useMemo(
    () =>
      design.kind === 'alert' ? previewAlert(design, ev, { id: `tile-${design.id}-${ev}` }) : null,
    [design, ev],
  )
  const titleId = `tile-${design.id}`
  const isAlert = design.kind === 'alert'
  // Alert cards: this design is the one in use (a copy being in use marks the copy, not this).
  const mine = isAlert && inUse === 'self'
  const moreItems = [
    // Design files are made by the app on a PC (cloud mode has no export).
    ...(cloud
      ? []
      : [
          {
            key: 'export',
            label: 'Export or share',
            icon: <DownloadSimple size={15} />,
            onSelect: () => exportDesign(design),
          },
        ]),
    { key: 'dup', label: 'Duplicate', icon: <Copy size={15} />, onSelect: onDuplicate },
    {
      key: 'del',
      label: 'Delete',
      icon: <Trash size={15} />,
      danger: true,
      onSelect: onDelete,
    },
  ]
  return (
    <article
      aria-labelledby={titleId}
      aria-current={inUse === 'self' ? 'true' : undefined}
      className={cx(
        'group relative flex flex-col overflow-hidden rounded-panel bg-surface-1 transition-[transform,border-color,box-shadow] duration-150 motion-reduce:transition-none',
        isAlert && !pulled
          ? // An alert card is one control (no buttons on it): a lift on hover and focus, and the
            // one in use wears a ring in the brand blue, a tick and "In use" under its name.
            cx(
              'cursor-pointer hover:-translate-y-0.5 focus-within:-translate-y-0.5 motion-reduce:hover:translate-y-0 motion-reduce:focus-within:translate-y-0',
              mine
                ? 'border-2 border-[var(--fc-brand-arc)] shadow-[0_8px_28px_-12px_color-mix(in_srgb,var(--fc-brand-arc)_55%,transparent)]'
                : 'border border-line hover:border-line-strong focus-within:border-line-strong hover:shadow-2 focus-within:shadow-2',
            )
          : cx(
              'border focus-within:shadow-2 hover:shadow-2',
              // The one in use is quiet: a firmer edge and a label with a tick (never colour alone).
              inUse
                ? 'border-line-strong focus-within:border-text-3 hover:border-text-3'
                : 'border-line focus-within:border-line-strong hover:border-line-strong',
            ),
      )}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(false)}
    >
      {isAlert && !pulled && (
        // The card's one control: it covers the whole card, so a click anywhere on the card is
        // this button (the Menu and the name stay readable under it; the Menu sits above it). A
        // built-in opens the editor on its own copy (the character and its motion kept), my own
        // design opens as it is. Using it for the alerts is the editor's Apply. Its focus ring is
        // inside the card, which clips what is drawn outside it.
        <button
          type="button"
          onClick={design.built_in ? onDuplicate : () => go({ name: 'designer', id: design.id })}
          aria-label={`${design.built_in ? 'Customise' : 'Edit'} ${design.name}`}
          className="absolute inset-0 z-[1] cursor-pointer rounded-panel outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--fc-bg),inset_0_0_0_4px_var(--fc-accent-text)]"
        />
      )}
      <div className="relative">
        {design.kind === 'alert' ? (
          <DesignStage
            alert={alert}
            loop={hover}
            handle={stage}
            className="rounded-none border-0"
            label={`${design.name} preview`}
            still
          />
        ) : design.kind === 'widget' ? (
          <WidgetPreview design={design} lazy />
        ) : (
          <ScenePreview design={design} live={hover} lazy />
        )}
        {mine && (
          <span
            data-testid="in-use-tick"
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 right-2.5 z-10 grid size-7 place-items-center rounded-full bg-[var(--fc-brand-arc)] text-[#0f1820] shadow-[0_2px_6px_rgb(0_0_0/0.35)]"
          >
            <Check size={16} weight="bold" />
          </span>
        )}
        {inUse && !isAlert && (
          <span
            data-testid="in-use"
            className="pointer-events-none absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface-1/95 py-0.5 pr-2.5 pl-1.5 text-[13px] font-semibold text-text shadow-1"
          >
            <Check size={13} weight="bold" aria-hidden="true" className="text-ok" />
            {inUse === 'self' ? 'In use' : 'Your copy is in use'}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1 px-3.5 pt-3">
        <div className="flex items-center gap-2">
          <h3
            id={titleId}
            className="min-w-0 flex-1 truncate font-display text-[18px] font-extrabold tracking-tight"
            title={design.name}
          >
            {isAlert || pulled ? (
              design.name
            ) : (
              // The whole card is this link (it stretches over the picture); the buttons stay on top.
              // Its focus ring is inside the card: the card clips what is drawn outside it.
              <a
                href={href({ name: 'designer', id: design.id })}
                className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-panel focus-visible:after:shadow-[inset_0_0_0_2px_var(--fc-bg),inset_0_0_0_4px_var(--fc-accent-text)]"
              >
                {design.name}
              </a>
            )}
          </h3>
          {design.built_in ? (
            <BrandChip />
          ) : pulled ? (
            <Badge tone="warn">Removed</Badge>
          ) : (
            <Badge tone="accent">Mine</Badge>
          )}
          {isAlert && !design.built_in && !pulled && (
            // Export, duplicate and delete stay, above the card's click layer.
            <div className="relative z-10 -mr-1.5 shrink-0">
              <Menu
                label={`More for ${design.name}`}
                align="end"
                trigger={(p) => (
                  <IconButton {...p} size="sm" variant="ghost" label={`More for ${design.name}`}>
                    <DotsThree size={18} />
                  </IconButton>
                )}
                items={moreItems}
              />
            </div>
          )}
        </div>
        {pulled ? (
          <p className="mt-1 flex items-start gap-1.5 rounded-control border border-warn/35 bg-warn-soft px-2.5 py-2 text-[13.5px] leading-snug text-text">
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
            title={
              design.description ||
              (design.origin.from ? `From ${design.origin.from}.` : 'Your own design.')
            }
          >
            {design.kind !== 'alert' && (
              <span className="font-medium text-text-2">{KIND_NAME[design.kind]}. </span>
            )}
            {design.description ||
              (design.origin.from ? `From ${design.origin.from}.` : 'Your own design.')}
          </p>
        )}
      </div>
      {pulled ? (
        <div className="mt-auto flex gap-2 px-3.5 pt-2.5 pb-3.5">
          <Button
            size="sm"
            variant="danger"
            busy={!!pulled.busy}
            icon={<Trash size={14} aria-hidden="true" />}
            onClick={pulled.onUninstall}
            className="w-full"
          >
            Uninstall
          </Button>
        </div>
      ) : isAlert ? (
        <p
          data-testid="card-hint"
          className={cx(
            'm-0 mt-auto flex items-center gap-1.5 px-3.5 pt-2 pb-3.5 text-[14px]',
            mine ? 'font-semibold text-[var(--fc-accent-text)]' : 'text-text-3',
          )}
        >
          {mine ? (
            <>
              <Check size={14} weight="bold" aria-hidden="true" />
              In use
            </>
          ) : (
            // Shown on hover and focus; always on a touch screen (no hover there).
            <span className="opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100">
              Open editor
            </span>
          )}
        </p>
      ) : (
        <div className="mt-auto flex flex-wrap gap-2 px-3.5 pt-2.5 pb-3.5">
          {design.built_in ? (
            <div className="relative z-10 flex w-full flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={onUse} className="flex-1">
                Use
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<Copy size={14} />}
                onClick={onDuplicate}
                className="flex-[2]"
              >
                Duplicate & customise
              </Button>
            </div>
          ) : (
            <div className="relative z-10 flex w-full flex-wrap gap-2">
              <a
                href={href({ name: 'designer', id: design.id })}
                className="fc-press inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-surface-3 px-3 text-[14.5px] font-semibold text-text hover:border-text-3"
              >
                <PaintBrushBroad size={14} />
                Edit
              </a>
              <Button size="sm" variant="secondary" onClick={onUse} className="flex-1">
                Use
              </Button>
              <Menu
                label={`More for ${design.name}`}
                align="end"
                trigger={(p) => (
                  <IconButton
                    {...p}
                    size="sm"
                    variant="secondary"
                    label={`More for ${design.name}`}
                  >
                    <DotsThree size={18} />
                  </IconButton>
                )}
                items={moreItems}
              />
            </div>
          )}
        </div>
      )}
    </article>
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

export function Designs({
  tab,
  orientation,
}: {
  tab: GalleryTab
  /** `vertical` (from `#/designs?orientation=vertical`): the Themes tab opens on Vertical. */
  orientation?: 'vertical' | undefined
}) {
  // A work screen: the rail and the gallery use the whole window, not the page's 1400 px.
  useWidePage()
  const cloud = isCloud(useLive((s) => s.conn))
  const client = useClient()
  const { run, busy } = useAction()
  const list = useResource((c) => c.designs())
  const active = useResource((c) => c.activeAlertDesign())
  const storeInstalls = useResource(
    (c) =>
      Promise.resolve()
        .then(() => storeApi(c).installed())
        .catch(() => ({ installed: [], last_undo: null })),
    [],
    { enabled: tab === 'mine' },
  )
  const [ev, setEv] = useState<EventKey>('tip')
  const [style, setStyle] = useState<StyleTag | ''>('')
  const [motion, setMotion] = useState<'' | 'calm' | 'lively'>('')
  const [q, setQ] = useState('')
  const [using, setUsing] = useState<{
    design: Design
    scenes?: string[]
    layouts?: ThemeDesign[]
  } | null>(null)
  const [sheet, setSheet] = useState<Design | null>(null)
  const [deleting, setDeleting] = useState<Design | null>(null)
  const [dialog, setDialog] = useState<'file' | 'pack' | 'obs' | null>(null)
  const [styling, setStyling] = useState<ThemeDesign | null>(null)
  // The Themes tab counts what its library holds (Store, built-in and yours).
  const [libraryCount, setLibraryCount] = useState<number | null>(null)

  const all = list.data ?? []
  const built = all.filter((d) => d.built_in)
  const mine = all.filter((d) => !d.built_in)
  const pulledByDesign = useMemo(() => {
    const map = new Map<string, StoreInstalledItem>()
    if (tab !== 'mine') return map
    for (const rec of storeInstalls.data?.installed ?? []) {
      if (storeInstalledPulledReason(rec) === null) continue
      for (const did of rec.design_ids) map.set(did, rec)
    }
    return map
  }, [tab, storeInstalls.data])
  const uninstallPulled = (rec: StoreInstalledItem) => {
    void run(`uninstall:${rec.item_id}`, () => storeApi(client).uninstall(rec.item_id), {
      once: true,
      success: `${rec.title} uninstalled.`,
    }).then((res) => {
      if (res) {
        list.reload()
        storeInstalls.reload()
      }
    })
  }
  const source = (tab === 'mine' ? mine : built).filter((d) => inTab(tab, d))
  const count = (t: GalleryTab) =>
    t === 'themes' && libraryCount !== null
      ? libraryCount
      : (t === 'mine' ? mine : built).filter((d) => inTab(t, d)).length
  const motionTags = MOTION_GROUPS.find((m) => m.value === motion)?.tags ?? []
  const query = q.trim().toLowerCase()
  const matching = source.filter(
    (d) =>
      (!style || d.tags.style === style) &&
      (motionTags.length === 0 || motionTags.includes(d.tags.motion)) &&
      (!query ||
        `${d.name} ${d.description} ${STYLE_LABEL[d.tags.style]} ${KIND_NAME[d.kind]}`
          .toLowerCase()
          .includes(query)),
  )
  // Alerts: Sparky's first (Sparky peeks is the default), then Spark's, then the rest.
  const items = tab === 'alerts' ? sparkyFirst(matching) : matching
  const filtered = !!(style || motion || query)
  const stylesHere = STYLE_TAGS.filter((t) => source.some((d) => d.tags.style === t))
  const clear = () => {
    setStyle('')
    setMotion('')
    setQ('')
  }
  const syncDesigns = () => {
    void run(
      'sync',
      async () => {
        await storeApi(client).catalog(true)
        list.reload()
        return true
      },
      { once: true },
    )
  }
  // The design that plays the alerts now. A built-in is never made live itself once Apply has made
  // a copy of it, so its card also says when the copy made from it is the one in use.
  const live = all.find((d) => d.id === active.data?.design_id)
  const inUseOf = (d: Design): InUse => alertInUse(d, live)
  const applyDesign = (d: Design) => {
    if (d.kind !== 'alert') return setUsing({ design: d })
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
  }
  const duplicate = (d: Design) =>
    // `once`: the whole card is the button now, so a second click while the copy is made is easy.
    void run('dup', () => client.duplicateDesign(d.id), {
      once: true,
      success: (c) => `${c.name} added to My designs, with no Ferrocast branding.`,
    }).then((c) => {
      if (c) go({ name: 'designer', id: c.id })
    })
  const startScratch = () =>
    void run(
      'new',
      async () => {
        const alertList =
          list.data?.filter((d): d is AlertDesign => d.kind === 'alert') ??
          (await client.designs('alert').catch(() => [] as Design[]))
        const template =
          alertList.find(
            (d): d is AlertDesign => d.kind === 'alert' && d.built_in && d.id === DEFAULT_ALERT_ID,
          ) ??
          alertList.find((d): d is AlertDesign => d.kind === 'alert' && d.id === DEFAULT_ALERT_ID)
        const fresh = template
          ? withSuggestedSounds({
              ...intoUser(structuredClone(template), 'new', { type: 'scratch', from: null }, 0),
              name: 'My alerts',
              description: '',
            })
          : newAlertDesign('My alerts')
        return client.createDesign(fresh)
      },
      {
        success: 'A fresh alert design is ready to edit.',
      },
    ).then((d) => {
      if (d) go({ name: 'designer', id: d.id })
    })

  const sheetTheme = sheet && isTheme(sheet) ? sheet : null
  const sheetAlert = sheetTheme?.content.alert_design
    ? (all.find((d) => d.id === sheetTheme.content.alert_design) ?? null)
    : null
  const sheetPulled = sheetTheme ? pulledByDesign.get(sheetTheme.id) : undefined
  const sheetPulledReason = sheetPulled ? storeInstalledPulledReason(sheetPulled) : null
  const onSheetUseAlert = (a: Design) => {
    setSheet(null)
    applyDesign(a)
  }
  const searchLabel =
    tab === 'themes'
      ? 'Search themes'
      : tab === 'alerts'
        ? 'Search alerts'
        : tab === 'widgets'
          ? 'Search widgets'
          : 'Search my designs'
  const chip = (on: boolean) =>
    cx(
      'fc-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[14px] font-medium',
      on
        ? 'fc-picked border-transparent'
        : 'border-line text-text-2 hover:border-line-strong hover:text-text',
    )
  /** One row of the rail's lists: its name, and how many designs it holds. */
  const railRow = (on: boolean) =>
    cx(
      'fc-press flex h-9 w-full items-center justify-between gap-2 rounded-control px-2.5 text-left text-[14px] font-semibold',
      on ? 'fc-picked' : 'text-text-2 hover:bg-surface-2 hover:text-text',
    )

  return (
    <div>
      <PageHeader
        title="Designs"
        description="Themes, alerts and widgets that play the real thing. Use one as it is, or duplicate it to make it yours without Ferrocast branding."
        beside={
          <nav aria-label="Gallery" className="flex min-w-0 flex-wrap gap-1.5">
            {TABS.map((t) => (
              <a
                key={t.id}
                href={href({ name: 'designs', ...(t.id === 'themes' ? {} : { tab: t.id }) })}
                aria-current={tab === t.id ? 'page' : undefined}
                className={cx(
                  'fc-press inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[14.5px] font-semibold',
                  tab === t.id
                    ? 'fc-picked border-transparent'
                    : 'border-line text-text-2 hover:border-line-strong hover:text-text',
                )}
              >
                {t.label}
                {/* Not a "0" while the library is still loading: it would read as empty. */}
                <span
                  className={cx(
                    'font-mono text-[13px] font-medium opacity-80',
                    !list.data && 'invisible',
                  )}
                >
                  {list.data ? count(t.id) : 0}
                </span>
              </a>
            ))}
          </nav>
        }
        actions={
          <>
            {!cloud && (
              <Menu
                label="Import"
                align="end"
                trigger={(p) => (
                  <Button {...p} variant="secondary" icon={<DownloadSimple size={15} />}>
                    Import
                  </Button>
                )}
                items={IMPORTS.map((x) => ({
                  key: x.key,
                  label: x.title,
                  description: x.text,
                  icon: <x.icon size={16} />,
                  onSelect: () =>
                    x.key === 'se'
                      ? go({ name: 'import', source: 'streamelements' })
                      : setDialog(x.key),
                }))}
              />
            )}
            <Button variant="secondary" icon={<Plus size={15} />} onClick={startScratch}>
              Start from scratch
            </Button>
          </>
        }
      />
      {tab === 'themes' ? (
        <ThemesLibrary
          // The library starts where the route says; another route is a fresh library.
          key={orientation ?? 'all'}
          designs={list.data}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          onChanged={list.reload}
          onUse={(d, scenes, layouts) =>
            setUsing({
              design: d,
              ...(scenes ? { scenes } : {}),
              ...(layouts ? { layouts } : {}),
            })
          }
          onUseAlert={applyDesign}
          onDuplicate={duplicate}
          onCount={setLibraryCount}
          paused={!!using || !!dialog || !!deleting || !!styling}
          initialPill={(orientation === 'vertical' ? 'vertical' : 'all') satisfies PillId | 'all'}
        />
      ) : (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <aside
            aria-label="Filters"
            className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--fc-top,56px)+16px)] lg:w-[190px] min-[1400px]:w-[214px]"
          >
            <label className="relative block">
              <span className="sr-only">{searchLabel}</span>
              <MagnifyingGlass
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-icon"
                aria-hidden="true"
              />
              <Input
                type="search"
                data-keep-placeholder
                placeholder={searchLabel}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-9 pl-9"
              />
            </label>
            <div role="group" aria-label="Style" className="flex flex-col gap-0.5">
              <span className="px-2.5 pb-1 text-[13px] font-semibold tracking-wide text-text-3 uppercase">
                Style
              </span>
              {/* A list down the side; on a phone the same choices wrap as chips. */}
              <div className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
                <button
                  type="button"
                  aria-pressed={style === ''}
                  onClick={() => setStyle('')}
                  className={cx(chip(style === ''), 'lg:hidden')}
                >
                  All styles
                </button>
                <button
                  type="button"
                  aria-pressed={style === ''}
                  onClick={() => setStyle('')}
                  className={cx(railRow(style === ''), 'hidden lg:flex')}
                >
                  <span>All styles</span>
                  <span
                    className={cx(
                      'font-mono text-[12.5px] font-medium opacity-80',
                      !list.data && 'invisible',
                    )}
                  >
                    {source.length}
                  </span>
                </button>
                {stylesHere.map((t) => {
                  const n = source.filter((d) => d.tags.style === t).length
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={style === t}
                      onClick={() => setStyle(style === t ? '' : t)}
                      className={cx(
                        railRow(style === t),
                        'max-lg:h-8 max-lg:w-auto max-lg:rounded-full max-lg:border max-lg:px-3',
                        style !== t && 'max-lg:border-line',
                      )}
                    >
                      <span>{STYLE_LABEL[t]}</span>
                      <span className="font-mono text-[12.5px] font-medium opacity-80">{n}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="px-2.5 text-[13px] font-semibold tracking-wide text-text-3 uppercase">
                Motion
              </span>
              <Segmented
                label="Motion"
                size="sm"
                value={motion}
                onChange={setMotion}
                className="w-full [&>label]:flex-1 [&>label]:text-center"
                options={MOTION_GROUPS.map((m) => ({
                  value: m.value,
                  label: m.value === '' ? 'Any' : m.label,
                  title: m.label,
                }))}
              />
            </div>
            {(tab === 'alerts' || (tab === 'mine' && items.some((d) => d.kind === 'alert'))) && (
              <div className="flex flex-col gap-1.5">
                <span className="px-2.5 text-[13px] font-semibold tracking-wide text-text-3 uppercase">
                  Preview as
                </span>
                <div role="group" aria-label="Preview as" className="flex flex-wrap gap-1.5">
                  {EVENT_KEYS.filter(
                    (k) => !['resub', 'member', 'kicks', 'redeem'].includes(k),
                  ).map((k) => {
                    const I = EVENT_ICON[k]
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={ev === k}
                        onClick={() => setEv(k)}
                        className={chip(ev === k)}
                      >
                        <I size={14} />
                        {EVENT_LABEL[k]}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <p className="hidden rounded-control border border-line bg-surface-2 p-2.5 text-[13.5px] text-text-2 lg:block">
              Hover a card to play its live loop before you use it.
            </p>
          </aside>
          <div className="min-w-0 flex-1">
            {list.error ? (
              <LoadError error={list.error} onRetry={list.reload} />
            ) : list.loading && !list.data ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
                {Array.from({ length: 8 }, (_, i) => (
                  <Skeleton key={i} className="aspect-[4/3]" />
                ))}
              </div>
            ) : items.length === 0 ? (
              tab === 'mine' && mine.length === 0 ? (
                <EmptyState title="No designs of your own yet">
                  Duplicate a built-in, start from scratch, or import a design file or an asset
                  pack.
                </EmptyState>
              ) : source.length === 0 ? (
                <EmptyState
                  title={tab === 'widgets' ? 'No widgets synced yet' : 'No alert packs synced yet'}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      busy={busy === 'sync'}
                      icon={<ArrowClockwise size={14} aria-hidden="true" />}
                      onClick={syncDesigns}
                    >
                      Try again
                    </Button>
                  }
                >
                  {tab === 'widgets'
                    ? 'Connect to the internet so Ferrocast can fetch built-in widgets, or build one in My designs.'
                    : 'Connect to the internet so Ferrocast can fetch built-in alert packs, or start from scratch.'}
                </EmptyState>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-panel border border-dashed border-line-strong px-4 py-10 text-center">
                  <b className="text-base text-text">Nothing matches these filters</b>
                  {filtered && (
                    <Button size="sm" variant="secondary" onClick={clear}>
                      Clear filters
                    </Button>
                  )}
                </div>
              )
            ) : (
              <>
                <div
                  className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3"
                  aria-live="polite"
                >
                  {items.map((d) => {
                    const pulledRec = pulledByDesign.get(d.id)
                    const pulledReason = pulledRec ? storeInstalledPulledReason(pulledRec) : null
                    const pulled =
                      pulledRec && pulledReason !== null
                        ? {
                            reason: pulledReason,
                            busy: busy === `uninstall:${pulledRec.item_id}`,
                            onUninstall: () => uninstallPulled(pulledRec),
                          }
                        : undefined
                    return isTheme(d) ? (
                      <ThemeCard
                        key={d.id}
                        theme={d}
                        paused={!!sheet || !!using || !!dialog || !!deleting}
                        pulled={pulled}
                        onOpen={() => setSheet(d)}
                        onUse={() => setUsing({ design: d })}
                      />
                    ) : (
                      <Tile
                        key={d.id}
                        design={d}
                        ev={ev}
                        inUse={inUseOf(d)}
                        pulled={pulled}
                        onUse={() => applyDesign(d)}
                        onDuplicate={() => duplicate(d)}
                        onDelete={() => setDeleting(d)}
                      />
                    )
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <ThemeSheet
        key={`sheet-${sheetTheme?.id ?? 'none'}`}
        theme={sheetTheme}
        alertDesign={sheetAlert}
        onClose={() => setSheet(null)}
        onUse={(t) => {
          setSheet(null)
          setUsing({ design: t })
        }}
        {...(sheetPulled && sheetPulledReason !== null
          ? {
              warning: `Removed from the Store: ${sheetPulledReason}. Existing overlays stay untouched; uninstall when you’re ready.`,
              primary: {
                label: 'Uninstall',
                variant: 'danger' as const,
                busy: busy === `uninstall:${sheetPulled.item_id}`,
                onClick: () => {
                  setSheet(null)
                  uninstallPulled(sheetPulled)
                },
              },
            }
          : {
              onUseScreen: (t: ThemeDesign, key: string) => {
                setSheet(null)
                setUsing({ design: t, scenes: [key] })
              },
              onUseAlert: onSheetUseAlert,
              onDuplicate: (t: ThemeDesign) => {
                setSheet(null)
                duplicate(t)
              },
              onMakeYours: (t: ThemeDesign) => {
                setSheet(null)
                setStyling(t)
              },
            })}
      />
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
          go({ name: 'designs', tab: 'mine' })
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
                    if (ok) list.set((prev) => (prev ?? []).filter((x) => x.id !== d.id))
                  })
              }}
            >
              Delete
            </Button>
          </>
        }
      />
    </div>
  )
}
