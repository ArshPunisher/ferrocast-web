// The Store's two tabs. "All designs": the Store's packs and the built-in designs, narrowed by a
// kind chip and a search. "My designs": what you made or imported, with Edit and a way to make a
// new one. Both draw the same cards.

import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowClockwise,
  DownloadSimple,
  Package,
  Plus,
  Storefront,
  Trash,
  Warning,
  X,
} from '@phosphor-icons/react'
import { storeNeedsAppText, type StoreCreator, type StoreInstalledItem } from '@ferrocast/api'
import { Badge, Button, EmptyState, InfoTip, Skeleton, cx } from '@ferrocast/ui'
import { LoadError, Panel } from '../Panel'
import { Menu, type MenuItem } from '../Menu'
import { EntryCard } from './EntryCard'
import {
  CHIPS,
  catalogEntries,
  chipCounts,
  filterEntries,
  sortEntries,
  type ChipId,
  type LibraryEntry,
} from '../../lib/store-catalog'
import type { ItemRef, StoreData } from '../../lib/store-data'
import { href } from '../../lib/router'
import type { LocalPerfReport } from '../../lib/store-perf'

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5'

/** What the cards need from the screen. */
export interface BrowseCtx {
  data: StoreData
  creators: Map<string, StoreCreator>
  perfFor: (e: LibraryEntry) => LocalPerfReport | null
  playing: string | null
  setPlaying: (key: string, on: boolean) => void
  busyId: string | null
  onPrimary: (e: LibraryEntry) => void
  onCreator: (id: string) => void
  menuFor: (e: LibraryEntry) => MenuItem[]
  /** Whether this dashboard can reach the Store's catalog (not in cloud mode or on a phone). */
  canStore: boolean
  cloud: boolean
  loading: boolean
  error: unknown
  onRetry: () => void
}

function Cards({
  entries,
  ctx,
  label,
}: {
  entries: LibraryEntry[]
  ctx: BrowseCtx
  label: string
}) {
  return (
    <ul className={GRID} aria-label={label}>
      {entries.map((e) => (
        <li key={e.key} className="min-w-0">
          <EntryCard
            entry={e}
            creator={e.creatorId ? ctx.creators.get(e.creatorId) : undefined}
            perf={e.store ? ctx.perfFor(e) : null}
            busy={!!e.store && ctx.busyId === e.store.id}
            playing={ctx.playing === e.key}
            onPlay={(on) => ctx.setPlaying(e.key, on)}
            onPrimary={() => ctx.onPrimary(e)}
            onCreator={ctx.onCreator}
            menu={e.source === 'mine' ? ctx.menuFor(e) : undefined}
          />
        </li>
      ))}
    </ul>
  )
}

function SkeletonGrid() {
  return (
    <div className={GRID} aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-panel border border-line bg-surface-1">
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="space-y-2 p-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-display text-[17px] font-extrabold tracking-tight">{title}</h2>
        <p className="text-[13.5px] text-text-3">{note}</p>
      </div>
      {children}
    </section>
  )
}

/** The catalog could not be said to exist or be read: said plainly, with what still works. */
function CatalogNotes({ data, onBuiltin }: { data: StoreData; onBuiltin: () => void }) {
  return (
    <>
      {data.status === 'empty' && (
        <div
          role="status"
          data-testid="store-not-published"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-accent-line bg-accent-soft px-4 py-3"
        >
          <div className="min-w-[240px] flex-1">
            <p className="text-[15px] font-semibold text-text">
              The Store catalog isn’t published yet
            </p>
            <p className="mt-0.5 text-[14px] text-text-2">
              Your internet connection is fine: there is nothing to list yet. What you installed
              keeps working.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={onBuiltin}>
              Browse built-in designs
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<ArrowClockwise size={15} />}
              onClick={() => data.reload(true)}
            >
              Check again
            </Button>
          </div>
        </div>
      )}
      {data.stale && (
        <div
          role="status"
          data-testid="store-stale-banner"
          className="flex items-start gap-2.5 rounded-panel border border-accent-line bg-accent-soft px-4 py-3 text-[13.5px] text-text"
        >
          <Warning size={18} className="mt-0.5 shrink-0 text-molten-text" aria-hidden="true" />
          <div>
            <p className="font-semibold">This catalog snapshot is older than 7 days.</p>
            <p className="text-text-2">
              Installed themes, alerts, and plugins continue working normally.
            </p>
          </div>
        </div>
      )}
    </>
  )
}

/** What is installed, with its fingerprint: stays usable (and removable) when the catalog is not. */
function InstalledPanel({
  rows,
  search,
  catalog,
  catalogDown,
  busyId,
  onUpdate,
  onUninstall,
}: {
  rows: StoreInstalledItem[]
  search: string
  catalog: LibraryEntry[]
  catalogDown: boolean
  busyId: string | null
  onUpdate: (r: ItemRef) => void
  onUninstall: (r: ItemRef) => void
}) {
  const q = search.trim().toLowerCase()
  const shown = q
    ? rows.filter((r) =>
        [r.title, r.creator_name, r.format, r.kind, r.item_id].some((s) =>
          s.toLowerCase().includes(q),
        ),
      )
    : rows
  return (
    <Panel
      id="store-installed-panel"
      title={`Installed from Store (${shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`})`}
      description="Verified on this PC. Keeps working even when the catalog is unavailable."
      icon={<Package weight="fill" />}
    >
      {rows.length === 0 ? (
        <p className="text-[14px] text-text-3">No Community Store items installed yet.</p>
      ) : shown.length === 0 ? (
        <p role="status" className="break-words text-[14px] text-text-3">
          No installed items match “{search.trim()}”. Clear the search to see them all.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((rec) => {
            const needsApp = storeNeedsAppText(
              catalog.find((e) => e.slug === rec.item_id)?.store ?? {
                needs_newer_app: false,
                min_app_version: null,
              },
            )
            return (
              <li
                key={rec.item_id}
                data-testid={`installed-row-${rec.item_id}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={href({ name: 'store', item: rec.item_id })}
                      className="font-semibold text-text hover:text-accent-text"
                    >
                      {rec.title}
                    </a>
                    <Badge tone="neutral">v{rec.version}</Badge>
                    <Badge tone="neutral">{rec.format}</Badge>
                    {rec.update_available && rec.latest_version && (
                      <Badge tone="accent">v{rec.latest_version} available</Badge>
                    )}
                  </div>
                  <p className="text-[13px] text-text-3">
                    By {rec.creator_name} · Verified on this PC{' '}
                    <InfoTip label={`About the fingerprint of ${rec.title}`}>
                      Fingerprint {rec.package_sha256.slice(0, 12)}…
                    </InfoTip>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {rec.update_available &&
                    !catalogDown &&
                    (needsApp ? (
                      <Button size="sm" variant="secondary" disabled>
                        {needsApp}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busyId === rec.item_id}
                        onClick={() =>
                          onUpdate({
                            id: rec.item_id,
                            title: rec.title,
                            ...(rec.latest_version ? { version: rec.latest_version } : {}),
                          })
                        }
                      >
                        Update
                      </Button>
                    ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === rec.item_id}
                    onClick={() => onUninstall({ id: rec.item_id, title: rec.title })}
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
  )
}

/** "All designs": the Store's packs, then the built-in designs. */
export function AllDesigns({
  entries,
  q,
  clearSearch,
  initialChip,
  vertical,
  ctx,
  installed,
  onUpdate,
  onUninstall,
}: {
  /** Every entry (the tab holds the ones that are not yours). */
  entries: LibraryEntry[]
  /** The search box's text. */
  q: string
  clearSearch: () => void
  initialChip: ChipId
  vertical: boolean
  ctx: BrowseCtx
  installed: StoreInstalledItem[]
  onUpdate: (r: ItemRef) => void
  onUninstall: (r: ItemRef) => void
}) {
  const [chip, setChip] = useState<ChipId>(initialChip)
  const [onlyVertical, setOnlyVertical] = useState(vertical)
  const catalog = useMemo(() => catalogEntries(entries), [entries])
  const counts = useMemo(() => chipCounts(catalog), [catalog])
  const shown = useMemo(
    () => sortEntries(filterEntries(catalog, { chip, query: q, vertical: onlyVertical })),
    [catalog, chip, q, onlyVertical],
  )
  const fromStore = shown.filter((e) => e.source === 'store')
  const builtIn = shown.filter((e) => e.source === 'builtin')
  const filtered = chip !== 'all' || q.trim() !== '' || onlyVertical
  const reset = () => {
    setChip('all')
    clearSearch()
    setOnlyVertical(false)
  }
  const chipClass = (on: boolean) =>
    cx(
      'fc-press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold',
      on
        ? 'fc-picked border-transparent'
        : 'border-line text-text-2 hover:border-line-strong hover:text-text',
    )
  const showInstalledPanel = ctx.canStore && (chip === 'installed' || !!ctx.error)
  return (
    <div className="space-y-5">
      <div
        role="group"
        aria-label="Filter by kind"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        {CHIPS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={chip === c.id}
            onClick={() => setChip(c.id)}
            className={chipClass(chip === c.id)}
          >
            {c.label}
            <span
              className={cx(
                'font-mono text-[12px] font-medium opacity-80',
                ctx.loading && 'invisible',
              )}
            >
              {counts[c.id]}
            </span>
          </button>
        ))}
        {onlyVertical && (
          <button
            type="button"
            onClick={() => setOnlyVertical(false)}
            aria-label="Vertical only, press to clear"
            className={cx(chipClass(true), 'pr-2.5')}
          >
            Vertical only
            <X size={13} aria-hidden="true" />
          </button>
        )}
      </div>

      {!ctx.canStore ? (
        <p
          role="status"
          data-testid="store-pc-only"
          className="flex items-center gap-2 rounded-panel border border-line bg-surface-2 px-4 py-2.5 text-[14px] text-text-2"
        >
          <Storefront size={16} aria-hidden="true" />
          Store packs download on your PC. The built-in designs are here.
        </p>
      ) : ctx.error ? (
        <LoadError error={ctx.error} onRetry={ctx.onRetry} />
      ) : (
        <CatalogNotes data={ctx.data} onBuiltin={() => setChip('builtin')} />
      )}

      {ctx.loading ? (
        <SkeletonGrid />
      ) : shown.length === 0 ? (
        <EmptyState
          title={
            chip === 'installed' && !q.trim() ? 'Nothing installed yet' : 'Nothing matches that'
          }
          action={
            filtered ? (
              <Button size="sm" variant="secondary" onClick={reset}>
                Clear filters
              </Button>
            ) : undefined
          }
        >
          {chip === 'installed' && !q.trim()
            ? 'Packs you get from the Store show up here.'
            : 'Try another kind, or clear the search.'}
        </EmptyState>
      ) : (
        <div className="space-y-7" aria-live="polite">
          {fromStore.length > 0 && (
            <Section title="In the Store" note="Download free packs">
              <Cards entries={fromStore} ctx={ctx} label="Store packs" />
            </Section>
          )}
          {builtIn.length > 0 && (
            <Section title="Built in" note="Come with Ferrocast, always free">
              <Cards entries={builtIn} ctx={ctx} label="Built-in designs" />
            </Section>
          )}
        </div>
      )}

      {showInstalledPanel && (
        <InstalledPanel
          rows={installed}
          search={q}
          catalog={catalog}
          catalogDown={!!ctx.error}
          busyId={ctx.busyId}
          onUpdate={onUpdate}
          onUninstall={onUninstall}
        />
      )}
    </div>
  )
}

/** "My designs": the "+" card and the button make a new one; Import brings one in. */
export function MyDesigns({
  entries,
  q,
  clearSearch,
  ctx,
  makeItems,
  importItems,
}: {
  entries: LibraryEntry[]
  q: string
  clearSearch: () => void
  ctx: BrowseCtx
  /** The ways to start a new design (the button and the "+" card open the same menu). */
  makeItems: MenuItem[]
  /** Null in cloud mode (no files to bring in). */
  importItems: MenuItem[] | null
}) {
  const mine = useMemo(() => entries.filter((e) => e.source === 'mine'), [entries])
  const shown = useMemo(
    () => sortEntries(filterEntries(mine, { chip: 'all', query: q })),
    [mine, q],
  )
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-[200px] flex-1 text-[14px] text-text-3">
          Designs you made or imported. Only on this PC.
        </p>
        {importItems && (
          <Menu
            label="Import"
            align="end"
            trigger={(p) => (
              <Button {...p} variant="secondary" icon={<DownloadSimple size={15} />}>
                Import
              </Button>
            )}
            items={importItems}
          />
        )}
        <Menu
          label="Make new design"
          align="end"
          trigger={(p) => (
            <Button {...p} variant="primary" icon={<Plus size={15} />}>
              Make new design
            </Button>
          )}
          items={makeItems}
        />
      </div>
      {ctx.loading ? (
        <SkeletonGrid />
      ) : ctx.error ? (
        <LoadError error={ctx.error} onRetry={ctx.onRetry} />
      ) : (
        <ul className={GRID} aria-label="My designs">
          <li className="min-w-0">
            <Menu
              label="Make new design"
              align="start"
              trigger={(p) => (
                <button
                  {...p}
                  type="button"
                  data-testid="make-new-card"
                  className="fc-press flex h-full min-h-[190px] w-full flex-col items-center justify-center gap-2 rounded-panel border-2 border-dashed border-line-strong text-[14px] font-semibold text-text-2 hover:border-text-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  <Plus size={30} weight="bold" className="text-accent-text" aria-hidden="true" />
                  Make new design
                  <span className="text-[13px] font-normal text-text-3">
                    Start blank or from any design
                  </span>
                </button>
              )}
              items={makeItems}
            />
          </li>
          {shown.map((e) => (
            <li key={e.key} className="min-w-0">
              <EntryCard
                entry={e}
                busy={false}
                playing={ctx.playing === e.key}
                onPlay={(on) => ctx.setPlaying(e.key, on)}
                onPrimary={() => ctx.onPrimary(e)}
                menu={ctx.menuFor(e)}
              />
            </li>
          ))}
        </ul>
      )}
      {!ctx.loading && !ctx.error && mine.length === 0 && (
        <EmptyState title="No designs of your own yet">
          Duplicate a built-in, start from scratch, or import a design file or an asset pack.
        </EmptyState>
      )}
      {!ctx.loading && !ctx.error && mine.length > 0 && shown.length === 0 && (
        <EmptyState
          title="Nothing matches that"
          action={
            <Button size="sm" variant="secondary" onClick={clearSearch}>
              Clear search
            </Button>
          }
        >
          Try another word.
        </EmptyState>
      )}
    </div>
  )
}
