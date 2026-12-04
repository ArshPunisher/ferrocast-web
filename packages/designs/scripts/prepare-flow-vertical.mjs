// Cuts the 1080x1920 (vertical) clips of Flow packs from the same sources as the landscape ones.
//
//   node scripts/prepare-flow-vertical.mjs <pack-id>...      (cuts come from flow-vertical.json)
//   node scripts/prepare-flow-vertical.mjs --all
//
// Each pack in flow-vertical.json says how its 16:9 loop (and BRB clip, if it has one) becomes
// a 9:16 picture, in source pixels (the sources are 1280x720):
//   mode "tall"   a 9:16 cut of the art (`crop` = w:h:x:y, w*16 = h*9), scaled up with lanczos;
//   mode "panel"  a cut of any shape shown sharp across the width, its top and bottom fading into
//                 the same art blown up and blurred, so nothing is stretched or upscaled hard
//                 (`panelY` 0..1 puts the panel higher or lower in the frame, default 0.5).
// `brb` (same format, optional) cuts the pack's BRB clip; it falls back to the loop's cut.
//
// Add-only: it writes new files named by SHA-256 into store-media/<pack>/ and merges the pack into
// src/store-packs/flow/media/vertical.ts, dropping that pack's previous vertical files. The
// landscape media (and its manifest) are never touched. Needs ffmpeg on the PATH.

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const cfg = JSON.parse(readFileSync(join(here, 'flow-vertical.json'), 'utf8'))
const sources = JSON.parse(readFileSync(join(here, 'flow-sources.json'), 'utf8'))
const flowDir = process.env.FLOW_DIR ?? resolve(root, sources.flowDir)
const storeMedia = join(root, 'store-media')
const manifestFile = join(root, 'src/store-packs/flow/media/vertical.ts')

const args = process.argv.slice(2)
// `--still <dir>` writes a full-size PNG of each cut's frame at 2 s instead of encoding (to try crops).
const stillAt = args.indexOf('--still')
const stillDir = stillAt >= 0 ? args[stillAt + 1] : undefined
const wanted = args.includes('--all')
  ? Object.keys(cfg.packs)
  : args.filter((a, i) => !a.startsWith('--') && (stillAt < 0 || i !== stillAt + 1))
const ids = wanted.filter((a) => cfg.packs[a])
if (!ids.length) {
  console.error('usage: prepare-flow-vertical.mjs <pack-id>... | --all')
  process.exit(2)
}

const OUT_W = 720
const OUT_H = 1280
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' })

function filter(spec) {
  const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(spec.crop ?? '')
  if (!m) throw new Error(`crop wants <w>:<h>:<x>:<y>, got ${spec.crop}`)
  const [, w, h, x, y] = m.map(Number)
  const cut = `crop=${w}:${h}:${x}:${y}`
  if (spec.mode === 'tall') {
    if (Math.abs(w * 16 - h * 9) > 16) throw new Error(`a tall crop is 9:16, got ${w}x${h}`)
    return `[0:v]${cut},scale=${OUT_W}:${OUT_H}:flags=lanczos,format=yuv420p`
  }
  if (spec.mode !== 'panel') throw new Error(`mode is tall or panel, got ${spec.mode}`)
  const fade = Math.round(spec.fade ?? 110)
  const py = Math.min(1, Math.max(0, spec.panelY ?? 0.5))
  const dim = spec.dim ?? 0.06
  // The grain (noise): a blurred gradient with none bands into rings once it is compressed.
  return (
    `[0:v]${cut},split=2[a][b];` +
    `[a]scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase:flags=lanczos,` +
    `crop=${OUT_W}:${OUT_H},gblur=sigma=28:steps=2,eq=brightness=-${dim}:saturation=1.15,noise=alls=8:allf=u[bg];` +
    `[b]scale=${OUT_W}:-2:flags=lanczos,format=yuva420p,` +
    `geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*min(1,min(Y,H-1-Y)/${fade})'[fg];` +
    `[bg][fg]overlay=0:(H-h)*${py}:format=auto,format=yuv420p`
  )
}

function cut(id, src, spec, tmp) {
  const webm = join(tmp, 'v.webm')
  ff(
    '-i',
    src,
    '-filter_complex',
    filter(spec),
    '-an',
    '-c:v',
    'libvpx-vp9',
    '-b:v',
    '0',
    '-crf',
    String(spec.crf ?? 32),
    '-row-mt',
    '1',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '48',
    '-deadline',
    'good',
    '-cpu-used',
    '2',
    webm,
  )
  const poster = join(tmp, 'p.jpg')
  ff('-i', webm, '-frames:v', '1', '-q:v', '4', poster)
  const keep = (file, ext, mime) => {
    const bytes = readFileSync(file)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    const rel = `${id}/${sha256}.${ext}`
    renameSync(file, join(storeMedia, rel))
    return { sha256, mime, bytes: bytes.length, file: rel }
  }
  return { webm: keep(webm, 'webm', 'video/webm'), poster: keep(poster, 'jpg', 'image/jpeg') }
}

const old = (() => {
  if (!existsSync(manifestFile)) return {}
  const m = /[vV]erticalMedia = (\{[\s\S]*?\n\}) as const satisfies/.exec(
    readFileSync(manifestFile, 'utf8'),
  )
  return m ? new Function(`return (${m[1]})`)() : {}
})()
const next = { ...old }

if (stillDir) {
  mkdirSync(stillDir, { recursive: true })
  for (const id of ids) {
    const spec = cfg.packs[id]
    const files = sources.packs[id]?.files
    for (const [name, src, s] of [
      ['loop', files.loop, spec],
      ...(spec.brb ? [['brb', files.brb, { ...spec, ...spec.brb }]] : []),
    ])
      ff(
        '-ss',
        '2',
        '-i',
        resolve(flowDir, src),
        '-filter_complex',
        filter(s),
        '-frames:v',
        '1',
        join(stillDir, `${id}-${name}.png`),
      )
  }
  process.exit(0)
}

for (const id of ids) {
  const spec = cfg.packs[id]
  const files = sources.packs[id]?.files
  if (!spec || !files?.loop) throw new Error(`${id}: not in flow-vertical.json / flow-sources.json`)
  const tmp = join(storeMedia, `.vertical-${id}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  mkdirSync(join(storeMedia, id), { recursive: true })
  try {
    const entry = { loop: cut(id, resolve(flowDir, files.loop), spec, tmp) }
    if (spec.brb) {
      if (!files.brb)
        throw new Error(`${id}: flow-vertical.json has a brb cut but the pack has no BRB clip`)
      entry.brb = cut(id, resolve(flowDir, files.brb), { ...spec, ...spec.brb }, tmp)
    }
    // The new files are in place: drop this pack's previous vertical files (but not one the
    // new cut produced again, byte for byte, such as a poster).
    const fresh = new Set(Object.values(entry).flatMap((v) => [v.webm.file, v.poster.file]))
    for (const v of Object.values(old[id] ?? {}))
      for (const f of [v.webm, v.poster])
        if (!fresh.has(f.file) && existsSync(join(storeMedia, f.file)))
          unlinkSync(join(storeMedia, f.file))
    next[id] = entry
    const total = Object.values(entry).flatMap((v) => [v.webm, v.poster])
    console.log(
      `${id}: ${total.map((f) => `${f.file.split('.').pop()} ${(f.bytes / 1e6).toFixed(2)} MB`).join(', ')}`,
    )
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)))
writeFileSync(
  manifestFile,
  `// Written by scripts/prepare-flow-vertical.mjs: do not edit.\nimport type { MediaFile } from '../types'\n\nexport const verticalMedia = ${JSON.stringify(sorted, null, 2)} as const satisfies Record<\n  string,\n  { loop: { webm: MediaFile; poster: MediaFile }; brb?: { webm: MediaFile; poster: MediaFile } }\n>\n`,
)
// Keep the manifest in the repo's prettier format, so `prettier --check` stays green.
execFileSync('pnpm', ['exec', 'prettier', '--write', manifestFile], { cwd: root, stdio: 'inherit' })
