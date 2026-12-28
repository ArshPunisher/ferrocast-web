import { useMemo } from 'react'
import { DownloadSimple, MagnifyingGlass } from '@phosphor-icons/react'
import { clipSize, jobActive, type PackKind, type PackView } from '@ferrocast/api'
import { Button, Input, Skeleton, cx } from '@ferrocast/ui'
import { LoadError } from '../../../Panel'
import type { InstalledAsset, PacksState } from '../use-packs'

const KIND_NOUNS: Record<PackKind, [string, string]> = {
  font: ['font', 'fonts'],
  sound: ['sound', 'sounds'],
  sticker: ['sticker', 'stickers'],
  overlay: ['overlay', 'overlays'],
  look: ['look', 'looks'],
}

export function PackSearchBar({
  query,
  onQuery,
  tags,
  activeTag,
  onTag,
  placeholder = 'Search',
}: {
  query: string
  onQuery: (q: string) => void
  tags: string[]
  activeTag: string | null
  onTag: (t: string | null) => void
  placeholder?: string
}) {
  return (
    <div className="re-pack-search">
      <div className="re-search-box">
        <MagnifyingGlass size={16} aria-hidden="true" className="re-search-ic" />
        <Input
          type="search"
          value={query}
          placeholder={placeholder}
          data-keep-placeholder
          aria-label={placeholder}
          onChange={(e) => onQuery(e.target.value)}
        />
      </div>
      {tags.length > 0 && (
        <div className="re-tags" role="group" aria-label="Tags">
          <button
            type="button"
            className={cx('re-tag', activeTag === null && 're-picked')}
            aria-pressed={activeTag === null}
            onClick={() => onTag(null)}
          >
            All
          </button>
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              className={cx('re-tag', activeTag === t && 're-picked')}
              aria-pressed={activeTag === t}
              onClick={() => onTag(activeTag === t ? null : t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function filterInstalledAssets(
  assets: InstalledAsset[],
  query: string,
  activeTag: string | null,
): { items: InstalledAsset[]; tags: string[] } {
  const counts = new Map<string, number>()
  for (const it of assets) {
    for (const t of it.asset.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  const needle = query.trim().toLowerCase()
  const items = assets.filter(({ asset }) => {
    if (activeTag && !asset.tags.includes(activeTag)) return false
    if (!needle) return true
    return (
      asset.title.toLowerCase().includes(needle) ||
      asset.tags.some((t) => t.toLowerCase().includes(needle))
    )
  })
  return {
    items,
    tags: [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([t]) => t),
  }
}

export function PackInstallRow({
  pack,
  kind,
  packs,
}: {
  pack: PackView
  kind: PackKind
  packs: PacksState
}) {
  const job = packs.jobFor(pack)
  const active = !!job && jobActive(job)
  const pct = Math.round((job?.progress ?? 0) * 100)
  const failed = job?.state === 'failed' ? job.error : null
  const count = pack.counts[`${kind}s`] ?? 0
  const [sing, plur] = KIND_NOUNS[kind]

  return (
    <div className="re-pack-card" data-pack={pack.id} data-state={pack.state}>
      <DownloadSimple size={28} aria-hidden="true" className="re-pack-ic" />
      <div className="re-pack-meta">
        <strong>{pack.name}</strong>
        <small>
          {count} {count === 1 ? sing : plur}, {clipSize(pack.bytes)}
        </small>
      </div>
      {active ? (
        <div className="re-pack-prog">
          <div className="re-pack-prog-row">
            <span className="re-pct">{job.state === 'queued' ? 'Waiting' : `${pct}%`}</span>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Cancel ${pack.name}`}
              onClick={() => packs.cancel(job.id)}
            >
              Cancel
            </Button>
          </div>
          <div
            role="progressbar"
            aria-label={`Installing ${pack.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="re-bar"
          >
            <i style={{ transform: `scaleX(${pct / 100})` }} />
          </div>
        </div>
      ) : (
        <Button
          variant={pack.state === 'update' ? 'outline' : 'primary'}
          size="sm"
          busy={packs.starting.has(pack.id)}
          aria-label={`${failed ? 'Try again' : pack.state === 'update' ? 'Update' : 'Install'} ${pack.name}`}
          onClick={() => void packs.install(pack.id)}
        >
          {failed ? 'Try again' : pack.state === 'update' ? 'Update' : 'Install'}
        </Button>
      )}
      {failed && (
        <p role="alert" className="re-err-inline">
          <strong>{failed.message}</strong> {failed.hint}
        </p>
      )}
    </div>
  )
}

export function usePackFilter(
  packs: PacksState,
  kind: PackKind,
  query: string,
  activeTag: string | null,
) {
  return useMemo(() => {
    const installed = packs.assetsOfKind(kind)
    const filtered = filterInstalledAssets(installed, query, activeTag)
    const matchingPacks = packs.packsWithKind(kind)
    const uninstalled = matchingPacks.filter((p) => p.state !== 'installed')
    return { installed, ...filtered, uninstalled }
  }, [packs, kind, query, activeTag])
}

export function PacksLoading() {
  return (
    <div role="status" aria-label="Loading packs" aria-busy="true" className="re-grid2">
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </div>
  )
}

export function PacksError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return <LoadError error={error} onRetry={onRetry} />
}
