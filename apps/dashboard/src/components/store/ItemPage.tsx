// One item's own page (`#/store/<id>`): a Store pack, a built-in design or one of yours. The
// picture gallery or the live preview, what it is, its scenes, and the actions in one row.

import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Copy,
  DownloadSimple,
  Lightning,
  LinkSimple,
  PaintBrushBroad,
  ShieldCheck,
  Star,
  Trash,
} from '@phosphor-icons/react'
import {
  MOTION_LABEL,
  SCENE_LABEL,
  STYLE_LABEL,
  previewAlert,
  storeNeedsAppText,
  type Design,
  type StoreCreator,
  type ThemeDesign,
} from '@ferrocast/api'
import { Badge, Button, buttonStyle, cx } from '@ferrocast/ui'
import { canWords } from '../plugins-settings'
import { DesignStage } from '../design/DesignStage'
import { ScenePreview, WidgetPreview } from '../design/previews'
import { href } from '../../lib/router'
import { actionOf, metaOf, type LibraryEntry } from '../../lib/store-catalog'
import type { LocalPerfReport } from '../../lib/store-perf'
import { KIND_LABEL, PerfPill, SafetyBadge, formatBytes } from './badges'
import { StoreDetailPreview, useStorePictures } from './StorePreviews'

/** Scenes in the order a show runs; unknown keys go last. */
const SHOW_ORDER = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending']
const rank = (k: string) => {
  const i = SHOW_ORDER.indexOf(k)
  return i === -1 ? SHOW_ORDER.length : i
}
const sceneLabel = (key: string, name: string) => SCENE_LABEL[key] ?? name

/** The word after "Use" on the page's main button. */
const USE_WORD: Record<string, string> = {
  theme: 'theme',
  alert: 'alert',
  widget: 'widget',
  overlay: 'overlay',
}

/** One thumbnail per scene. With `onPick` they are the tabs of the viewer above; without, a plain list. */
function SceneStrip({
  theme,
  views,
  current,
  onPick,
}: {
  theme: ThemeDesign
  views: { key: string; label: string }[]
  current?: string
  onPick?: (key: string) => void
}) {
  const body = (v: { key: string; label: string }) => (
    <>
      <span aria-hidden="true" className="block overflow-hidden rounded-[7px] bg-surface-3">
        {v.key === '__alert' ? (
          <span className="grid aspect-video place-items-center bg-[radial-gradient(circle_at_50%_40%,var(--color-accent-soft),var(--color-surface-3))] text-accent-text">
            <Lightning size={22} weight="fill" />
          </span>
        ) : (
          <ScenePreview design={theme} sceneKey={v.key} lazy />
        )}
      </span>
      <span className="truncate px-0.5 text-[13px] font-semibold text-text" title={v.label}>
        {v.label}
      </span>
    </>
  )
  const box = 'flex w-[124px] shrink-0 flex-col gap-1.5 rounded-[10px] border p-1.5 text-left'
  if (!onPick)
    return (
      <ul
        aria-label={`${theme.name} scenes`}
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
      >
        {views.map((v) => (
          <li key={v.key} className={cx(box, 'border-line')}>
            {body(v)}
          </li>
        ))}
      </ul>
    )
  return (
    <div
      role="tablist"
      aria-label={`${theme.name} scenes`}
      className="fc-focus-inset -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
    >
      {views.map((v) => (
        <button
          key={v.key}
          type="button"
          role="tab"
          aria-selected={current === v.key}
          onClick={() => onPick(v.key)}
          className={cx(
            'fc-press relative',
            box,
            current === v.key
              ? 'fc-picked border-transparent'
              : 'border-line hover:border-line-strong',
          )}
        >
          {body(v)}
          {/* A steady layer to press on: the picture under it swaps from a placeholder to the scene
              as it arrives, and a press on a node that is gone by release is no click. */}
          <span aria-hidden="true" className="absolute inset-0" />
        </button>
      ))}
    </div>
  )
}

/** The page's picture for a design: a theme's scenes and alert (pick one), an alert, a widget. */
function DesignViewer({
  entry,
  alertDesign,
  onUseScreen,
  onUseAlert,
}: {
  entry: LibraryEntry
  alertDesign: Design | null
  onUseScreen: (key: string) => void
  onUseAlert: (a: Design) => void
}) {
  const design = entry.design!
  const theme = design.kind === 'theme' ? design : null
  const [view, setView] = useState('')
  const alert = useMemo(() => {
    const d = design.kind === 'alert' ? design : alertDesign?.kind === 'alert' ? alertDesign : null
    return d
      ? previewAlert(d, design.kind === 'alert' ? 'tip' : 'sub', { id: `page-${d.id}` })
      : null
  }, [design, alertDesign])
  const scenes = theme ? [...theme.content.scenes].sort((a, b) => rank(a.key) - rank(b.key)) : []
  const current = view || scenes.find((s) => s.key === 'starting_soon')?.key || scenes[0]?.key || ''
  const views = [
    ...scenes.map((s) => ({ key: s.key, label: sceneLabel(s.key, s.name) })),
    ...(theme && alert ? [{ key: '__alert', label: 'Alerts' }] : []),
  ]
  const showingAlert = !theme || current === '__alert'
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-panel border border-line bg-surface-2">
        {design.kind === 'widget' ? (
          <WidgetPreview design={design} className="relative aspect-video w-full" />
        ) : showingAlert ? (
          <DesignStage alert={alert} loop autoplay label={`${entry.name} alert preview`} />
        ) : (
          <ScenePreview key={current} design={design} sceneKey={current} live />
        )}
      </div>
      {theme && (
        <>
          {entry.local && (current === '__alert' ? alertDesign : scenes.length > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13.5px] font-medium text-text-2">
                {current === '__alert'
                  ? 'Alert style preview'
                  : `Screen: ${views.find((v) => v.key === current)?.label ?? current}`}
              </span>
              {current === '__alert' && alertDesign ? (
                <Button size="sm" variant="secondary" onClick={() => onUseAlert(alertDesign)}>
                  Use just this alert style
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => onUseScreen(current)}>
                  Use just this screen
                </Button>
              )}
            </div>
          )}
          <SceneStrip theme={theme} views={views} current={current} onPick={setView} />
        </>
      )}
    </div>
  )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-text-3">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-text">{children}</dd>
    </div>
  )
}

export function ItemPage({
  entry,
  creator,
  perf,
  busy,
  cloud,
  designs,
  playingNow,
  onUse,
  onUseAlert,
  onInstall,
  onUpdate,
  onUninstall,
  onDuplicate,
  onMakeYours,
  onDelete,
  onExport,
  onRemeasure,
  onCopyLink,
}: {
  entry: LibraryEntry
  creator: StoreCreator | undefined
  perf: LocalPerfReport | null
  busy: boolean
  /** Cloud mode has no design files to export. */
  cloud: boolean
  designs: readonly Design[]
  /** One of its designs plays the alerts now. */
  playingNow: boolean
  onUse: (scenes?: string[]) => void
  onUseAlert: (a: Design) => void
  onInstall: () => void
  onUpdate: () => void
  onUninstall: () => void
  onDuplicate: () => void
  onMakeYours: () => void
  onDelete: () => void
  onExport: () => void
  onRemeasure: () => void
  onCopyLink: () => void
}) {
  const item = entry.store
  const design = entry.design
  const theme = design?.kind === 'theme' ? design : null
  const pictures = useStorePictures(item)
  const action = actionOf(entry)
  const needsApp = item && action !== 'use' && action !== 'view' ? storeNeedsAppText(item) : null
  const alertDesign =
    entry.local && theme?.content.alert_design
      ? (designs.find((d) => d.id === theme.content.alert_design) ?? null)
      : null
  // A Store pack shows its own pictures (a video theme's media is not on this PC before install);
  // anything else, and a pack with no picture, shows the design itself, scenes and all.
  const interactive = !!design && (!item || (pictures.length === 0 && !!theme))
  const word = USE_WORD[entry.kind] ?? 'design'
  const canCustomise = entry.local && !!design
  const back =
    entry.source === 'mine'
      ? { to: href({ name: 'store', view: 'mine' }), label: 'My designs' }
      : { to: href({ name: 'store' }), label: 'Store' }
  const sceneViews = theme
    ? [...theme.content.scenes]
        .sort((a, b) => rank(a.key) - rank(b.key))
        .map((s) => ({ key: s.key, label: sceneLabel(s.key, s.name) }))
    : []

  // The one row of actions: the quiet ones first, the main one last.
  const actions: ReactNode[] = []
  const quiet = 'w-full sm:w-auto'
  if (item && entry.installed) {
    actions.push(
      <Button
        key="uninstall"
        variant="ghost"
        icon={<Trash size={14} />}
        disabled={busy}
        onClick={onUninstall}
        className={quiet}
      >
        Uninstall
      </Button>,
    )
  }
  if (entry.source === 'mine') {
    actions.push(
      <Button
        key="delete"
        variant="danger-ghost"
        icon={<Trash size={14} />}
        onClick={onDelete}
        className={quiet}
      >
        Delete
      </Button>,
    )
    if (!cloud)
      actions.push(
        <Button key="export" variant="secondary" onClick={onExport} className={quiet}>
          Export or share
        </Button>,
      )
  }
  if (canCustomise && theme) {
    actions.push(
      <Button
        key="yours"
        variant="secondary"
        icon={<PaintBrushBroad size={14} />}
        onClick={onMakeYours}
        className={quiet}
      >
        Make it yours
      </Button>,
    )
  }
  if (canCustomise) {
    actions.push(
      <Button
        key="dup"
        variant="secondary"
        icon={<Copy size={14} />}
        onClick={onDuplicate}
        className={quiet}
      >
        Duplicate & customise
      </Button>,
    )
  }
  if (entry.source === 'mine') {
    actions.push(
      <a
        key="edit"
        href={href({ name: 'designer', id: entry.slug })}
        className={buttonStyle({
          variant: 'secondary',
          size: 'md',
          className: `${quiet} whitespace-nowrap`,
        })}
      >
        <PaintBrushBroad size={14} aria-hidden="true" />
        Edit
      </a>,
    )
  }
  const primaryClass = 'w-full sm:w-auto'
  if (needsApp) {
    actions.push(
      <Button key="primary" variant="secondary" disabled className={primaryClass}>
        {needsApp}
      </Button>,
    )
  } else if (action === 'install') {
    actions.push(
      <Button
        key="primary"
        variant="primary"
        icon={<DownloadSimple size={15} />}
        busy={busy}
        onClick={onInstall}
        className={primaryClass}
      >
        {busy ? 'Installing…' : 'Install'}
      </Button>,
    )
  } else {
    if (action === 'update') {
      actions.push(
        <Button
          key="update"
          variant="primary"
          icon={<DownloadSimple size={15} />}
          busy={busy}
          onClick={onUpdate}
          className={primaryClass}
        >
          {busy ? 'Updating…' : `Update to v${item?.version ?? ''}`}
        </Button>,
      )
    }
    if (entry.local) {
      actions.push(
        <Button
          key="use"
          variant={action === 'update' ? 'secondary' : 'primary'}
          icon={<Lightning size={14} />}
          onClick={() => onUse()}
          className={primaryClass}
        >
          Use {word}
        </Button>,
      )
    }
  }

  return (
    <div className="space-y-5 pt-2" data-testid="store-item-detail">
      <div className="flex flex-col gap-3">
        <a
          href={back.to}
          className="fc-press inline-flex h-9 w-fit items-center gap-1.5 rounded-control px-2 text-[14px] font-semibold text-text-2 hover:bg-surface-2 hover:text-text"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          Back to {back.label}
        </a>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 font-display text-[26px] font-extrabold tracking-[-0.025em] text-balance sm:text-[32px]">
            {entry.name}
          </h1>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{item ? KIND_LABEL[item.kind] : metaOf(entry)}</Badge>
            {item && <SafetyBadge item={item} />}
            {entry.source === 'builtin' && <Badge tone="neutral">Built-in</Badge>}
            {entry.source === 'mine' && <Badge tone="accent">Mine</Badge>}
            {entry.state === 'installed' && <Badge tone="ok">Installed</Badge>}
            {entry.state === 'update' && <Badge tone="accent">Update ready</Badge>}
            {playingNow && <Badge tone="ok">Plays your alerts now</Badge>}
          </div>
        </div>
        <div
          data-testid="item-actions"
          className="flex flex-col gap-2 sm:flex-row sm:flex-wrap lg:flex-nowrap [&>*]:whitespace-nowrap"
        >
          {actions}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <section aria-label="Preview" className="min-w-0 space-y-4">
          {interactive ? (
            <DesignViewer
              key={entry.key}
              entry={entry}
              alertDesign={alertDesign}
              onUseScreen={(key) => onUse([key])}
              onUseAlert={onUseAlert}
            />
          ) : item ? (
            <>
              <StoreDetailPreview key={item.id} item={item} />
              {theme && <SceneStrip theme={theme} views={sceneViews} />}
            </>
          ) : null}
        </section>

        <aside aria-label="About this item" className="space-y-4">
          <div className="space-y-3 rounded-panel border border-line bg-surface-1 p-4">
            <h2 className="font-display text-[16px] font-extrabold">About</h2>
            <p className="text-[14.5px] leading-relaxed text-text-2">
              {entry.summary || 'No description.'}
            </p>
            <dl className="space-y-1.5 text-[13.5px]">
              <Fact label="Kind">{metaOf(entry)}</Fact>
              {item && <Fact label="Version">v{item.version}</Fact>}
              {item && <Fact label="License">{item.license}</Fact>}
              {design && entry.source !== 'store' && (
                <>
                  <Fact label="Style">{STYLE_LABEL[design.tags.style]}</Fact>
                  <Fact label="Motion">{MOTION_LABEL[design.tags.motion]}</Fact>
                </>
              )}
              {entry.source === 'builtin' && <Fact label="From">Ferrocast</Fact>}
              {item && (
                <Fact label="By">
                  {creator ? (
                    <a
                      href={href({ name: 'store', creator: creator.id })}
                      className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline"
                    >
                      {creator.name}
                      {creator.verified && <ShieldCheck size={13} aria-hidden="true" />}
                    </a>
                  ) : (
                    item.creator_id
                  )}
                </Fact>
              )}
              {item && (
                <Fact label="Rating">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Star size={13} weight="fill" className="text-molten-text" aria-hidden="true" />
                    {item.stats.rating_avg.toFixed(1)} ({item.stats.rating_count})
                  </span>
                </Fact>
              )}
              {item && <Fact label="Installs">{item.stats.installs.toLocaleString('en-US')}</Fact>}
            </dl>
          </div>

          {item && perf && (
            <div className="space-y-2 rounded-panel border border-line bg-surface-1 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[16px] font-extrabold">On this PC</h2>
                <PerfPill perf={perf} />
              </div>
              <p className="font-mono text-[12.5px] text-text-3">{perf.summary}</p>
              <Button size="sm" variant="secondary" onClick={onRemeasure}>
                Re-measure locally
              </Button>
            </div>
          )}

          {item && (
            <div className="space-y-1.5 rounded-panel border border-line bg-surface-1 p-4 text-[13px] text-text-2">
              <h2 className="font-display text-[16px] font-extrabold text-text">
                Verified on this PC
              </h2>
              <p className="font-mono text-[12.5px] break-all text-text-3">
                Fingerprint: {item.package.sha256} · {formatBytes(item.package.size)}
              </p>
              {item.kind === 'plugin' && (
                <p>
                  {canWords(item.plugin_actions) ??
                    'Shader effect only: runs on GPU with zero stream or account permissions.'}
                </p>
              )}
              <p className="font-mono text-[12.5px] break-all text-accent-text">
                Link: ferrocast://store/install/{item.id}
              </p>
              <Button
                size="sm"
                variant="ghost"
                icon={<LinkSimple size={14} />}
                onClick={onCopyLink}
              >
                Copy ferrocast:// link
              </Button>
            </div>
          )}

          {item && entry.localDesigns.length > 0 && (
            <div className="space-y-2 rounded-panel border border-line bg-surface-1 p-4">
              <h2 className="font-display text-[16px] font-extrabold">Designs it added</h2>
              <ul className="space-y-1.5 text-[14px]">
                {entry.localDesigns.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-text-2" title={d.name}>
                      {d.name}
                    </span>
                    <a
                      href={href({ name: 'designer', id: d.id })}
                      className="shrink-0 font-semibold text-accent-text hover:underline"
                    >
                      Edit
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
