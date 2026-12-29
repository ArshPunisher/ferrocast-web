import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { describeError } from '@ferrocast/api'
import { MagnifyingGlass, Star, X } from '@phosphor-icons/react'
import type { PackAsset, PackKind } from '@ferrocast/api'
import { Button, Input, cx } from '@ferrocast/ui'
import { ASSET_DRAG_MIME } from '../index'
import {
  assetMemoryKey,
  loadAssetMemory,
  pushRecentAssetPref,
  toggleFavoriteAssetPref,
} from '../layout-prefs'
import { deriveAssetFilterTags } from '../panel-ops'
import { PackInstallRow } from '../panels/pack-browser'
import type { PacksState } from '../use-packs'
import { ChipRail, type ChipItem } from './ChipRail'

export interface BrowserEntry {
  key: string
  packId: string
  packName: string
  asset: PackAsset
  selected?: boolean
}

const GROUP_LABEL: Record<string, string> = { ui: 'Clicks', endscreen: 'End screens' }

const VIRTUAL_THRESHOLD = 100
const INITIAL_WINDOW_COUNT = 36

/**
 * Unified searchable, filterable, favouritable, draggable, and dynamically virtualized
 * browser shared across Stickers, Overlays/Effects, Looks, Sounds, and Font/Title packs.
 */
export function AssetBrowser({
  kind,
  packs,
  entries,
  columns = 2,
  rowEstimatePx = 108,
  searchPlaceholder = 'Search',
  emptyLabel,
  filterLabel = 'Categories',
  showSearch = true,
  showChips = true,
  extraChips,
  headerSlot,
  renderItem,
  onSelectEntry,
}: {
  kind: PackKind
  packs: PacksState
  entries: readonly BrowserEntry[]
  columns?: 1 | 2 | 3
  rowEstimatePx?: number
  searchPlaceholder?: string
  emptyLabel: string
  filterLabel?: string
  showSearch?: boolean
  showChips?: boolean
  extraChips?: readonly ChipItem[]
  headerSlot?: ReactNode
  renderItem: (
    entry: BrowserEntry,
    state: {
      active: boolean
      favorite: boolean
      onToggleFavorite: () => void
      onInteract: () => void
    },
  ) => ReactNode
  onSelectEntry?: (entry: BrowserEntry) => void
}) {
  const [query, setQuery] = useState('')
  const [chip, setChip] = useState('all')
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [memory, setMemory] = useState(() => loadAssetMemory())

  // Virtual window measurements relative to nearest scroll ancestor (.re-side-body)
  const gridRef = useRef<HTMLDivElement>(null)
  const [winRange, setWinRange] = useState<{ startRow: number; endRow: number }>({
    startRow: 0,
    endRow: Math.ceil(INITIAL_WINDOW_COUNT / columns),
  })

  const packList = useMemo(() => packs.packsWithKind(kind), [packs, kind])
  const pendingPacks = useMemo(() => packList.filter((p) => p.state !== 'installed'), [packList])

  const favSet = useMemo(() => new Set(memory.favs), [memory.favs])
  const recentOrder = useMemo(() => {
    const map = new Map<string, number>()
    memory.recent.forEach((k, i) => map.set(k, i))
    return map
  }, [memory.recent])

  const chips = useMemo<ChipItem[]>(() => {
    const base: ChipItem[] = [{ id: 'all', label: 'All' }]
    const favCount = entries.filter((e) =>
      favSet.has(assetMemoryKey(kind, e.packId, e.asset.path)),
    ).length
    if (favCount > 0) base.push({ id: 'favs', label: 'Saved', count: favCount })
    const recCount = entries.filter((e) =>
      recentOrder.has(assetMemoryKey(kind, e.packId, e.asset.path)),
    ).length
    if (recCount > 0) base.push({ id: 'recent', label: 'Recent', count: recCount })
    if (extraChips) base.push(...extraChips)
    for (const tag of deriveAssetFilterTags(entries.map((e) => e.asset))) {
      base.push({
        id: `tag:${tag}`,
        label: GROUP_LABEL[tag] ?? tag.charAt(0).toUpperCase() + tag.slice(1),
      })
    }
    return base
  }, [entries, favSet, recentOrder, extraChips, kind])

  // Fall back to 'all' if selected dynamic chip disappeared
  const activeChip = chips.some((c) => c.id === chip) ? chip : 'all'

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = entries.filter((e) => {
      if (q) {
        const hitTitle = e.asset.title.toLowerCase().includes(q)
        const hitTag = e.asset.tags.some((t) => t.toLowerCase().includes(q))
        const hitPack = e.packName.toLowerCase().includes(q)
        if (!hitTitle && !hitTag && !hitPack) return false
      }
      if (activeChip === 'favs') return favSet.has(assetMemoryKey(kind, e.packId, e.asset.path))
      if (activeChip === 'recent')
        return recentOrder.has(assetMemoryKey(kind, e.packId, e.asset.path))
      if (activeChip.startsWith('tag:')) {
        const tag = activeChip.slice(4).toLowerCase()
        return e.asset.tags.some((t) => t.toLowerCase() === tag)
      }
      return true
    })
    if (activeChip === 'recent') {
      list = [...list].sort(
        (a, b) =>
          (recentOrder.get(assetMemoryKey(kind, a.packId, a.asset.path)) ?? 9999) -
          (recentOrder.get(assetMemoryKey(kind, b.packId, b.asset.path)) ?? 9999),
      )
    }
    return list
  }, [entries, query, activeChip, favSet, recentOrder, kind])

  const useVirtual = filtered.length > VIRTUAL_THRESHOLD
  const totalRows = Math.ceil(filtered.length / columns)

  /** The real height of a row once some are drawn: a guess makes the list jump while scrolling. */
  const [rowPx, setRowPx] = useState(rowEstimatePx)

  const recomputeWindow = useCallback(() => {
    if (!useVirtual) return
    const gridEl = gridRef.current
    if (!gridEl) return
    const slots = gridEl.querySelectorAll<HTMLElement>('.re-asset-slot')
    const nextRow = slots[columns]
    const step = nextRow ? nextRow.offsetTop - slots[0]!.offsetTop : 0
    if (step > 0 && Math.abs(step - rowPx) >= 1) {
      setRowPx(step)
      return
    }
    const scroller = gridEl.closest('.re-side-body') as HTMLElement | null
    if (!scroller || scroller.clientHeight <= 0) {
      setWinRange({
        startRow: 0,
        endRow: Math.min(totalRows, Math.ceil(INITIAL_WINDOW_COUNT / columns)),
      })
      return
    }
    const gridRect = gridEl.getBoundingClientRect()
    const scrollRect = scroller.getBoundingClientRect()
    const topInScroller = gridRect.top - scrollRect.top
    const visTop = Math.max(0, -topInScroller)
    const visBot = Math.max(0, scroller.clientHeight - topInScroller)
    const overscan = 3
    const startRow = Math.max(0, Math.floor(visTop / rowPx) - overscan)
    const endRow = Math.min(totalRows, Math.ceil(visBot / rowPx) + overscan)
    setWinRange((prev) =>
      prev.startRow === startRow && prev.endRow === endRow ? prev : { startRow, endRow },
    )
  }, [useVirtual, totalRows, columns, rowPx])

  useEffect(() => {
    if (!useVirtual) return
    recomputeWindow()
    const gridEl = gridRef.current
    const scroller = gridEl?.closest('.re-side-body') as HTMLElement | null
    if (!scroller) return
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        recomputeWindow()
      })
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(recomputeWindow) : null
    if (ro && scroller) ro.observe(scroller)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      scroller.removeEventListener('scroll', onScroll)
      ro?.disconnect()
    }
  }, [useVirtual, recomputeWindow])

  const startRow = useVirtual ? Math.min(winRange.startRow, Math.max(0, totalRows - 1)) : 0
  const endRow = useVirtual
    ? Math.min(totalRows, Math.max(startRow + 1, winRange.endRow))
    : totalRows
  const topPad = useVirtual ? startRow * rowPx : 0
  const bottomPad = useVirtual ? Math.max(0, (totalRows - endRow) * rowPx) : 0
  const visibleSlice = useVirtual ? filtered.slice(startRow * columns, endRow * columns) : filtered

  return (
    <div className="re-browser">
      {showSearch && (
        <div className="re-search-box">
          <MagnifyingGlass size={14} className="re-search-ic" aria-hidden="true" />
          <Input
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="re-search-clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {headerSlot}

      {showChips && chips.length > 1 && (
        <ChipRail label={filterLabel} chips={chips} activeId={activeChip} onSelect={setChip} />
      )}

      {pendingPacks.length > 0 && (
        <div className="re-pack-list">
          {pendingPacks.map((p) => (
            <PackInstallRow key={p.id} pack={p} kind={kind} packs={packs} />
          ))}
        </div>
      )}

      {packs.loading && entries.length === 0 ? (
        <div className="re-empty">
          <p className="re-empty-msg">Loading packs…</p>
        </div>
      ) : packs.error && entries.length === 0 ? (
        <div className="re-err-inline" role="alert">
          <span>{describeError(packs.error).message}</span>
          <Button variant="secondary" size="xs" onClick={() => void packs.reload()}>
            Try again
          </Button>
        </div>
      ) : visibleSlice.length === 0 ? (
        <div className="re-empty">
          <p className="re-empty-msg">{query ? 'No matching items.' : emptyLabel}</p>
        </div>
      ) : (
        <div ref={gridRef} className="re-vlist-wrap" data-virtual={useVirtual ? 'true' : undefined}>
          {topPad > 0 && <div style={{ height: `${topPad}px` }} aria-hidden="true" />}
          <div
            className={cx(columns === 1 ? 're-snd-list' : columns === 3 ? 're-grid3' : 're-grid2')}
          >
            {visibleSlice.map((entry) => {
              const memKey = assetMemoryKey(kind, entry.packId, entry.asset.path)
              const favorite = favSet.has(memKey)
              const active = hoveredKey === entry.key

              const onToggleFavorite = () => {
                setMemory(toggleFavoriteAssetPref(memKey))
              }
              const onInteract = () => {
                setMemory(pushRecentAssetPref(memKey))
                onSelectEntry?.(entry)
              }

              return (
                <div
                  key={entry.key}
                  className="re-asset-slot"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'copy'
                    e.dataTransfer.setData(
                      ASSET_DRAG_MIME,
                      JSON.stringify({
                        packId: entry.packId,
                        asset: entry.asset,
                        kind: entry.asset.kind,
                        refKind: 'pack',
                        ref: `${entry.packId}/${entry.asset.path}`,
                        w: entry.asset.w,
                        h: entry.asset.h,
                        dur: entry.asset.dur,
                        sprite: entry.asset.sprite ?? null,
                        hint: entry.asset.path.replace(/\W+/g, ''),
                      }),
                    )
                  }}
                  onMouseEnter={() => setHoveredKey(entry.key)}
                  onMouseLeave={() => setHoveredKey((cur) => (cur === entry.key ? null : cur))}
                  onFocus={() => setHoveredKey(entry.key)}
                  onBlur={() => setHoveredKey((cur) => (cur === entry.key ? null : cur))}
                >
                  {renderItem(entry, { active, favorite, onToggleFavorite, onInteract })}
                </div>
              )
            })}
          </div>
          {bottomPad > 0 && <div style={{ height: `${bottomPad}px` }} aria-hidden="true" />}
        </div>
      )}
    </div>
  )
}

/** Shared accessible star toggle placed inside any asset card corner. */
export function FavStarButton({
  active,
  title,
  onToggle,
}: {
  active: boolean
  title: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className={cx('re-fav-btn', active && 're-fav-on')}
      aria-pressed={active}
      aria-label={active ? `Remove ${title} from saved` : `Save ${title}`}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
    >
      <Star size={12} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
    </button>
  )
}
