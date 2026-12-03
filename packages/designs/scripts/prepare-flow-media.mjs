// Turns the Flow clips of one pack into store media: a VP9 WebM loop with its first frame as a
// JPEG poster, and a VP9 WebM alert clip (black background). Files are named by their SHA-256
// under `store-media/<pack>/` and listed in `src/store-packs/flow/media/<pack>.ts`.
//
//   node scripts/prepare-flow-media.mjs <pack-id> --loop <starting.mp4> [--alert <alert.mp4>]
//        [--alert-crop <w>:<h>:<x>:<y>]     trim the alert clip before keying it
//        [--crop <scene>=<w>:<h>:<x>:<y>]   a cut of the loop (source pixels) for one scene,
//                                           e.g. just_chatting=440:720:140:0 for a tall art panel
//
// Needs ffmpeg on the PATH. Re-running replaces the pack's files.

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const args = process.argv.slice(2)
const id = args[0]
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const loop = opt('--loop')
const alert = opt('--alert')
const crop = opt('--crop')
const alertCrop = opt('--alert-crop')
if (!id || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(id) || !loop) {
  console.error(
    'usage: prepare-flow-media.mjs <pack-id> --loop <starting.mp4> [--alert <alert.mp4>]',
  )
  process.exit(2)
}

// Everything is built in a staging folder next to the final one (same disk, so the final move is
// a rename) and swapped in only when every clip has converted: a failure keeps the old media.
const storeMedia = join(root, 'store-media')
const outDir = join(storeMedia, id)
const stage = join(storeMedia, `.staging-${id}`)
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
// A failed run leaves nothing behind (after a good run the folder has been renamed away).
process.on('exit', () => rmSync(stage, { recursive: true, force: true }))
const tmp = join(stage, '_work')
mkdirSync(tmp)

const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' })
const vp9 = (src, dst, crf) =>
  ff(
    '-i',
    src,
    '-an',
    '-c:v',
    'libvpx-vp9',
    '-b:v',
    '0',
    '-crf',
    String(crf),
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
    dst,
  )

function keep(tmpFile, ext, mime) {
  const bytes = readFileSync(tmpFile)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const file = `${id}/${sha256}.${ext}`
  renameSync(tmpFile, join(stage, `${sha256}.${ext}`))
  return { sha256, mime, bytes: bytes.length, file }
}

const manifest = {}
vp9(resolve(loop), join(tmp, 'loop.webm'), 36)
ff(
  '-i',
  resolve(loop),
  '-frames:v',
  '1',
  '-vf',
  'scale=1280:720',
  '-q:v',
  '4',
  join(tmp, 'poster.jpg'),
)
manifest.loop = {
  webm: keep(join(tmp, 'loop.webm'), 'webm', 'video/webm'),
  poster: keep(join(tmp, 'poster.jpg'), 'jpg', 'image/jpeg'),
}
if (crop) {
  const m = /^(starting_soon|brb|ending|just_chatting)=(\d+):(\d+):(\d+):(\d+)$/.exec(crop)
  if (!m) throw new Error('--crop wants <scene>=<w>:<h>:<x>:<y>')
  const [, scene, w, h, x, y] = m
  const vf = `crop=${w}:${h}:${x}:${y}`
  const cut = join(tmp, 'cut.mp4')
  ff(
    '-i',
    resolve(loop),
    '-vf',
    vf,
    '-an',
    '-c:v',
    'libx264',
    '-crf',
    '12',
    '-pix_fmt',
    'yuv420p',
    cut,
  )
  vp9(cut, join(tmp, 'scene.webm'), 36)
  ff('-i', cut, '-frames:v', '1', '-q:v', '4', join(tmp, 'scene.jpg'))
  manifest.scenes = {
    [scene]: {
      webm: keep(join(tmp, 'scene.webm'), 'webm', 'video/webm'),
      poster: keep(join(tmp, 'scene.jpg'), 'jpg', 'image/jpeg'),
    },
  }
}
if (alert) {
  // The alert clips sit on black: key them to alpha. The see-through part is the brightest
  // channel (smoke and sparks fade out), and a closed mask keeps the dark parts of the emblem
  // solid. Chrome, Firefox and OBS play the VP9 alpha WebM (straight colour); Safari and the
  // Mac app play the HEVC alpha copy (premultiplied colour, which is how the clip was made).
  const trim = alertCrop
    ? (() => {
        const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(alertCrop)
        if (!m) throw new Error('--alert-crop wants <w>:<h>:<x>:<y>')
        return `crop=${m[1]}:${m[2]}:${m[3]}:${m[4]},`
      })()
    : ''
  // Tuning per clip: KEY_FLOOR (brightness below this is clear), KEY_MASK (above this the
  // emblem is solid) and KEY_CLOSE (how big a gap in the emblem gets filled).
  const FLOOR = Number(process.env.KEY_FLOOR ?? 30)
  const MASK = Number(process.env.KEY_MASK ?? 36)
  const CLOSE = Number(process.env.KEY_CLOSE ?? 14)
  // Dilate then erode: the emblem's gaps close, and the outer edge ends a little inside.
  const closing = [
    ...Array(CLOSE).fill('dilation'),
    ...Array(CLOSE + 4).fill('erosion'),
    'gblur=sigma=3',
  ].join(',')
  const alpha =
    `[p]extractplanes=g+b+r[g][b][r];[g][b]blend=all_mode=lighten[gb];` +
    `[gb][r]blend=all_mode=lighten,format=gray,split=2[s][t];` +
    `[s]lut=y='if(lt(val,${FLOOR}),0,min(255,(val-${FLOOR})*255/(255-${FLOOR})))'[soft];` +
    `[t]lut=y='if(gt(val,${MASK}),255,0)',${closing}[closed];` +
    `[soft][closed]blend=all_mode=lighten`
  ff(
    '-i',
    resolve(alert),
    '-filter_complex',
    `[0:v]${trim}format=gbrp,split=2[c][p];${alpha},split=2[a1][a2];` +
      `[c][a1]unpremultiply[u];[u][a2]alphamerge,format=yuva420p`,
    '-an',
    '-c:v',
    'libvpx-vp9',
    '-b:v',
    '0',
    '-crf',
    '33',
    '-row-mt',
    '1',
    '-pix_fmt',
    'yuva420p',
    '-auto-alt-ref',
    '0',
    join(tmp, 'alert.webm'),
  )
  ff(
    '-i',
    resolve(alert),
    '-filter_complex',
    `[0:v]${trim}format=gbrp,split=2[c][p];${alpha}[al];[c][al]alphamerge,format=bgra`,
    '-an',
    '-c:v',
    'hevc_videotoolbox',
    '-alpha_quality',
    '0.8',
    '-b:v',
    '3M',
    '-tag:v',
    'hvc1',
    '-movflags',
    '+faststart',
    join(tmp, 'alert-mac.mp4'),
  )
  manifest.alert = {
    webm: keep(join(tmp, 'alert.webm'), 'webm', 'video/webm'),
    mac: keep(join(tmp, 'alert-mac.mp4'), 'mp4', 'video/mp4'),
  }
}
rmSync(tmp, { recursive: true, force: true })
rmSync(outDir, { recursive: true, force: true })
renameSync(stage, outDir)
const name = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())
writeFileSync(
  join(root, 'src/store-packs/flow/media', `${id}.ts`),
  `// Written by scripts/prepare-flow-media.mjs: do not edit.\nimport type { MediaFile } from '../types'\n\nexport const ${name}Media = ${JSON.stringify(manifest, null, 2)} as const satisfies {\n  loop: { webm: MediaFile; poster: MediaFile }\n  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>\n  alert?: { webm: MediaFile; mac: MediaFile }\n}\n`,
)
const total = [
  manifest.loop.webm,
  manifest.loop.poster,
  manifest.alert?.webm,
  manifest.alert?.mac,
  ...Object.values(manifest.scenes ?? {}).flatMap((v) => [v.webm, v.poster]),
].filter(Boolean)
console.log(
  `${id}: ${total.map((f) => `${f.file.split('.').pop()} ${(f.bytes / 1e6).toFixed(2)} MB`).join(', ')}`,
)
