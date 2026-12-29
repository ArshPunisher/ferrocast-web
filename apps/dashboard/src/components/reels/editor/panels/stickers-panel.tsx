import { useMemo } from 'react'
import type { PackAsset } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { useEditor } from '../context'
import { addOverlayAt } from '../ops'
import { AssetBrowser, FavStarButton, type BrowserEntry } from '../ui/AssetBrowser'
import { SpriteThumb } from '../ui/MediaThumbs'
import { useApply } from '../use-store'
import type { PacksState } from '../use-packs'

export function StickersPanel({ packs }: { packs: PacksState }) {
  const { api, store } = useEditor()
  const apply = useApply()

  const entries = useMemo<BrowserEntry[]>(
    () =>
      packs.assetsOfKind('sticker').map(({ packId, packName, asset }) => ({
        key: `${packId}/${asset.path}`,
        packId,
        packName,
        asset,
      })),
    [packs],
  )

  const addSticker = (packId: string, asset: PackAsset) => {
    const ref = `${packId}/${asset.path}`
    const playhead = store.getPlayhead()
    let createdId: string | null = null
    const res = apply(
      (cur) => {
        const r = addOverlayAt(cur, { kind: 'pack', ref }, playhead, {
          w: asset.w ?? 260,
          h: asset.h ?? 260,
          hint: asset.path.replace(/\W+/g, ''),
          ...(asset.sprite ? { sprite: asset.sprite } : {}),
        })
        createdId = r.addedId
        return r.res
      },
      { group: `Add ${asset.title}` },
    )
    if (!res.ok) return
    if (createdId) store.getState().select({ kind: 'overlay', id: createdId })
  }

  return (
    <section className="re-panel" data-panel="stickers" aria-label="Stickers">
      <AssetBrowser
        kind="sticker"
        packs={packs}
        entries={entries}
        columns={3}
        rowEstimatePx={116}
        searchPlaceholder="Search stickers"
        filterLabel="Sticker categories"
        emptyLabel="Install a sticker pack to get started."
        onSelectEntry={(entry) => addSticker(entry.packId, entry.asset)}
        renderItem={(entry, { active, favorite, onToggleFavorite, onInteract }) => (
          <>
            <button type="button" className={cx('re-asset-card re-card')} onClick={onInteract}>
              <div className="re-sticker-thumb">
                <SpriteThumb
                  src={api.packUrl(entry.packId, entry.asset.path)}
                  alt=""
                  frames={entry.asset.sprite?.frames}
                  cols={entry.asset.sprite?.cols}
                  fps={entry.asset.sprite?.fps}
                  active={active}
                />
              </div>
              <span className="re-nm">{entry.asset.title}</span>
            </button>
            <FavStarButton
              active={favorite}
              title={entry.asset.title}
              onToggle={onToggleFavorite}
            />
          </>
        )}
      />
    </section>
  )
}
