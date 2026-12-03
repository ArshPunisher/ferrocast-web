// Turns the Flow clips of one pack into store media: a VP9 WebM loop with its first frame as a
// JPEG poster, and a VP9 WebM alert clip (black background). Files are named by their SHA-256
// under `store-media/<pack>/` and listed in `src/store-packs/flow/media/<pack>.ts`.
//
//   node scripts/prepare-flow-media.mjs <pack-id> --loop <starting.mp4> [--alert <alert.mp4>]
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
if (alert) {
  vp9(resolve(alert), join(tmp, 'alert.webm'), 33)
  manifest.alert = keep(join(tmp, 'alert.webm'), 'webm', 'video/webm')
}
rmSync(tmp, { recursive: true, force: true })
rmSync(outDir, { recursive: true, force: true })
renameSync(stage, outDir)
const name = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())
writeFileSync(
  join(root, 'src/store-packs/flow/media', `${id}.ts`),
  `// Written by scripts/prepare-flow-media.mjs: do not edit.\nimport type { MediaFile } from '../types'\n\nexport const ${name}Media = ${JSON.stringify(manifest, null, 2)} as const satisfies {\n  loop: { webm: MediaFile; poster: MediaFile }\n  alert?: MediaFile\n}\n`,
)
const total = Object.values(manifest).flatMap((v) => (v.sha256 ? [v] : Object.values(v)))
console.log(
  `${id}: ${total.map((f) => `${f.file.split('.').pop()} ${(f.bytes / 1e6).toFixed(2)} MB`).join(', ')}`,
)
