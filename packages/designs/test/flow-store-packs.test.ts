import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  MAX_FERRODESIGN_BYTES,
  MAX_FERRODESIGN_MEDIA_BYTES,
  designMediaIds,
  resolveSound,
  type AlertDesign,
  type BuiltinSound,
  type Design,
  type Media,
  parseFerrodesignEntries,
  validateDesign,
  type Scene,
  type Widget,
} from '@ferrocast/api'
import { importEntries } from '@ferrocast/api/demo'
import { describe, expect, it } from 'vitest'
import { FLOW_STORE_PACKS } from '../src/store-packs/flow'
import { VERTICAL_SPECS } from '../src/store-packs/flow/vertical'
import { SHIPPED_FONTS, fitSize } from '../src/store-packs/flow/build'
import { parseGrid, subtract } from '../src/store-packs/flow/grid'
import { STORE_MEDIA_DIR, buildStorePackExport } from '../src/store-packs/export'

const REQUIRED_SCENES = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending'] as const

const cfg = (w: Widget): Record<string, unknown> => w.config as unknown as Record<string, unknown>
const isCam = (w: Widget): boolean => w.kind === 'layer' && cfg(w)['type'] === 'webcam'
const overlaps = (a: Widget, b: Widget): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** A layer that hides what is under it (a picture, a clip, a filled shape) rather than a stroke. */
function isOpaque(w: Widget): boolean {
  if (w.kind !== 'layer') return false
  const c = cfg(w)
  if (c['type'] === 'video' || c['type'] === 'image') return true
  if (c['type'] !== 'shape') return false
  const fill = c['fill']
  if (typeof fill !== 'string' || fill === 'transparent') return false
  // `#rrggbbaa` with alpha 0 draws nothing.
  return !(fill.length === 9 && fill.endsWith('00'))
}

/** Layers that hide a camera: opaque and over it, or opaque and under it (except its own mat). */
function cameraHits(s: Scene): string[] {
  const hits: string[] = []
  for (const cam of s.layers.filter(isCam)) {
    for (const w of s.layers) {
      if (w === cam || !isOpaque(w) || !overlaps(w, cam) || w.id === 'cam-mat') continue
      hits.push(`${w.id} hides camera ${cam.id}`)
    }
  }
  return hits
}

function hasAltRef(d: Design): boolean {
  if (d.kind !== 'alert') return false
  return JSON.stringify(d.content).includes('"alt_ref"')
}

describe('grid layout maps', () => {
  it('turns cells into 1920x1080 boxes and refuses bad maps', () => {
    const g = parseGrid('T 0 0 15 1;C 16 2 31 8')
    expect(g.T[0]).toEqual([0, 0, 960, 240])
    expect(g.C[0]).toEqual([960, 240, 960, 840])
    expect(() => parseGrid('T 0 0 32 1')).toThrow(/outside/)
    expect(() => parseGrid('Q 0 0 1 1')).toThrow(/bad rectangle/)
    expect(() => parseGrid('T 0 0 1')).toThrow(/bad rectangle/)
  })

  it('cuts a hole out of a box', () => {
    const parts = subtract([0, 0, 100, 100], [40, 40, 20, 20])
    expect(parts.reduce((s, r) => s + r[2] * r[3], 0)).toBe(100 * 100 - 20 * 20)
    expect(subtract([0, 0, 10, 10], [50, 50, 5, 5])).toEqual([[0, 0, 10, 10]])
  })

  it('the camera check catches a layer over the camera (self check)', () => {
    const cam = {
      id: 'cam',
      kind: 'layer',
      x: 100,
      y: 100,
      w: 400,
      h: 300,
      config: { type: 'webcam' },
    }
    const band = {
      id: 'band',
      kind: 'layer',
      x: 0,
      y: 350,
      w: 800,
      h: 100,
      config: { type: 'shape', fill: '#000' },
    }
    const frame = {
      id: 'frame',
      kind: 'layer',
      x: 90,
      y: 90,
      w: 420,
      h: 320,
      config: { type: 'shape', fill: 'transparent' },
    }
    expect(cameraHits({ layers: [cam, band, frame] } as unknown as Scene)).toEqual([
      'band hides camera cam',
    ])
  })

  it('fits a title in its box', () => {
    const size = fitSize('Stream starting', [0, 0, 900, 240], 200, true)
    expect(size).toBeGreaterThan(40)
    expect(size).toBeLessThanOrEqual(200)
  })
})

describe('Flow store packs', () => {
  it('has at least one pack, with unique ids', () => {
    expect(FLOW_STORE_PACKS.length).toBeGreaterThan(0)
    expect(new Set(FLOW_STORE_PACKS.map((p) => p.id)).size).toBe(FLOW_STORE_PACKS.length)
  })

  it('has a complete one-sentence description on every pack (no cut-off words)', () => {
    for (const pack of FLOW_STORE_PACKS) {
      const d = pack.description
      // A description that was sliced mid-word ends in a dangling article or preposition, or a
      // fragment such as "..., a." / "around the." before the closing sentence.
      expect(d, pack.id).toMatch(/[.!]$/)
      expect(d, pack.id).not.toMatch(
        /\b(a|an|the|of|and|with|over|in|on|to|by|at|from|into)\.(\s|$)/i,
      )
      expect(d.length, pack.id).toBeGreaterThan(30)
      expect(d.length, pack.id).toBeLessThanOrEqual(160)
      // The longest generic filler is the shared closing sentence; the part before it must be real prose.
      const lead = d.replace(/\s*Moving scenes and alerts\.$/, '')
      expect(lead, pack.id).toMatch(/[.!]$/)
      expect(lead.split(' ').pop()!.replace(/[.!]$/, '').length, pack.id).toBeGreaterThan(2)
    }
  })

  it('gives every pack its own vertical layout (no two share the same maps)', () => {
    const seen = new Map<string, string>()
    for (const pack of FLOW_STORE_PACKS) {
      const v = VERTICAL_SPECS[pack.id]
      expect(v, pack.id).toBeDefined()
      const key = JSON.stringify([v!.layout, v!.align])
      expect(seen.get(key), `${pack.id} repeats ${seen.get(key)}`).toBeUndefined()
      seen.set(key, pack.id)
    }
    expect(Object.keys(VERTICAL_SPECS).sort()).toEqual(FLOW_STORE_PACKS.map((p) => p.id).sort())
  })

  for (const pack of FLOW_STORE_PACKS) {
    describe(pack.id, () => {
      const theme = pack.layouts.landscape
      const scenes: Scene[] = theme.content.scenes
      const vscenes: Scene[] = pack.layouts.vertical.content.scenes
      /** Both canvases: the same rules hold on each. */
      const canvases = [
        ['landscape', scenes, 1920, 1080],
        ['vertical', vscenes, 1080, 1920],
      ] as const

      it('draws every scene a theme needs, 1920x1080', () => {
        for (const key of REQUIRED_SCENES) expect(scenes.some((s) => s.key === key)).toBe(true)
        for (const s of scenes) expect([s.width, s.height]).toEqual([1920, 1080])
      })

      for (const [tag, ss, cw, ch] of canvases) {
        it(`keeps title, subtitle, socials, countdown and labels 48 px inside the ${tag} frame`, () => {
          const TEXTISH = new Set(['title', 'sub', 'socials', 'timer', 'latest', 'goal'])
          let seen = 0
          for (const sc of ss) {
            for (const l of sc.layers.filter((w) => TEXTISH.has(w.id))) {
              seen += 1
              const where = `${pack.id} ${tag} ${sc.key} ${l.id}`
              expect(l.x, where).toBeGreaterThanOrEqual(48)
              expect(l.y, where).toBeGreaterThanOrEqual(48)
              expect(l.x + l.w, where).toBeLessThanOrEqual(cw - 48)
              expect(l.y + l.h, where).toBeLessThanOrEqual(ch - 48)
            }
          }
          expect(seen, pack.id).toBeGreaterThan(4)
        })
      }

      for (const [tag, ss] of canvases) {
        it(`gives the ${tag} just-chatting art a real strip (at least 300 px thick)`, () => {
          const art = ss
            .find((sc) => sc.key === 'just_chatting')!
            .layers.find((l) => l.id === 'side-art')
          expect(art, pack.id).toBeDefined()
          expect(Math.min(art!.w, art!.h), pack.id).toBeGreaterThanOrEqual(300)
        })
      }

      for (const [tag, ss] of canvases) {
        it(`keeps the ${tag} chat text readable on its plate (contrast at least 4.5)`, () => {
          const chat = ss.find((sc) => sc.key === 'just_chatting')!
          const plate = chat.layers.find((l) => l.id === 'chat-plate')
          const text = chat.layers.find((l) => l.id === 'chat')
          expect(plate, pack.id).toBeDefined()
          expect(text, pack.id).toBeDefined()
          const lum = (hex: string): number => {
            const c = [1, 3, 5].map((i) => {
              const v = parseInt(hex.slice(i, i + 2), 16) / 255
              return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
          }
          const fill = String(cfg(plate!)['fill'])
          const fg = String((cfg(text!)['style'] as { text: string }).text)
          const [a, b] = [lum(fill), lum(fg)].sort((x, y) => y - x)
          expect((a! + 0.05) / (b! + 0.05), pack.id).toBeGreaterThanOrEqual(4.5)
        })
      }

      for (const [tag, ss] of canvases) {
        it(`puts the ${tag} in-game socials on a plate that reads over any game feed`, () => {
          const game = ss.find((sc) => sc.key === 'in_game')!
          const plate = game.layers.find((l) => l.id === 'socials-plate')
          const text = game.layers.find((l) => l.id === 'socials')
          // A pack whose in-game map has no S cell shows no socials, so there is nothing to plate.
          if (!text) return expect(plate, pack.id).toBeUndefined()
          expect(plate, pack.id).toBeDefined()
          // The text sits inside the plate, and the plate is 48 px inside the frame like the text.
          expect(text!.x, pack.id).toBeGreaterThanOrEqual(plate!.x)
          expect(text!.y, pack.id).toBeGreaterThanOrEqual(plate!.y)
          expect(text!.x + text!.w, pack.id).toBeLessThanOrEqual(plate!.x + plate!.w)
          expect(text!.y + text!.h, pack.id).toBeLessThanOrEqual(plate!.y + plate!.h)
          expect(plate!.x, pack.id).toBeGreaterThanOrEqual(48)
          expect(plate!.x + plate!.w, pack.id).toBeLessThanOrEqual(game.width - 48)
          const lum = (rgb: number[]): number => {
            const c = rgb.map((v) => {
              const x = v / 255
              return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
          }
          const rgb = (hex: string): number[] =>
            [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16))
          const fill = String(cfg(plate!)['fill'])
          const alpha = fill.length >= 9 ? parseInt(fill.slice(7, 9), 16) / 255 : 1
          const fg = lum(rgb(String(cfg(text!)['color'])))
          // The plate is see-through: check it over the worst game feeds, pure white and pure black.
          for (const feed of [0, 255]) {
            const bg = lum(rgb(fill).map((v) => v * alpha + feed * (1 - alpha)))
            const [hi, lo] = [bg, fg].sort((x, y) => y - x)
            expect((hi! + 0.05) / (lo! + 0.05), `${pack.id} over ${feed}`).toBeGreaterThanOrEqual(
              4.5,
            )
          }
        })
      }

      for (const [tag, ss] of canvases) {
        it(`gives the ${tag} follower card room for a 19-character name`, () => {
          const game = ss.find((sc) => sc.key === 'in_game')!
          const card = game.layers.find((l) => l.id === 'latest')
          if (!card) return
          const template = String(cfg(card)['template'])
          // About 16 px a character at 24 px type, plus the label's padding and border.
          const need = (template.replace('{value}', '').length + 19) * 16 + 52
          expect(card.w, `${pack.id} ${template}`).toBeGreaterThanOrEqual(need)
          expect(card.x, pack.id).toBeGreaterThanOrEqual(48)
          expect(card.x + card.w, pack.id).toBeLessThanOrEqual(game.width - 48)
          for (const cam of game.layers.filter(isCam))
            expect(overlaps(card, cam), `${pack.id} card over camera`).toBe(false)
        })

        it(`leaves no empty band on the ${tag} in-game scene`, () => {
          const game = ss.find((sc) => sc.key === 'in_game')!
          const content = game.layers.filter((l) => ['latest', 'goal', 'socials'].includes(l.id))
          for (const band of game.layers.filter((l) => l.id.startsWith('band-')))
            expect(
              content.some((c) => overlaps(band, c)),
              `${pack.id} ${band.id}`,
            ).toBe(true)
        })
      }

      it('uses a current alert sound, not a retired one', () => {
        const look = (pack.alert as AlertDesign).content.events.follow!.variations[0]!.look
        const id = look.sound.builtin as BuiltinSound
        expect(id, pack.id).toBeTruthy()
        expect(resolveSound(id), pack.id).toBe(id)
      })

      it('passes the engine checks and every file it uses is bundled and exact', () => {
        for (const d of pack.designs) expect(validateDesign(d)).toBeNull()
        const ids = new Set(pack.designs.flatMap((d) => designMediaIds(d)))
        expect(ids.size).toBeGreaterThan(0)
        expect(new Set(pack.media.map((m) => m.sha256))).toEqual(ids)
        for (const m of pack.media) {
          const bytes = readFileSync(join(STORE_MEDIA_DIR, m.file))
          expect(createHash('sha256').update(bytes).digest('hex')).toBe(m.sha256)
          expect(bytes.length).toBe(m.bytes)
          expect(bytes.length).toBeLessThanOrEqual(MAX_FERRODESIGN_MEDIA_BYTES)
          expect(m.file).toBe(
            `${pack.id}/${m.sha256}.${m.mime === 'image/jpeg' ? 'jpg' : m.mime.split('/')[1]}`,
          )
        }
      })

      it('stays inside the store limits', () => {
        const built = buildStorePackExport(pack)
        expect(built.archiveBytes.length).toBeLessThanOrEqual(MAX_FERRODESIGN_BYTES)
        const entries = parseFerrodesignEntries(built.archiveBytes)
        expect(Object.keys(entries).length).toBeLessThanOrEqual(300)
        for (const d of built.archive.designs) {
          expect(JSON.stringify(d).length).toBeLessThanOrEqual(64 * 1024)
        }
        for (const s of scenes) {
          expect(s.layers.length).toBeLessThanOrEqual(40)
          expect(
            s.layers.filter((l) => l.kind === 'layer' && cfg(l)['type'] === 'video').length,
          ).toBeLessThanOrEqual(2)
        }
      })

      it('imports like a user would: every design saves, and the clips land in the media library', async () => {
        const built = buildStorePackExport(pack)
        const entries = parseFerrodesignEntries(built.archiveBytes)
        const saved: Design[] = []
        const added: Media['kind'][] = []
        let n = 0
        const report = await importEntries(entries, {
          newId: () => `imp-${++n}`,
          now: () => 1_700_000_000_000,
          addMedia: (name, blob, kind) => {
            added.push(kind)
            return { id: `m-${added.length}`, name, kind, size: blob.size } as unknown as Media
          },
          save: (d) => {
            saved.push(d)
          },
        })
        expect(report.notes).toEqual([])
        expect(report.media_files).toBe(pack.media.length)
        expect(saved).toHaveLength(pack.designs.length)
        expect(added.length).toBe(pack.media.length)
        // The saved designs name the library's ids, not the bundled digests.
        const left = saved
          .flatMap((d) => designMediaIds(d))
          .filter((id) => /^[0-9a-f]{64}$/.test(id))
        expect(left).toEqual([])
      })

      it('never puts anything opaque over a camera frame, on either canvas', () => {
        for (const s of [...scenes, ...vscenes])
          expect(cameraHits(s), `${pack.id}/${s.width}/${s.key}`).toEqual([])
      })

      it('has a vertical theme: five scenes, all taller than wide, the same clips-per-scene limits', () => {
        const v = pack.layouts.vertical
        expect(v.id).toBe(`store.${pack.id}.theme-vertical`)
        for (const key of REQUIRED_SCENES) expect(vscenes.some((s) => s.key === key)).toBe(true)
        for (const s of vscenes) {
          expect([s.width, s.height], `${pack.id}/${s.key}`).toEqual([1080, 1920])
          expect(s.layers.length).toBeLessThanOrEqual(40)
          expect(
            s.layers.filter((l) => l.kind === 'layer' && cfg(l)['type'] === 'video').length,
          ).toBeLessThanOrEqual(2)
        }
        expect(pack.designs).toContain(v)
        expect(buildStorePackExport(pack).metadata.hasVerticalLayout).toBe(true)
      })

      it('never lets the vertical text blocks of a scene overlap each other', () => {
        const TEXT = new Set(['title', 'sub', 'timer', 'socials'])
        for (const sc of vscenes) {
          const t = sc.layers.filter((l) => TEXT.has(l.id))
          for (const [i, a] of t.entries())
            for (const b of t.slice(i + 1))
              expect(overlaps(a, b), `${pack.id}/${sc.key}: ${a.id} over ${b.id}`).toBe(false)
        }
      })

      it('uses 9:16 cuts of the art in the vertical scenes (not the landscape clips)', () => {
        const landscapeClips = new Set(
          scenes.flatMap((sc) =>
            sc.layers.filter((l) => cfg(l)['type'] === 'video').map((l) => cfg(l)['media']),
          ),
        )
        for (const sc of vscenes)
          for (const l of sc.layers.filter((w) => w.kind === 'layer' && cfg(w)['type'] === 'video'))
            expect(landscapeClips.has(cfg(l)['media']), `${pack.id}/${sc.key}`).toBe(false)
      })

      it('uses shipped fonts, or asks for the version that ships them', () => {
        const used = new Set<string>()
        for (const s of scenes)
          for (const w of s.layers) {
            const f = w.kind === 'layer' ? cfg(w)['font'] : undefined
            if (typeof f === 'string') used.add(f)
          }
        const missing = [...used].filter((f) => !SHIPPED_FONTS.includes(f))
        const min = buildStorePackExport(pack).metadata.min_app_version
        // The alert's Mac copy (`alt_ref`) needs 4.1 too: older apps would show a black box.
        const needsNew = missing.length > 0 || pack.designs.some((d) => hasAltRef(d))
        // A pack whose alert draws a Ferrocast character needs 4.2, the first app that has them.
        const character =
          pack.alert.content.events.follow?.variations[0]?.look.media.kind === 'graphic'
        expect(min).toBe(character ? '4.2.0' : needsNew ? '4.1.0' : '4.0.0')
      })
    })
  }
})

describe('Flow media records', () => {
  const read = (name: string): Record<string, unknown> =>
    JSON.parse(readFileSync(join(__dirname, '..', 'scripts', name), 'utf8')) as Record<
      string,
      unknown
    >
  type Source = {
    files: Record<string, string>
    orig: Record<string, string>
    delogo: Record<string, boolean>
  }
  const sources = read('flow-sources.json')['packs'] as Record<string, Source>
  type Key = Record<string, number | Record<string, number>>
  const keys = read('flow-alert-keys.json') as Record<string, Key>

  for (const pack of FLOW_STORE_PACKS) {
    it(`${pack.id}: source files and delogo are recorded, so originals can be swapped in`, () => {
      const src = sources[pack.id]
      expect(src, 'add the pack to scripts/flow-sources.json').toBeDefined()
      for (const kind of Object.keys(src?.files ?? {})) {
        expect(src?.files[kind]).toMatch(/\.mp4$/)
        expect(src?.orig[kind], `${kind} needs an _orig file`).toMatch(/_orig\.mp4$/)
        expect(typeof src?.delogo[kind]).toBe('boolean')
      }
      expect(src?.files['loop']).toBeDefined()
      expect(src?.files['alert']).toBeDefined()
    })
  }

  it('alert key settings are numbers, with the floor below the top', () => {
    for (const [id, over] of Object.entries(keys)) {
      for (const v of Object.values(over))
        for (const n of typeof v === 'number' ? [v] : Object.values(v))
          expect(Number.isFinite(n)).toBe(true)
      const k = { ...keys['default'], ...over }
      expect(Number(k['top']), id).toBeGreaterThan(Number(k['floor']))
    }
  })

  it('every key override belongs to a known pack', () => {
    const ids = new Set(FLOW_STORE_PACKS.map((p) => p.id))
    for (const id of Object.keys(keys)) if (id !== 'default') expect(ids.has(id), id).toBe(true)
  })
})
