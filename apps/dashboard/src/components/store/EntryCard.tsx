// One card in the Store grids (All designs, My designs, a creator's page): a real picture on top,
// the name (a link to the item's own page) and one action. The picture is the pack's own preview
// picture, else the design drawn still; it plays only while the pointer or the keyboard is on the
// card.

import { DotsThree, PaintBrushBroad } from '@phosphor-icons/react'
import { storeNeedsAppText, type StoreCreator } from '@ferrocast/api'
import { Button, IconButton, buttonStyle, cx } from '@ferrocast/ui'
import { Menu, type MenuItem } from '../Menu'
import { actionOf, metaOf, type LibraryEntry } from '../../lib/store-catalog'
import { href } from '../../lib/router'
import type { LocalPerfReport } from '../../lib/store-perf'
import { PerfPill } from './badges'
import { CardThumb } from './StorePreviews'

/** What the card's one button says. */
export function actionLabel(e: LibraryEntry): string {
  if (e.source === 'mine') return 'Edit'
  const a = actionOf(e)
  return a === 'install' ? 'Get' : a === 'update' ? 'Update' : a === 'use' ? 'Use' : 'Details'
}

/** The chips on the picture: where the design is from, or where it stands. */
function PictureChips({ entry }: { entry: LibraryEntry }) {
  const chips: { label: string; strong?: boolean }[] = []
  if (entry.source === 'builtin') chips.push({ label: 'Built-in' })
  else if (entry.source === 'mine') chips.push({ label: 'Mine' })
  else if (entry.state === 'update') chips.push({ label: 'Update ready', strong: true })
  else if (entry.state === 'installed') chips.push({ label: 'Installed' })
  if (chips.length === 0) return null
  return (
    <span className="absolute top-2 left-2 flex gap-1.5">
      {chips.map((c) => (
        // Solid, no blur: a blurred chip over a live scene stalled painting in the Linux webview.
        <span
          key={c.label}
          className={cx(
            'inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold',
            c.strong ? 'bg-btn-primary text-on-btn-primary' : 'bg-black/75 text-white',
          )}
        >
          {c.label}
        </span>
      ))}
    </span>
  )
}

export function EntryCard({
  entry,
  creator,
  perf,
  busy,
  playing,
  onPlay,
  onPrimary,
  onCreator,
  menu,
}: {
  entry: LibraryEntry
  creator?: StoreCreator | undefined
  perf?: LocalPerfReport | null | undefined
  busy: boolean
  playing: boolean
  onPlay: (on: boolean) => void
  onPrimary: () => void
  onCreator?: ((id: string) => void) | undefined
  /** Yours only: Duplicate, Export, Delete. */
  menu?: MenuItem[] | undefined
}) {
  const titleId = `card-${entry.key.replace(/[^a-z0-9_-]/gi, '_')}`
  const page = href({ name: 'store', item: entry.slug })
  const needsApp =
    entry.store && actionOf(entry) !== 'use' && actionOf(entry) !== 'view'
      ? storeNeedsAppText(entry.store)
      : null
  const label = actionLabel(entry)
  const accessible = `${label} ${entry.name}`
  return (
    <article
      aria-labelledby={titleId}
      data-testid={`store-card-${entry.slug}`}
      className="group relative flex flex-col overflow-hidden rounded-panel border border-line bg-surface-1 transition-[border-color,box-shadow] duration-150 focus-within:border-line-strong hover:border-line-strong hover:shadow-2"
      onPointerEnter={(e) => e.pointerType === 'mouse' && onPlay(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onPlay(false)}
      onFocus={() => onPlay(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onPlay(false)
      }}
    >
      {/* The picture opens the page too, for a mouse; the name below is the link a keyboard and a
          screen reader get. */}
      <a href={page} tabIndex={-1} aria-hidden="true" className="relative block">
        <CardThumb item={entry.store} design={entry.design} playing={playing} />
        <PictureChips entry={entry} />
        {/* A steady layer to press on: the picture under it swaps from a placeholder to the
            design while it scrolls into view, and a press on a node that is gone by release is
            no click. */}
        <span className="absolute inset-0" />
      </a>
      <div className="flex items-center gap-2 px-3 pt-2.5">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="min-w-0 truncate font-display text-[16px] font-extrabold">
            <a
              href={page}
              title={entry.name}
              className="rounded-sm hover:text-accent-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              {entry.name}
            </a>
          </h3>
          <p className="truncate text-[13px] text-text-3">{metaOf(entry)}</p>
        </div>
        {entry.source === 'mine' ? (
          <>
            <a
              href={href({ name: 'designer', id: entry.slug })}
              aria-label={accessible}
              className={buttonStyle({ variant: 'secondary', size: 'sm', className: 'shrink-0' })}
            >
              <PaintBrushBroad size={14} aria-hidden="true" />
              {label}
            </a>
            {menu && (
              <Menu
                label={`More for ${entry.name}`}
                align="end"
                trigger={(p) => (
                  <IconButton {...p} size="sm" variant="secondary" label={`More for ${entry.name}`}>
                    <DotsThree size={18} />
                  </IconButton>
                )}
                items={menu}
              />
            )}
          </>
        ) : (
          <Button
            size="sm"
            variant={
              actionOf(entry) === 'use' || actionOf(entry) === 'view' ? 'secondary' : 'primary'
            }
            busy={busy}
            disabled={!!needsApp}
            aria-label={accessible}
            onClick={onPrimary}
            className="shrink-0"
          >
            {label}
          </Button>
        )}
      </div>
      {(needsApp || creator || (entry.installs !== null && entry.installs > 0) || perf) && (
        <div className="flex min-h-[28px] flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-1.5 pb-3 text-[13px] text-text-3">
          {needsApp ? (
            <span className="font-medium text-text-2">{needsApp}</span>
          ) : (
            <>
              {creator && onCreator ? (
                <button
                  type="button"
                  onClick={() => onCreator(creator.id)}
                  className="font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  {creator.name}
                </button>
              ) : (
                creator && <span>{creator.name}</span>
              )}
              {entry.installs !== null && entry.installs > 0 && (
                <span className="tabular-nums">
                  {entry.installs.toLocaleString('en-US')} installs
                </span>
              )}
              {perf && <PerfPill perf={perf} />}
            </>
          )}
        </div>
      )}
      {!(needsApp || creator || (entry.installs !== null && entry.installs > 0) || perf) && (
        <div className="pb-3" aria-hidden="true" />
      )}
    </article>
  )
}
