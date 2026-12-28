import { useEffect, useMemo, useState } from 'react'
import type { Colour } from '@ferrocast/api'
import { Button, cx } from '@ferrocast/ui'
import { useEditor } from '../context'
import { DEFAULT_COLOUR } from '../inspector/shared'
import { setSegmentColour } from '../ops'
import { AssetBrowser, FavStarButton, type BrowserEntry } from '../ui/AssetBrowser'
import { LookSwatch } from '../ui/MediaThumbs'
import { NumericScrub } from '../ui/NumericScrub'
import { useApply, useClockSegmentId, useDocSelector, useReelSelector } from '../use-store'
import type { PacksState } from '../use-packs'

export function LooksPanel({
  packs,
  thumbUrl,
}: {
  packs: PacksState
  thumbUrl?: string | null | undefined
}) {
  const { api, reelId, clock } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const clockSegId = useClockSegmentId(clock, doc.main)
  const apply = useApply()
  const [frameUrl, setFrameUrl] = useState<string | null>(null)

  useEffect(() => {
    let canceled = false
    let timer = 0
    const show = () => {
      api
        .frame(reelId, Math.round(clock.ms))
        .then((res) => {
          if (!canceled && res?.image) setFrameUrl(res.image)
        })
        .catch(() => {})
    }
    show()
    // A new spot in the same part shows another picture too, once the seeking stops.
    const off = clock.subscribe(() => {
      if (clock.playing) return
      clearTimeout(timer)
      timer = window.setTimeout(show, 300)
    })
    return () => {
      canceled = true
      clearTimeout(timer)
      off()
    }
  }, [api, reelId, clockSegId, clock])

  const segId =
    selection[0]?.kind === 'segment' ? selection[0].id : clockSegId || doc.main[0]?.id || null
  const activeSeg = segId ? doc.main.find((s) => s.id === segId) : undefined
  const colour = activeSeg?.colour ?? DEFAULT_COLOUR

  const entries = useMemo<BrowserEntry[]>(
    () =>
      packs.assetsOfKind('look').map(({ packId, packName, asset }) => ({
        key: `${packId}/${asset.path}`,
        packId,
        packName,
        asset,
      })),
    [packs],
  )

  const updateColour = (patch: Partial<Colour>, allParts = false) => {
    if (!activeSeg) return
    apply((d) => setSegmentColour(d, activeSeg.id, { ...colour, ...patch }, allParts))
  }

  return (
    <section className="re-panel" data-panel="looks" aria-label="Looks">
      <div className="re-panel-head">
        {colour.look && (
          <Button variant="outline" size="xs" onClick={() => updateColour({ look: null })}>
            Clear look
          </Button>
        )}
        {doc.main.length > 1 && activeSeg && (
          <Button variant="ghost" size="xs" onClick={() => updateColour({}, true)}>
            All clips
          </Button>
        )}
      </div>

      <AssetBrowser
        kind="look"
        packs={packs}
        entries={entries}
        columns={2}
        rowEstimatePx={96}
        searchPlaceholder="Search looks"
        filterLabel="Look categories"
        emptyLabel="Install a colour looks pack or adjust levels below."
        onSelectEntry={(entry) =>
          updateColour({
            look: { kind: 'pack', ref: `${entry.packId}/${entry.asset.path}` },
            amount: colour.look ? colour.amount : 70,
          })
        }
        renderItem={(entry, { favorite, onToggleFavorite, onInteract }) => {
          const picked =
            colour.look?.kind === 'pack' &&
            colour.look.ref === `${entry.packId}/${entry.asset.path}`
          return (
            <>
              <button
                type="button"
                className={cx('re-look re-card', picked && 're-picked')}
                aria-pressed={picked}
                onClick={onInteract}
              >
                <div className="re-look-thumb">
                  <LookSwatch
                    packId={entry.packId}
                    path={entry.asset.path}
                    title={entry.asset.title}
                    thumbUrl={frameUrl ?? thumbUrl}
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
          )
        }}
      />

      <div className="re-sec">
        <NumericScrub
          id="re-lk-amount"
          label="Look strength"
          min={0}
          max={100}
          step={1}
          unit="%"
          defaultValue={70}
          value={colour.amount}
          onChange={(amount) => updateColour({ amount })}
        />
        <NumericScrub
          id="re-lk-bright"
          label="Brightness"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.brightness}
          onChange={(brightness) => updateColour({ brightness })}
        />
        <NumericScrub
          id="re-lk-contrast"
          label="Contrast"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.contrast}
          onChange={(contrast) => updateColour({ contrast })}
        />
        <NumericScrub
          id="re-lk-sat"
          label="Saturation"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.saturation}
          onChange={(saturation) => updateColour({ saturation })}
        />
        <NumericScrub
          id="re-lk-warmth"
          label="Warmth"
          min={-100}
          max={100}
          step={1}
          defaultValue={0}
          value={colour.warmth}
          onChange={(warmth) => updateColour({ warmth })}
        />
      </div>
    </section>
  )
}
