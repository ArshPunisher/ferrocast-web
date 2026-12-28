import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Captions, ReelDoc } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import { validateReelDoc } from '../../core/validate'
import {
  cssSize,
  isJoined,
  parseFontMetrics,
  splitNormalizedLines,
  type FontMetrics,
} from '../../player/textlayout'
import { PLAIN_TEXT, addTitleAt } from '../ops'
import { TITLE_GROUPS, type TitlePreset } from './titles'

const SHAPES = [
  { label: '9:16', w: 1080, h: 1920 },
  { label: '1:1', w: 1080, h: 1080 },
  { label: '4:5', w: 1080, h: 1350 },
  { label: '16:9', w: 1920, h: 1080 },
] as const

const EXPECTED_GROUPS = [
  'Hook',
  'Reaction',
  'Lower third',
  'Versus and score',
  'Call to action',
  'Chat',
  'Countdown',
  'Clean',
] as const

interface FontMeasurer {
  metrics: FontMetrics
  measure(text: string, size: number, spacing: number): number
}

function loadTtfMeasurer(relPath: string): FontMeasurer {
  const buf = readFileSync(fileURLToPath(new URL(relPath, import.meta.url)))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const metrics = parseFontMetrics(ab)
  if (!metrics) throw new Error(`Missing font metrics in ${relPath}`)
  const view = new DataView(ab)
  const tables = new Map<string, number>()
  for (let i = 0; i < view.getUint16(4); i++) {
    const at = 12 + i * 16
    const tag = String.fromCharCode(...new Uint8Array(ab, at, 4))
    tables.set(tag, view.getUint32(at + 8))
  }
  const hhea = tables.get('hhea')!
  const hmtx = tables.get('hmtx')!
  const cmap = tables.get('cmap')!
  const numMetrics = view.getUint16(hhea + 34)
  const numCmap = view.getUint16(cmap + 2)

  let subFormat = 0
  let subOffset = 0
  for (let i = 0; i < numCmap; i++) {
    const rec = cmap + 4 + i * 8
    const pid = view.getUint16(rec)
    const eid = view.getUint16(rec + 2)
    const st = cmap + view.getUint32(rec + 4)
    const fmt = view.getUint16(st)
    if (fmt === 12 && (pid === 3 || pid === 0)) {
      subFormat = 12
      subOffset = st
      break
    }
    if (fmt === 4 && !subOffset && (pid === 3 || pid === 0 || eid >= 0)) {
      subFormat = 4
      subOffset = st
    }
  }
  if (!subOffset) throw new Error(`No supported cmap in ${relPath}`)

  const segCount = subFormat === 4 ? view.getUint16(subOffset + 6) / 2 : 0
  const endOff = subOffset + 14
  const startOff = endOff + segCount * 2 + 2
  const deltaOff = startOff + segCount * 2
  const rangeOff = deltaOff + segCount * 2
  const f12Groups = subFormat === 12 ? view.getUint32(subOffset + 12) : 0

  const glyphForCode = (cp: number): number => {
    if (subFormat === 12) {
      for (let i = 0; i < f12Groups; i++) {
        const g = subOffset + 16 + i * 12
        const s = view.getUint32(g)
        const e = view.getUint32(g + 4)
        if (cp >= s && cp <= e) return view.getUint32(g + 8) + (cp - s)
      }
      return 0
    }
    if (cp > 0xffff) return 0
    for (let i = 0; i < segCount; i++) {
      const end = view.getUint16(endOff + i * 2)
      if (cp > end) continue
      const start = view.getUint16(startOff + i * 2)
      if (cp < start) return 0
      const delta = view.getInt16(deltaOff + i * 2)
      const rangeAddr = rangeOff + i * 2
      const range = view.getUint16(rangeAddr)
      if (range === 0) return (cp + delta) & 0xffff
      const g = view.getUint16(rangeAddr + range + (cp - start) * 2)
      return g === 0 ? 0 : (g + delta) & 0xffff
    }
    return 0
  }

  const advance = (glyphId: number): number => {
    const idx = Math.min(glyphId, numMetrics - 1)
    return view.getUint16(hmtx + idx * 4)
  }

  return {
    metrics,
    measure(text: string, size: number, spacing: number): number {
      const scale = cssSize(size, metrics) / metrics.upm
      let sum = 0
      for (const ch of text) {
        const cp = ch.codePointAt(0)!
        const gid = glyphForCode(cp)
        // Fallback 0.7*upm if a symbol glyph is unmapped.
        sum += gid > 0 ? advance(gid) : Math.round(metrics.upm * 0.7)
      }
      return sum * scale + (isJoined(text) ? 0 : spacing * [...text].length)
    },
  }
}

const FONTS: Record<string, FontMeasurer> = {
  Anton: loadTtfMeasurer('../../player/fonts/Anton.ttf'),
  Mukta: loadTtfMeasurer('../../player/fonts/Mukta.ttf'),
}

function presetBox(preset: TitlePreset, canvasW: number, canvasH: number) {
  const font = FONTS[preset.style.font.ref]!
  const k = preset.place.scale
  const cx = preset.place.x * canvasW
  const cy = preset.place.y * canvasH
  const lines = splitNormalizedLines(preset.style.upper ? preset.text.toUpperCase() : preset.text)
  const widths = lines.map(
    (line) => font.measure(line, preset.style.size, preset.style.spacing) * k,
  )
  const totalH = lines.length * preset.style.size * k
  const top = cy - totalH / 2
  const maxW = Math.max(...widths)

  let left = cx - maxW / 2
  let right = cx + maxW / 2
  if (preset.align === 'left') {
    left = cx
    right = cx + maxW
  } else if (preset.align === 'right') {
    left = cx - maxW
    right = cx
  }

  const padX0 = Math.max(preset.style.outline, preset.style.plate?.pad ?? 0)
  const padY0 = padX0
  const padX1 = Math.max(preset.style.outline + preset.style.shadow, preset.style.plate?.pad ?? 0)
  const padY1 = padX1

  const x0 = left - padX0
  const y0 = top - padY0
  const x1 = right + padX1
  const y1 = top + totalH + padY1

  const rad = (preset.place.rotation * Math.PI) / 180
  if (rad === 0) return { minX: x0, minY: y0, maxX: x1, maxY: y1 }
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const corners: [number, number][] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [px, py] of corners) {
    const dx = px - cx
    const dy = py - cy
    const rx = cx + dx * cos - dy * sin
    const ry = cy + dx * sin + dy * cos
    minX = Math.min(minX, rx)
    minY = Math.min(minY, ry)
    maxX = Math.max(maxX, rx)
    maxY = Math.max(maxY, ry)
  }
  return { minX, minY, maxX, maxY }
}

function docForPreset(preset: TitlePreset, w: number, h: number): ReelDoc {
  return {
    v: 1,
    title: preset.label,
    hashtags: [],
    canvas: { w, h, fps: 30 },
    style: null,
    media: { m1: { kind: 'clip', ref: 'a.mp4' } },
    main: [
      {
        id: 's1',
        media: 'm1',
        cam: null,
        in: 0,
        out: Math.max(4000, preset.dur + 200),
        speed: 1,
        volume: 100,
        layout: {
          kind: 'full',
          back: { kind: 'color', color: '#000000' },
          panes: [
            {
              from: 'main',
              crop: { x: 0, y: 0, w: 1, h: 1 },
              dst: { x: 0, y: 0, w, h },
              radius: 0,
            },
          ],
        },
        zooms: [],
        colour: null,
        transition: null,
      },
    ],
    overlays: [],
    texts: [
      {
        id: 't1',
        lane: preset.lane,
        at: 100,
        dur: preset.dur,
        text: preset.text,
        style: structuredClone(preset.style),
        place: {
          x: Math.round(preset.place.x * w),
          y: Math.round(preset.place.y * h),
          scale: preset.place.scale,
          rotation: preset.place.rotation,
        },
        align: preset.align,
        enter: preset.enter,
        enter_dur: preset.enter_dur,
        exit: preset.exit,
        exit_dur: preset.exit_dur,
      },
    ],
    captions: null,
    audio: [],
    loudness: false,
    tracks: [{ id: 'video' }, { id: 'sound' }, { id: `text:${preset.lane}` }],
  }
}

describe('TITLE_GROUPS preset catalog', () => {
  it('defines all 8 groups in order with at least 48 unique built-in gaming titles', () => {
    expect(TITLE_GROUPS.map((g) => g.label)).toEqual([...EXPECTED_GROUPS])
    const all = TITLE_GROUPS.flatMap((g) => g.items)
    expect(all.length).toBeGreaterThanOrEqual(48)

    const ids = new Set<string>()
    for (const p of all) {
      expect(ids.has(p.id), `duplicate id: ${p.id}`).toBe(false)
      ids.add(p.id)
      expect(p.label.trim().length).toBeGreaterThan(0)
      expect(p.style.font.kind).toBe('builtin')
      expect(['Anton', 'Mukta']).toContain(p.style.font.ref)
      expect(p.enter_dur + p.exit_dur).toBeLessThanOrEqual(p.dur)
      expect(p.place.x).toBeGreaterThanOrEqual(0)
      expect(p.place.x).toBeLessThanOrEqual(1)
      expect(p.place.y).toBeGreaterThanOrEqual(0)
      expect(p.place.y).toBeLessThanOrEqual(1)

      const lines = splitNormalizedLines(p.text)
      expect(lines.length).toBeGreaterThanOrEqual(1)
      expect(lines.length).toBeLessThanOrEqual(2)
      expect(p.text).not.toMatch(/[\p{Extended_Pictographic}\uFE0F]/u)
      expect(p.style.plate !== null || p.style.outline >= 5, `${p.id} is hard to read`).toBe(true)
    }
  })

  it('passes validateReelDoc and stays inside safe bounds at 9:16, 1:1, 4:5 and 16:9', () => {
    const issues: string[] = []
    for (const group of TITLE_GROUPS) {
      for (const preset of group.items) {
        for (const shape of SHAPES) {
          const doc = docForPreset(preset, shape.w, shape.h)
          const err = validateReelDoc(doc)
          if (err) issues.push(`${preset.id} [${shape.label}]: validate error: ${err}`)

          const box = presetBox(preset, shape.w, shape.h)
          if (box.minX < 8 || box.maxX > shape.w - 8 || box.minY < 8 || box.maxY > shape.h - 8) {
            issues.push(
              `${preset.id} [${shape.label}]: leaves canvas [${box.minX.toFixed(1)}, ${box.minY.toFixed(1)}, ${box.maxX.toFixed(1)}, ${box.maxY.toFixed(1)}] vs ${shape.w}x${shape.h}`,
            )
          }
          if (shape.label === '9:16') {
            const topLimit = shape.h * 0.12
            const botLimit = shape.h * 0.8
            if (box.minY < topLimit) {
              issues.push(
                `${preset.id} [9:16]: enters top 12% (minY=${box.minY.toFixed(1)} < ${topLimit})`,
              )
            }
            if (box.maxY > botLimit) {
              issues.push(
                `${preset.id} [9:16]: enters bottom 20% (maxY=${box.maxY.toFixed(1)} > ${botLimit})`,
              )
            }
          }
        }
      }
    }
    expect(issues).toEqual([])
  })

  it('adds every title at the playhead, whole on every canvas and short reel', () => {
    for (const shape of [...SHAPES, { label: 'small', w: 720, h: 1280 }]) {
      const doc = { ...docForPreset(TITLE_GROUPS[0]!.items[0]!, shape.w, shape.h), texts: [] }
      doc.tracks = [{ id: 'video' }, { id: 'sound' }]
      for (const preset of [PLAIN_TEXT, ...TITLE_GROUPS.flatMap((g) => g.items)]) {
        for (const at of [0, 3800, 99_000]) {
          const { res, addedId } = addTitleAt(doc, preset, at)
          expect(res.ok, `${preset.id} at ${at} on ${shape.label}`).toBe(true)
          if (!res.ok) continue
          expect(validateReelDoc(res.doc), `${preset.id} at ${at} on ${shape.label}`).toBeNull()
          const added = res.doc.texts.find((t) => t.id === addedId)!
          expect(added.enter_dur + added.exit_dur).toBeLessThanOrEqual(added.dur)
          expect(added.place.scale).toBeCloseTo(Math.min(shape.w, shape.h) / 1080)
          expect(added.place.x).toBe(Math.round(preset.place.x * shape.w))
        }
      }
    }
  })

  it('never puts a new title on the captions', () => {
    const doc = { ...docForPreset(TITLE_GROUPS[0]!.items[0]!, 1080, 1920), texts: [] }
    const captions: Captions = {
      on: true,
      mode: 'colour',
      active: '#ffa424',
      key: '#33d4ff',
      x: 540,
      y: 1300,
      max_words: 3,
      style: { ...structuredClone(PLAIN_TEXT.style), size: 90 },
      words: [],
    }
    for (const y of [300, 960, 1300, 1500]) {
      const with_ = { ...doc, captions: { ...captions, y } }
      for (const preset of TITLE_GROUPS.flatMap((g) => g.items)) {
        const { res, addedId } = addTitleAt(with_, preset, 0)
        if (!res.ok) throw new Error(res.reason)
        const t = res.doc.texts.find((x) => x.id === addedId)!
        const half = (t.text.split('\n').length * t.style.size * t.place.scale) / 2
        const gap = Math.abs(t.place.y - y) - half - captions.style.size / 2
        expect(gap, `${preset.id} with captions at ${y}`).toBeGreaterThan(0)
      }
    }
  })
})
