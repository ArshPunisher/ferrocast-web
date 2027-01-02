// Reels in the demo engine, matching the contract (ferrocast/docs/plan/REELS.md): moments found
// in a pretend recording, decisions, saves with a `rev`, export into the clips folder, and
// resource packs. Jobs share the clips queue. Nothing is ever sent anywhere.
//
// Tests and screenshots switch states with the public fields below.

import type {
  Captions,
  Crop,
  ImportedMedia,
  Layout,
  PackView,
  Reel,
  ReelDoc,
  ReelStyle,
  ReelSummary,
  ReelsOverview,
  Word,
} from '../../reels'
import { layoutMain } from '../../reels'
import type { ClipJob } from '../../clips'
import type { SpeechModel } from '../../studio-engine'
import { HttpError } from '../http-error'
import { demoThumb, type DemoClips } from './clips'
import { NOT_MINE, clone, type Routed } from './host'

export interface ReelsHost {
  now(): number
  clips: DemoClips
  pro(): boolean
}

const MB = 1024 * 1024

type Why = ReelSummary['why']
const MOMENTS: [title: string, secs: number, at: number, why: Why, words: string][] = [
  [
    'No way he hit that',
    24,
    812,
    [
      { kind: 'chat_spike', label: 'Chat went 6 times faster' },
      { kind: 'loud', label: 'You got loud' },
    ],
    'no way he hit that shot',
  ],
  [
    'Gate goes down',
    31,
    1490,
    [{ kind: 'clip_that', label: 'You said clip that' }],
    'the gate is going down',
  ],
  ['Chat loses it', 18, 2011, [{ kind: 'laugh', label: 'Big laugh' }], 'chat look at this one'],
  [
    'Clutch with 4 HP',
    42,
    2604,
    [{ kind: 'words', label: 'You said let us go' }],
    'four health and still standing',
  ],
  [
    'Raid from Kavya',
    22,
    3310,
    [{ kind: 'raid', label: 'Kavya raided with 140 viewers' }],
    'welcome in everyone thank you',
  ],
]

/** Where the webcam sits inside the recording. */
const CAM_AREA: Crop = { x: 0.75, y: 0.72, w: 0.25, h: 0.28 }

/** A found moment starts with the cam on top and the game below, or the game alone. */
function firstLayout(cam: boolean): Layout {
  if (!cam)
    return {
      kind: 'full',
      back: { kind: 'blur' },
      panes: [
        {
          from: 'main',
          crop: { x: 0, y: 0, w: 1, h: 1 },
          dst: { x: 0, y: 656, w: 1080, h: 608 },
          radius: 24,
        },
      ],
    }
  return {
    kind: 'split',
    back: { kind: 'color', color: '#0c1218' },
    panes: [
      {
        from: 'main',
        crop: { x: 0.247, y: 0, w: 0.506, h: 1 },
        dst: { x: 0, y: 720, w: 1080, h: 1200 },
        radius: 0,
      },
      { from: 'main', crop: { ...CAM_AREA }, dst: { x: 0, y: 0, w: 1080, h: 720 }, radius: 0 },
    ],
  }
}

function words(text: string, dur: number): Word[] {
  const list = text.split(' ')
  const each = Math.min(500, Math.floor(dur / list.length))
  return list.map((w, i) => ({ at: i * each, end: (i + 1) * each, text: w }))
}

function captions(list: Word[]): Captions {
  return {
    on: true,
    mode: 'colour',
    active: '#ffa424',
    key: '#33d4ff',
    x: 540,
    y: 1344,
    max_words: 3,
    style: {
      font: { kind: 'builtin', ref: 'Anton' },
      size: 150,
      colour: '#ffffff',
      outline: 8,
      outline_colour: '#0c1218',
      shadow: 0,
      shadow_colour: '#000000',
      plate: null,
      spacing: 0,
      upper: true,
    },
    words: list,
  }
}

function pack(id: string, name: string, bytes: number, counts: PackView['counts']): PackView {
  return {
    id,
    name,
    about: name,
    licences: ['CC0-1.0'],
    version: '1.0.0',
    bytes,
    counts,
    state: 'none',
    assets: [],
  }
}

export class DemoReels {
  /** States to switch on: FFmpeg, the speech model, Essentials. */
  ffmpegReady = true
  speechReady = true
  essentialsReady = true
  /** What "Find moments" does. */
  findResult: 'ok' | 'none' | 'fail' = 'ok'
  /** A reel's preview copies still have to be made. */
  proxyMissing = false
  private proxied = new Set<string>()
  /** The next pack install fails like a dropped download. */
  packFails = false
  private reels: Reel[] = []
  private packList: PackView[] = [
    pack('essentials', 'Essentials', 42 * MB, { fonts: 6, sounds: 40, stickers: 24, looks: 8 }),
    pack('memes', 'Meme sounds', 18 * MB, { sounds: 60 }),
    pack('stickers', 'Animated stickers', 96 * MB, { stickers: 80 }),
    pack('frames', 'Game frames', 130 * MB, { overlays: 14, looks: 4 }),
  ]
  private media: ImportedMedia[] = []
  private styles: ReelStyle[] = []
  private model: SpeechModel = { id: 'base', label: 'Fast', mb: 60, state: 'missing' }
  private seq = 0

  constructor(private readonly host: ReelsHost) {
    this.packList[0]!.state = 'installed'
    this.packList[1]!.state = 'update'
  }

  /** As if another window saved this reel: the next save with the old `rev` is a 409. */
  touch(id: string): void {
    this.find(id).rev++
  }

  private find(id: string): Reel {
    const r = this.reels.find((x) => x.id === id)
    if (!r) throw new HttpError(404, 'reel_not_found', "That reel isn't there any more.", 'Reload.')
    return r
  }

  private summary(r: Reel): ReelSummary {
    const { doc, ...rest } = r
    void doc
    return clone(rest)
  }

  private hasModel(): boolean {
    return this.speechReady || this.model.state === 'ready'
  }

  private overview(): ReelsOverview {
    return {
      reels: this.reels.map((r) => this.summary(r)),
      ffmpeg_ready: this.ffmpegReady,
      speech_ready: this.hasModel(),
      essentials_ready: this.essentialsReady,
    }
  }

  private make(clip: string, i: number): Reel {
    const [title, secs, at, why, said] = MOMENTS[i % MOMENTS.length]!
    const id = `reel-${++this.seq}`
    const dur = secs * 1000
    // One moment has no webcam in the picture.
    const cam = i !== 3
    const doc: ReelDoc = {
      v: 1,
      title,
      hashtags: [],
      canvas: { w: 1080, h: 1920, fps: 60 },
      style: null,
      media: { rec: { kind: 'clip', ref: clip } },
      main: [
        {
          id: 's1',
          media: 'rec',
          cam: null,
          ...(cam ? { cam_area: { ...CAM_AREA } } : {}),
          in: at * 1000,
          out: at * 1000 + dur,
          speed: 1,
          volume: 100,
          layout: firstLayout(cam),
          zooms: [],
          colour: null,
          transition: null,
        },
      ],
      overlays: [],
      texts: [],
      captions: this.hasModel() ? captions(words(said, dur)) : null,
      audio: [],
      loudness: true,
    }
    return {
      id,
      rev: 1,
      title,
      dur,
      keep: null,
      why: clone(why),
      score: 95 - i * 7,
      source: { clip, at: at * 1000 },
      exported: null,
      updated: this.host.now(),
      doc,
    }
  }

  private findMoments(body: unknown): ClipJob {
    const clip = String((body as { clip?: unknown })?.clip ?? '')
    this.host.clips.thumbOf(clip)
    this.needsFfmpeg()
    const outcome = this.findResult
    return this.host.clips.start('find', `Find moments in ${clip}`, (job) => {
      if (outcome === 'fail') {
        job.state = 'failed'
        job.finished = this.host.now()
        job.error = {
          message: "Ferrocast couldn't read that recording.",
          hint: 'Check the file plays, then try again.',
        }
        return
      }
      if (outcome === 'none') return
      this.reels = this.reels.filter((r) => r.source?.clip !== clip || r.keep === true)
      for (let i = 0; i < MOMENTS.length; i++) this.reels.push(this.make(clip, i))
    })
  }

  private save(id: string, body: unknown): Reel {
    const r = this.find(id)
    const b = body as { doc?: ReelDoc; rev?: number }
    if (!b.doc) throw new HttpError(400, 'invalid', 'Send { doc, rev }.')
    if (b.rev !== r.rev)
      throw new HttpError(
        409,
        'reel_changed',
        'This reel was changed somewhere else.',
        'Load it again.',
      )
    if (JSON.stringify(r.doc) !== JSON.stringify(b.doc)) r.exported = null
    r.doc = clone(b.doc)
    r.title = r.doc.title
    r.dur = layoutMain(r.doc.main).total
    r.rev++
    r.updated = this.host.now()
    return clone(r)
  }

  private needsFfmpeg(): void {
    if (!this.ffmpegReady)
      throw new HttpError(422, 'ffmpeg_missing', "FFmpeg isn't installed.", 'Get it first.')
  }

  /** A reel made by hand: the first minute of a recording, or a whole document. */
  private create(body: unknown): Reel {
    const b = body as { clip?: string; doc?: ReelDoc }
    let r: Reel
    if (b?.doc) {
      r = { ...this.make('', 0), doc: clone(b.doc), title: b.doc.title, source: null }
    } else if (b?.clip) {
      this.host.clips.thumbOf(b.clip)
      r = this.make(b.clip, 0)
      r.doc = { ...r.doc, title: b.clip.replace(/\.[^.]+$/, ''), captions: null }
      r.doc.main[0] = { ...r.doc.main[0]!, in: 0, out: 60_000 }
      r = { ...r, title: r.doc.title, source: { clip: b.clip, at: 0 } }
    } else throw new HttpError(400, 'invalid', 'Send { clip } or { doc }.')
    r = { ...r, dur: layoutMain(r.doc.main).total, keep: true, why: [], score: 0 }
    this.reels.push(r)
    return clone(r)
  }

  /** The part of each source the main track uses, camera files too. */
  private parts(r: Reel): Record<string, { from: number; to: number }> {
    const out: Record<string, { from: number; to: number }> = {}
    const add = (media: string, from: number, to: number) => {
      const p = out[media]
      out[media] = { from: Math.min(from, p?.from ?? from), to: Math.max(to, p?.to ?? to) }
    }
    for (const s of r.doc.main) {
      add(s.media, s.in, s.out)
      const cam = s.cam
      if (cam) add(cam.media, Math.max(0, s.in - cam.offset), Math.max(0, s.out - cam.offset))
    }
    return out
  }

  private peaks(id: string, media: string): unknown {
    const p = this.parts(this.find(id))[media]
    if (!p) throw new HttpError(404, 'not_found', "That file isn't in this reel.", 'Reload.')
    // Talk, a pause now and then, and one loud moment: the same every time.
    const peaks = Array.from({ length: Math.ceil(((p.to - p.from) / 1000) * 50) }, (_, i) => {
      const talk = Math.sin(i / 37) > -0.8 ? 26 + 18 * Math.abs(Math.sin(i * 1.7)) : 3
      return Math.round(Math.min(100, talk + (i % 900 > 700 && i % 900 < 780 ? 40 : 0)))
    })
    return { rate: 50, from: p.from, peaks }
  }

  private export(id: string, body: unknown): ClipJob {
    const r = this.find(id)
    this.needsFfmpeg()
    const { name, height: h } = (body ?? {}) as { name?: unknown; height?: unknown }
    const { w: cw, h: ch } = r.doc.canvas
    const height = typeof h === 'number' ? h : ch
    const width = Math.round((cw * height) / ch / 2) * 2
    const stem = typeof name === 'string' && name.trim() ? name.trim() : 'Reel'
    const rev = r.rev
    return this.host.clips.start('export', `Export ${r.title}`, (job) => {
      job.output = this.host.clips.add(stem, 'edit', {
        duration_ms: r.dur,
        width,
        height,
        has_audio: true,
        has_video: true,
      })
      if (r.rev === rev) r.exported = job.output
    })
  }

  private smart(id: string): { titles: string[]; hashtags: string[] } {
    const r = this.find(id)
    if (!this.host.pro())
      throw new HttpError(402, 'pro_required', 'Smart titles are part of Ferrocast Pro.')
    return {
      titles: [`${r.title}!`, `Wait for it: ${r.title}`, 'You will not believe this one'],
      hashtags: ['gaming', 'clutch'],
    }
  }

  private install(id: string): ClipJob {
    const p = this.packList.find((x) => x.id === id)
    if (!p) throw new HttpError(404, 'pack_not_found', "That pack isn't in the list.", 'Reload.')
    const fails = this.packFails
    this.packFails = false
    return this.host.clips.start('pack', p.name, (job) => {
      if (fails) {
        job.state = 'failed'
        job.finished = this.host.now()
        job.error = {
          message: "The download didn't finish.",
          hint: 'Check your internet connection, then try again.',
        }
        return
      }
      p.state = 'installed'
      if (p.id === 'essentials') this.essentialsReady = true
    })
  }

  private addMedia(body: unknown): ImportedMedia {
    const file = body instanceof FormData ? body.get('file') : null
    if (!(file instanceof Blob))
      throw new HttpError(400, 'invalid', 'Send a file.', 'Pick a file to add.')
    const name = file instanceof File ? file.name : 'file'
    const ext = name.split('.').pop()?.toLowerCase() ?? ''
    const kind = ['mp4', 'mov'].includes(ext)
      ? 'video'
      : ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)
        ? 'image'
        : ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)
          ? 'sound'
          : ['ttf', 'otf'].includes(ext)
            ? 'font'
            : null
    if (!kind)
      throw new HttpError(
        415,
        'unsupported_type',
        `"${name}" isn't a type Ferrocast can use.`,
        'Use a video, a picture, a sound or a font.',
      )
    const m: ImportedMedia = { id: name, name, kind }
    this.media = [m, ...this.media.filter((x) => x.id !== name)]
    return clone(m)
  }

  private removeMedia(id: string): undefined {
    const m = this.media.find((x) => x.id === id)
    if (!m) throw new HttpError(404, 'not_found', "That file isn't there any more.", 'Reload.')
    const used = this.reels.find((r) =>
      Object.values(r.doc.media).some((x) => x.kind === 'import' && x.ref === id),
    )
    if (used)
      throw new HttpError(
        409,
        'file_in_use',
        `"${m.name}" is used in the reel "${used.title}".`,
        'Take it out of that reel first.',
      )
    this.media = this.media.filter((x) => x.id !== id)
    return undefined
  }

  private proxy(method: string, id: string): unknown {
    const r = this.find(id)
    if (method === 'POST')
      return this.host.clips.start('proxy', `Preview of ${r.title}`, () => {
        this.proxied.add(id)
      })
    if (this.proxyMissing && !this.proxied.has(id)) return { media: {} }
    const media = Object.entries(this.parts(r)).map(([k, p]) => [k, { ...p, w: 1280, h: 720 }])
    return { media: Object.fromEntries(media) }
  }

  private packsRoute(method: string, id: string | undefined, n: number): Routed {
    if (n === 2 && method === 'GET') {
      const used = this.packList.filter((p) => p.state !== 'none').reduce((s, p) => s + p.bytes, 0)
      return { packs: clone(this.packList), used_bytes: used }
    }
    if (n === 3 && id && method === 'POST') return this.install(id)
    if (n === 3 && id && method === 'DELETE') {
      const p = this.packList.find((x) => x.id === id)
      if (p) p.state = 'none'
      if (id === 'essentials') this.essentialsReady = false
      return undefined
    }
    return NOT_MINE
  }

  route(method: string, seg: string[], body: unknown): Routed {
    if (seg[0] === 'speech' && seg[1] === 'models') {
      if (method === 'POST') this.model = { ...this.model, state: 'ready' }
      return [clone(this.model)]
    }
    if (seg[0] !== 'reels') return NOT_MINE
    const [, a, b] = seg
    const n = seg.length
    if (n === 1 && method === 'GET') return this.overview()
    if (n === 1 && method === 'POST') return this.create(body)
    if (n === 2 && a === 'find' && method === 'POST') return this.findMoments(body)
    if (a === 'media') {
      if (n === 2 && method === 'GET') return { media: clone(this.media) }
      if (n === 2 && method === 'POST') return this.addMedia(body)
      if (n === 3 && b && method === 'DELETE') return this.removeMedia(b)
      return NOT_MINE
    }
    if (a === 'packs') return this.packsRoute(method, b, n)
    if (a === 'styles' && n === 2) {
      if (method === 'PUT') this.styles = clone((body as { styles: ReelStyle[] }).styles)
      return { styles: clone(this.styles) }
    }
    if (!a) return NOT_MINE
    if (n === 2) {
      if (method === 'GET') return clone(this.find(a))
      if (method === 'PUT') return this.save(a, body)
      if (method === 'DELETE') {
        this.find(a)
        this.reels = this.reels.filter((x) => x.id !== a)
        return undefined
      }
    }
    if (n === 3 && b === 'decision' && method === 'POST') {
      const r = this.find(a)
      const keep = (body as { keep?: unknown })?.keep
      r.keep = typeof keep === 'boolean' ? keep : null
      return this.summary(r)
    }
    if (n === 3 && b === 'thumbnail' && method === 'GET')
      return { image: demoThumb(this.find(a).title, true, false) }
    if (n === 3 && b === 'hook-frames' && method === 'POST') {
      const r = this.find(a)
      if (r.dur <= 0) {
        throw new HttpError(400, 'invalid', 'This reel has no video segments yet.')
      }
      const dur = r.dur
      return {
        frames: [
          {
            at_ms: Math.min(dur, Math.round(dur * 0.2)),
            score: 88.4,
            label: 'Sharpest',
            image: demoThumb(r.title, true, false),
          },
          {
            at_ms: Math.min(dur, Math.round(dur * 0.5)),
            score: 81.2,
            label: 'Key moment',
            image: demoThumb(`${r.title} 2`, true, false),
          },
          {
            at_ms: Math.min(dur, Math.round(dur * 0.8)),
            score: 76.5,
            label: 'Balanced',
            image: demoThumb(`${r.title} 3`, true, false),
          },
        ],
      }
    }
    if (n === 3 && b === 'thumbnail-export' && method === 'POST') {
      const r = this.find(a)
      const obj = (body && typeof body === 'object' ? body : {}) as {
        at_ms?: unknown
        name?: unknown
      }
      if (typeof obj.at_ms !== 'number' || !Number.isFinite(obj.at_ms) || obj.at_ms < 0) {
        throw new HttpError(400, 'invalid', 'at_ms must be a non-negative timestamp.')
      }
      const stem =
        (typeof obj.name === 'string' && obj.name.trim()) ||
        r.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        'reel-cover'
      return {
        file: `${stem}-thumb.png`,
        width: r.doc.canvas.w,
        height: r.doc.canvas.h,
        bytes: 182_400,
      }
    }
    if (n === 3 && b === 'frame' && method === 'POST')
      return { image: demoThumb(this.find(a).title, true, false) }
    if (n === 4 && b === 'peaks' && method === 'GET') return this.peaks(a, seg[3]!)
    if (n === 3 && b === 'proxy') return this.proxy(method, a)
    if (n === 3 && b === 'export' && method === 'POST') return this.export(a, body)
    if (n === 3 && b === 'cut-silence' && method === 'POST') {
      this.find(a)
      throw new HttpError(503, 'vad_unavailable_in_demo', 'Using local pause detection in demo.')
    }
    if (n === 3 && b === 'isolate-voice' && method === 'POST') {
      const r = this.find(a)
      const doc = clone(((body as { doc?: ReelDoc } | undefined)?.doc ?? r.doc) as ReelDoc)
      const active = doc.main.filter((s) => !s.detached && s.volume > 0)
      if (active.length === 0) {
        throw new HttpError(
          422,
          'no_audio_to_isolate',
          'This reel has no unmuted clip audio to isolate.',
          'Unmute a clip segment or add a clip with speech first.',
        )
      }
      let cursor = 0
      let count = 0
      for (const s of doc.main) {
        const dur = Math.max(100, Math.round((s.out - s.in) / (s.speed || 1)))
        if (!s.detached && s.volume > 0) {
          count += 1
          s.detached = true
          const vKey = `voice_${count}`
          doc.media[vKey] = { kind: 'import', ref: `demo-voice-${count}.m4a` }
          doc.audio.push({
            id: `v${count}`,
            media: vKey,
            lane: 0,
            at: cursor,
            in: s.in,
            dur,
            volume: s.volume,
            fade_in: 0,
            fade_out: 0,
            loop: false,
            duck: false,
            voice: true,
            link: s.id,
          })
        }
        cursor += dur
      }
      return { doc, mode: 'vocal_filter', tracks_isolated: count }
    }
    if (n === 3 && b === 'smart' && method === 'POST') return this.smart(a)
    if (n === 3 && b === 'words') {
      const r = this.find(a)
      if (method === 'GET') return { words: words('here is what was said', r.dur) }
      if (method === 'POST')
        return this.host.clips.start('words', `Captions for ${r.title}`, () => {})
    }
    return NOT_MINE
  }
}
