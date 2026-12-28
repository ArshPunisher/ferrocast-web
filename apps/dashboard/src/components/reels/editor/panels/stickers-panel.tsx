import { useState } from 'react'
import { Sticker as StickerIcon } from '@phosphor-icons/react'
import { useEditor } from '../context'
import { addOverlayAt } from '../ops'
import type { PacksState } from '../use-packs'
import { useApply } from '../use-store'
import {
  PackInstallRow,
  PackSearchBar,
  PacksError,
  PacksLoading,
  usePackFilter,
} from './pack-browser'

export function StickersPanel({ packs }: { packs: PacksState }) {
  const { api, clock, store } = useEditor()
  const apply = useApply()
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)

  const { installed, items, tags, uninstalled } = usePackFilter(packs, 'sticker', query, tag)

  const addSticker = (
    packId: string,
    path: string,
    title: string,
    w?: number,
    h?: number,
    sprite?: { frames: number; cols: number; fps: number },
  ) => {
    let addedId: string | null = null
    const res = apply((cur) => {
      const out = addOverlayAt(cur, { kind: 'pack', ref: `${packId}/${path}` }, clock.ms, {
        w: w ?? 240,
        h: h ?? 240,
        sprite: sprite ?? null,
        hint: title,
      })
      addedId = out.addedId
      return out.res
    })
    if (res.ok && addedId) store.getState().select({ kind: 'overlay', id: addedId })
  }

  return (
    <section className="re-panel" data-panel="stickers" aria-labelledby="re-h-stickers">
      <header className="re-panel-head">
        <h2 id="re-h-stickers">Stickers</h2>
      </header>

      {packs.loading && packs.packs.length === 0 ? (
        <PacksLoading />
      ) : packs.error && packs.packs.length === 0 ? (
        <PacksError error={packs.error} onRetry={packs.reload} />
      ) : (
        <>
          {installed.length > 0 && (
            <PackSearchBar
              query={query}
              onQuery={setQuery}
              tags={tags}
              activeTag={tag}
              onTag={setTag}
              placeholder="Search stickers"
            />
          )}

          {items.length > 0 ? (
            <div className="re-grid2" role="list" aria-label="Stickers">
              {items.map(({ packId, asset }) => {
                const url = api.packUrl(packId, asset.path)
                return (
                  <button
                    key={`${packId}/${asset.path}`}
                    type="button"
                    role="listitem"
                    draggable
                    className="re-card re-asset-card"
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'copy'
                      e.dataTransfer.setData(
                        'application/x-ferrocast-reel-asset',
                        JSON.stringify({
                          kind: 'sticker',
                          refKind: 'pack',
                          ref: `${packId}/${asset.path}`,
                          w: asset.w ?? 240,
                          h: asset.h ?? 240,
                          sprite: asset.sprite ?? null,
                          hint: asset.title,
                        }),
                      )
                    }}
                    onClick={() =>
                      addSticker(packId, asset.path, asset.title, asset.w, asset.h, asset.sprite)
                    }
                  >
                    <span className="re-sticker-thumb" aria-hidden="true">
                      {asset.sprite ? (
                        <span
                          className="re-sprite-thumb"
                          style={{
                            backgroundImage: `url(${url})`,
                            backgroundSize: `${asset.sprite.cols * 100}% auto`,
                          }}
                        />
                      ) : (
                        <img src={url} alt="" loading="lazy" />
                      )}
                    </span>
                    <span className="re-nm">{asset.title}</span>
                  </button>
                )
              })}
            </div>
          ) : installed.length > 0 ? (
            <p className="re-empty-msg">No matching stickers</p>
          ) : uninstalled.length === 0 ? (
            <div className="re-empty">
              <StickerIcon size={32} aria-hidden="true" />
              <p>No stickers</p>
            </div>
          ) : null}

          {uninstalled.length > 0 && (
            <div className="re-pack-list">
              {uninstalled.map((p) => (
                <PackInstallRow key={p.id} pack={p} kind="sticker" packs={packs} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
