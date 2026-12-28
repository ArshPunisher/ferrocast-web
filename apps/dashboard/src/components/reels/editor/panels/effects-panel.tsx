import { useMemo, useState } from 'react'
import { MagnifyingGlassPlus } from '@phosphor-icons/react'
import type { PackAsset, Transition } from '@ferrocast/api'
import { segmentLen } from '@ferrocast/api'
import { Button, Segmented } from '@ferrocast/ui'
import { setTransition } from '../../core/ops'
import { MIN_TRANSITION_MS } from '../../core/validate'
import { useEditor } from '../context'
import { addOverlayAt, computeLoudestWordZooms } from '../ops'
import { AssetBrowser, FavStarButton, type BrowserEntry } from '../ui/AssetBrowser'
import { SpriteThumb } from '../ui/MediaThumbs'
import { TransitionPicker } from '../ui/TransitionPicker'
import { useApply, useClockSegmentId, useDocSelector, useReelSelector } from '../use-store'
import type { PacksState } from '../use-packs'

export function EffectsPanel({ packs }: { packs: PacksState }) {
  const { api, clock, peaks, store, say } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const clockSegId = useClockSegmentId(clock, doc.main)
  const apply = useApply()

  const [tab, setTab] = useState<'transitions' | 'overlays'>('transitions')

  const selectedSegId =
    selection[0]?.kind === 'segment'
      ? selection[0].id
      : selection[0]?.kind === 'transition'
        ? selection[0].segmentId
        : null
  const targetSegId = selectedSegId ?? clockSegId ?? doc.main[0]?.id ?? null
  const segIndex = targetSegId ? doc.main.findIndex((s) => s.id === targetSegId) : -1
  const seg = segIndex >= 0 ? doc.main[segIndex] : undefined
  const prevSeg = segIndex > 0 ? doc.main[segIndex - 1] : undefined
  // Before the first cut there is nothing to change yet, so a pick goes to the first cut.
  const cut = seg && prevSeg ? { prev: prevSeg, seg } : undefined
  const firstCut = doc.main[0] && doc.main[1] && { prev: doc.main[0], seg: doc.main[1] }
  const target = cut ?? firstCut
  const room = target
    ? Math.max(
        MIN_TRANSITION_MS,
        Math.floor(Math.min(segmentLen(target.prev), segmentLen(target.seg)) / 2),
      )
    : MIN_TRANSITION_MS

  const pickTransition = (next: Transition | null) => {
    if (!target) {
      say('Split or add another clip to use a transition between cuts.')
      return
    }
    apply((d) => setTransition(d, target.seg.id, next))
  }

  const overlayEntries = useMemo<BrowserEntry[]>(
    () =>
      packs.assetsOfKind('overlay').map(({ packId, packName, asset }) => ({
        key: `${packId}/${asset.path}`,
        packId,
        packName,
        asset,
      })),
    [packs],
  )

  const addOverlayAsset = (packId: string, asset: PackAsset) => {
    const ref = `${packId}/${asset.path}`
    const playhead = store.getPlayhead()
    let createdId: string | null = null
    const res = apply(
      (cur) => {
        const r = addOverlayAt(cur, { kind: 'pack', ref }, playhead, {
          w: asset.w ?? doc.canvas.w,
          h: asset.h ?? Math.round(doc.canvas.w * 0.56),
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
    <section className="re-panel" data-panel="effects" aria-label="Effects">
      <div className="re-stack-actions">
        <Button
          variant="outline"
          size="sm"
          icon={<MagnifyingGlassPlus size={14} aria-hidden="true" />}
          onClick={() => {
            if (!seg) return
            apply((d) => computeLoudestWordZooms(d, seg.id, peaks), { group: 'Punch zooms' })
          }}
        >
          Auto punch zooms
        </Button>
      </div>

      <Segmented
        label="Effects mode"
        size="sm"
        even
        value={tab}
        options={[
          { value: 'transitions', label: 'Transitions' },
          { value: 'overlays', label: 'Overlays' },
        ]}
        onChange={setTab}
      />

      {tab === 'transitions' ? (
        <TransitionPicker
          label="Transition"
          value={cut?.seg.transition ?? null}
          room={room}
          onChange={pickTransition}
        />
      ) : (
        <AssetBrowser
          kind="overlay"
          packs={packs}
          entries={overlayEntries}
          columns={2}
          rowEstimatePx={98}
          searchPlaceholder="Search overlays"
          filterLabel="Overlay categories"
          emptyLabel="Install an overlay pack to add motion effects."
          onSelectEntry={(entry) => addOverlayAsset(entry.packId, entry.asset)}
          renderItem={(entry, { active, favorite, onToggleFavorite, onInteract }) => (
            <>
              <button type="button" className="re-asset-card re-card" onClick={onInteract}>
                <div className="re-overlay-thumb">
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
      )}
    </section>
  )
}
