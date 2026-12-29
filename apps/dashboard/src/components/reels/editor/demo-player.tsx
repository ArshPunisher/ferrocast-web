import { useEffect, useRef } from 'react'
import { layoutMain, type ReelDoc, type ReelsApi } from '@ferrocast/api'
import { visibleItemsAt } from '../core/time'
import { create2dRenderer } from '../player/canvas2d'
import type { ReelClock } from '../player/clock'
import { Fonts, packFile } from '../player/fonts'
import { createGlRenderer, type Renderer } from '../player/gl'
import { bakeLut, isNeutral, parseCube, type Cube } from '../player/lut'
import { buildFrame, type Lut, type Picture, type Pictures } from '../player/scene'
import { TextLayer } from '../player/text'

/**
 * In demo mode there are no MP4 proxy files on disk, so this mirrors PlayerEngine
 * using the reel's thumbnail as the segment picture while keeping real WebGL2/2D
 * layouts, crops, zooms, LUTs, sprites, overlays, and ASS-exact SVG texts/captions.
 */
export function DemoReelPlayer({
  api,
  reelId,
  doc,
  clock,
  className,
}: {
  api: ReelsApi
  reelId: string
  doc: ReelDoc
  clock: ReelClock
  className?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef(api)
  apiRef.current = api
  const docRef = useRef(doc)
  docRef.current = doc

  const drawRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let gone = false
    let raf = 0
    const canvas = document.createElement('canvas')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const cover = 'position:absolute;inset:0;width:100%;height:100%'
    canvas.style.cssText = `${cover};object-fit:contain`
    svg.style.cssText = `${cover};pointer-events:none`
    host.append(canvas, svg)

    let renderer: Renderer | null = createGlRenderer(canvas) ?? create2dRenderer(canvas)
    const fonts = new Fonts(
      () => apiRef.current,
      () => scheduleDraw(),
      () => {},
    )
    const textLayer = new TextLayer(svg, fonts)

    const thumbEl = new Image()
    let thumbReady = false
    const images = new Map<string, { el: HTMLImageElement; ok: boolean }>()
    const looks = new Map<string, Cube | 'loading' | 'failed'>()
    const luts = new Map<string, Lut>()

    const renderNow = () => {
      const currentDoc = docRef.current
      if (gone || !currentDoc) return
      const total = layoutMain(currentDoc.main).total
      const t = Math.max(0, Math.min(clock.ms, Math.max(0, total - 1)))
      const visible = visibleItemsAt(currentDoc, t)

      const thumbPicture: Picture | null = thumbReady
        ? {
            key: `demo-thumb:${reelId}`,
            el: thumbEl,
            w: thumbEl.naturalWidth || 1080,
            h: thumbEl.naturalHeight || 1920,
            live: false,
          }
        : null

      const getOverlayPicture = (media: string): Picture | null => {
        const ref = currentDoc.media[media]
        if (!ref) return null
        const url =
          ref.kind === 'import'
            ? apiRef.current.mediaUrl(ref.ref)
            : ref.kind === 'pack'
              ? packFile(apiRef.current, ref.ref)
              : ''
        if (!url) return null
        let held = images.get(url)
        if (!held) {
          const el = new Image()
          held = { el, ok: false }
          images.set(url, held)
          const entry = held
          el.onload = () => {
            entry.ok = true
            scheduleDraw()
          }
          el.src = url
        }
        if (!held.ok) return null
        return {
          key: `ov:${media}`,
          el: held.el,
          w: held.el.naturalWidth || 240,
          h: held.el.naturalHeight || 240,
          live: false,
        }
      }

      const getLut = (colour: ReelDoc['main'][number]['colour']): Lut | null => {
        if (!colour || isNeutral(colour) || renderer?.kind === '2d') return null
        const key = JSON.stringify(colour)
        const held = luts.get(key)
        if (held) return held
        let look: Cube | null = null
        if (colour.look && colour.amount > 0) {
          const found = looks.get(colour.look.ref)
          if (!found) {
            looks.set(colour.look.ref, 'loading')
            const url =
              colour.look.kind === 'pack'
                ? packFile(apiRef.current, colour.look.ref)
                : apiRef.current.mediaUrl(colour.look.ref)
            if (url) {
              fetch(url)
                .then((r) => (r.ok ? r.text() : Promise.reject(new Error('not found'))))
                .then((txt) => {
                  looks.set(colour.look!.ref, parseCube(txt))
                  if (!gone) scheduleDraw()
                })
                .catch(() => {
                  looks.set(colour.look!.ref, 'failed')
                  if (!gone) scheduleDraw()
                })
              return null
            }
            looks.set(colour.look.ref, 'failed')
          } else {
            if (found === 'loading') return null
            look = found === 'failed' ? null : found
          }
        }
        if (luts.size >= 16) luts.delete(luts.keys().next().value!)
        const lut = { key: `lut:${key}`, data: bakeLut(colour, look) }
        luts.set(key, lut)
        return lut
      }

      const pictures: Pictures = {
        segment: () => thumbPicture,
        overlay: getOverlayPicture,
        lut: (seg) => getLut(seg.colour),
      }
      renderer?.draw(buildFrame(currentDoc, visible, pictures))
      textLayer.update(currentDoc, visible, t)
    }

    const scheduleDraw = () => {
      if (gone || raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        renderNow()
      })
    }

    drawRef.current = scheduleDraw

    apiRef.current
      .thumbnail(reelId)
      .then((res) => {
        if (gone || !res.image) return
        thumbEl.onload = () => {
          thumbReady = true
          scheduleDraw()
        }
        thumbEl.src = res.image
      })
      .catch(() => {})

    const offClock = clock.subscribe(() => {
      if (clock.playing) renderNow()
      else scheduleDraw()
    })

    scheduleDraw()

    return () => {
      gone = true
      drawRef.current = null
      offClock()
      if (raf) cancelAnimationFrame(raf)
      fonts.dispose()
      textLayer.dispose()
      thumbEl.onload = null
      thumbEl.removeAttribute('src')
      for (const { el } of images.values()) {
        el.onload = null
        el.removeAttribute('src')
      }
      images.clear()
      luts.clear()
      looks.clear()
      renderer?.dispose()
      renderer = null
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
      host.replaceChildren()
    }
  }, [reelId, clock])

  useEffect(() => {
    if (hostRef.current) {
      hostRef.current.style.aspectRatio = `${doc.canvas.w} / ${doc.canvas.h}`
    }
    drawRef.current?.()
  }, [doc])

  return (
    <div
      ref={hostRef}
      className={className}
      data-demo-player=""
      style={{
        position: 'relative',
        overflow: 'hidden',
        aspectRatio: `${doc.canvas.w} / ${doc.canvas.h}`,
      }}
    />
  )
}
