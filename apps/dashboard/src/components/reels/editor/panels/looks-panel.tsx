import { useEffect, useRef, useState } from 'react'
import { layoutMain, segmentLen, type Colour } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { parseCube, sampleCube, type Cube } from '../../player/lut'
import { useEditor } from '../context'
import { setSegmentColour } from '../ops'
import { RangeSlider } from '../range-slider'
import type { PacksState } from '../use-packs'
import { useApply, useClockSegmentId, useDocSelector, useReelSelector } from '../use-store'
import {
  PackInstallRow,
  PackSearchBar,
  PacksError,
  PacksLoading,
  usePackFilter,
} from './pack-browser'

const DEFAULT_COLOUR: Colour = {
  look: null,
  amount: 70,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
}

export function LooksPanel({ packs }: { packs: PacksState }) {
  const { api, reelId, clock } = useEditor()
  const doc = useDocSelector((d) => d)
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()

  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [frameSrc, setFrameSrc] = useState<string | null>(null)
  const [cubeCache, setCubeCache] = useState<Record<string, Cube>>({})
  const fetchedCubesRef = useRef<Set<string>>(new Set())

  const { installed, items, tags, uninstalled } = usePackFilter(packs, 'look', query, tag)

  const clockSegId = useClockSegmentId(clock, doc.main)
  const selectedSegId = selection.find((s) => s.kind === 'segment')?.id
  const activeSeg =
    (selectedSegId ? doc.main.find((s) => s.id === selectedSegId) : undefined) ??
    doc.main.find((s) => s.id === clockSegId) ??
    doc.main[0]

  const colour: Colour = activeSeg?.colour ?? DEFAULT_COLOUR

  const [frameAt, setFrameAt] = useState(() => Math.round(clock.ms))
  const activeSegId = activeSeg?.id
  useEffect(() => {
    const computeFrameAt = (ms: number) => {
      if (!activeSeg) return Math.round(ms)
      const start = layoutMain(doc.main).starts[doc.main.indexOf(activeSeg)] ?? 0
      const len = segmentLen(activeSeg)
      const t = Math.round(ms)
      return t >= start && t < start + len
        ? t
        : Math.min(start + Math.max(0, len - 1), Math.max(start, t))
    }
    setFrameAt(computeFrameAt(clock.ms))
    let timer: ReturnType<typeof setTimeout> | null = null
    const off = clock.subscribe((ms) => {
      if (clock.playing) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        setFrameAt(computeFrameAt(ms))
      }, 60)
    })
    return () => {
      if (timer) clearTimeout(timer)
      off()
    }
  }, [clock, activeSegId, activeSeg, doc.main])

  useEffect(() => {
    let alive = true
    api
      .frame(reelId, frameAt)
      .then((res) => {
        if (alive && res.image) setFrameSrc(res.image)
      })
      .catch(() =>
        api
          .thumbnail(reelId)
          .then((res) => {
            if (alive && res.image) setFrameSrc(res.image)
          })
          .catch(() => {}),
      )
    return () => {
      alive = false
    }
  }, [api, reelId, frameAt])

  // Load .cube data for installed look thumbnails
  useEffect(() => {
    let alive = true
    for (const { packId, asset } of items) {
      const ref = `${packId}/${asset.path}`
      if (fetchedCubesRef.current.has(ref)) continue
      fetchedCubesRef.current.add(ref)
      const url = api.packUrl(packId, asset.path)
      fetch(url)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error('not found'))))
        .then((txt) => {
          if (!alive) return
          const parsed = parseCube(txt)
          setCubeCache((prev) => ({ ...prev, [ref]: parsed }))
        })
        .catch(() => {
          fetchedCubesRef.current.delete(ref)
        })
    }
    return () => {
      alive = false
    }
  }, [items, api])

  const updateColour = (patch: Partial<Colour>, allParts = false) => {
    if (!activeSeg) return
    const next: Colour = { ...colour, ...patch }
    apply((cur) => setSegmentColour(cur, activeSeg.id, next, allParts))
  }

  return (
    <section className="re-panel" data-panel="looks" aria-labelledby="re-h-looks">
      <header className="re-panel-head">
        <h2 id="re-h-looks">Looks</h2>
        {doc.main.length > 1 && activeSeg && (
          <Button variant="ghost" size="xs" onClick={() => updateColour({}, true)}>
            All clips
          </Button>
        )}
      </header>

      {installed.length > 0 && (
        <PackSearchBar
          query={query}
          onQuery={setQuery}
          tags={tags}
          activeTag={tag}
          onTag={setTag}
          placeholder="Search looks"
        />
      )}

      <div className="re-grid2" role="group" aria-label="Colour looks">
        <button
          type="button"
          className="re-card re-look"
          aria-pressed={!colour.look}
          onClick={() => updateColour({ look: null })}
        >
          <LookThumb src={frameSrc} cube={null} title="None" />
          <span className="re-nm">None</span>
        </button>

        {items.map(({ packId, asset }) => {
          const ref = `${packId}/${asset.path}`
          const active = colour.look?.kind === 'pack' && colour.look.ref === ref
          return (
            <button
              key={ref}
              type="button"
              className="re-card re-look"
              aria-pressed={active}
              onClick={() =>
                updateColour({
                  look: { kind: 'pack', ref },
                  amount: colour.amount || 70,
                })
              }
            >
              <LookThumb src={frameSrc} cube={cubeCache[ref] ?? null} title={asset.title} />
              <span className="re-nm">{asset.title}</span>
            </button>
          )
        })}
      </div>

      {packs.loading && packs.packs.length === 0 ? (
        <PacksLoading />
      ) : packs.error && packs.packs.length === 0 ? (
        <PacksError error={packs.error} onRetry={packs.reload} />
      ) : (
        uninstalled.length > 0 && (
          <div className="re-pack-list">
            {uninstalled.map((p) => (
              <PackInstallRow key={p.id} pack={p} kind="look" packs={packs} />
            ))}
          </div>
        )
      )}

      {activeSeg && (
        <div className="re-section">
          <div className="re-row">
            <label htmlFor="re-lk-amount">Strength</label>
            <RangeSlider
              id="re-lk-amount"
              label="Look strength"
              min={0}
              max={100}
              value={colour.amount}
              onChange={(amount) => updateColour({ amount })}
            />
          </div>
          <div className="re-row">
            <label htmlFor="re-lk-bright">Brightness</label>
            <RangeSlider
              id="re-lk-bright"
              label="Brightness"
              min={-100}
              max={100}
              value={colour.brightness}
              onChange={(brightness) => updateColour({ brightness })}
            />
          </div>
          <div className="re-row">
            <label htmlFor="re-lk-contrast">Contrast</label>
            <RangeSlider
              id="re-lk-contrast"
              label="Contrast"
              min={-100}
              max={100}
              value={colour.contrast}
              onChange={(contrast) => updateColour({ contrast })}
            />
          </div>
          <div className="re-row">
            <label htmlFor="re-lk-sat">Saturation</label>
            <RangeSlider
              id="re-lk-sat"
              label="Saturation"
              min={-100}
              max={100}
              value={colour.saturation}
              onChange={(saturation) => updateColour({ saturation })}
            />
          </div>
          <div className="re-row">
            <label htmlFor="re-lk-warmth">Warmth</label>
            <RangeSlider
              id="re-lk-warmth"
              label="Warmth"
              min={-100}
              max={100}
              value={colour.warmth}
              onChange={(warmth) => updateColour({ warmth })}
            />
          </div>
        </div>
      )}
    </section>
  )
}

function LookThumb({ src, cube, title }: { src: string | null; cube: Cube | null; title: string }) {
  const [filtered, setFiltered] = useState<string | null>(null)

  useEffect(() => {
    if (!src || !cube) {
      setFiltered(null)
      return
    }
    let alive = true
    const img = new Image()
    img.onload = () => {
      if (!alive) return
      try {
        const w = 128
        const h = 72
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        const ctx = c.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, w, h)
        const data = ctx.getImageData(0, 0, w, h)
        const px = data.data
        for (let i = 0; i < px.length; i += 4) {
          const [r, g, b] = sampleCube(cube, px[i]! / 255, px[i + 1]! / 255, px[i + 2]! / 255)
          px[i] = Math.round(Math.min(255, Math.max(0, r! * 255)))
          px[i + 1] = Math.round(Math.min(255, Math.max(0, g! * 255)))
          px[i + 2] = Math.round(Math.min(255, Math.max(0, b! * 255)))
        }
        ctx.putImageData(data, 0, 0)
        setFiltered(c.toDataURL())
      } catch {
        setFiltered(null)
      }
    }
    img.src = src
    return () => {
      alive = false
    }
  }, [src, cube])

  const shown = filtered ?? src
  return shown ? (
    <img src={shown} alt={title} className="re-look-img" />
  ) : (
    <span className="re-look-blank" aria-hidden="true" />
  )
}
