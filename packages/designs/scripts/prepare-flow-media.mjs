// Turns the Flow clips of one pack into store media: a VP9 WebM loop with its first frame as a
// JPEG poster, and a VP9 WebM alert clip (black background). Files are named by their SHA-256
// under `store-media/<pack>/` and listed in `src/store-packs/flow/media/<pack>.ts`.
//
//   node scripts/prepare-flow-media.mjs <pack-id> [--orig]   (everything from flow-sources.json)
//   node scripts/prepare-flow-media.mjs <pack-id> --loop <starting.mp4> [--alert <alert.mp4>]
//        [--alert-crop <w>:<h>:<x>:<y>]     trim the alert clip before keying it
//        [--brb <brb.mp4>]                  a calmer loop for the BRB scene
//        [--crop <scene>=<w>:<h>:<x>:<y>]   a cut of the loop (source pixels) for one scene,
//                                           e.g. just_chatting=440:720:140:0 for a tall art panel
//
// The alert key (floor, matte, ...) comes from scripts/flow-alert-keys.json, per pack id, so a
// re-run keys the same way. Needs ffmpeg on the PATH. Re-running replaces the pack's files.

import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const args = process.argv.slice(2)
const id = args[0]
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
// Sources come from flow-sources.json (the pack's entry); flags override them. `--orig` builds
// from the untouched Flow downloads (watermark kept) instead of the delogo'd clips.
const sources = JSON.parse(readFileSync(join(here, 'flow-sources.json'), 'utf8'))
const entry = sources.packs[id ?? '']
const flowDir = process.env.FLOW_DIR ?? resolve(root, sources.flowDir)
const pick = (kind) => {
  const f = args.includes('--orig') ? entry?.orig?.[kind] : entry?.files?.[kind]
  return f ? join(flowDir, f) : undefined
}
const loop = opt('--loop') ?? pick('loop')
// An explicit flag wins over the configured source for the same output.
const alert = opt('--alert') ?? (opt('--mascot') ? undefined : pick('alert'))
const brb = opt('--brb') ?? (opt('--crop')?.startsWith('brb=') ? undefined : pick('brb'))
// A mascot clip that is already keyed (alpha WebM), or, with --orig, the green-screen original.
const mascot =
  opt('--mascot') ?? (opt('--alert') ? undefined : (pick('alertAlpha') ?? pick('alertGreen')))
const mascotGreen = args.includes('--orig') && !opt('--mascot') && Boolean(entry?.orig?.alertGreen)
const crop = opt('--crop') ?? entry?.sceneCrop
// `--scene-only` re-cuts just the cropped scene (--crop / sceneCrop) and keeps every other file of
// the pack as it is, so the loop and alert digests (and git history) do not change.
const sceneOnly = args.includes('--scene-only')
const alertCrop = opt('--alert-crop') ?? entry?.alertCrop
if (
  !id ||
  !/^[a-z0-9][a-z0-9-]{1,40}$/.test(id) ||
  !(loop || mascot) ||
  (sceneOnly && !(loop && crop))
) {
  console.error(
    'usage: prepare-flow-media.mjs <pack-id> [--orig]   (pack listed in flow-sources.json)',
  )
  console.error(
    '   or: prepare-flow-media.mjs <pack-id> --loop <starting.mp4> [--alert <alert.mp4>]',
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
if (loop && !sceneOnly) {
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
}
if (crop && loop) {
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
    ...manifest.scenes,
    [scene]: {
      webm: keep(join(tmp, 'scene.webm'), 'webm', 'video/webm'),
      poster: keep(join(tmp, 'scene.jpg'), 'jpg', 'image/jpeg'),
    },
  }
}
if (brb && !sceneOnly) {
  vp9(resolve(brb), join(tmp, 'brb.webm'), 36)
  ff(
    '-i',
    resolve(brb),
    '-frames:v',
    '1',
    '-vf',
    'scale=1280:720',
    '-q:v',
    '4',
    join(tmp, 'brb.jpg'),
  )
  manifest.scenes = {
    ...manifest.scenes,
    brb: {
      webm: keep(join(tmp, 'brb.webm'), 'webm', 'video/webm'),
      poster: keep(join(tmp, 'brb.jpg'), 'jpg', 'image/jpeg'),
    },
  }
}
if (mascot && !sceneOnly) {
  // A mascot (Cinder): already cut out, so no keying of our own. The WebM keeps its alpha; the Mac
  // copy is the same picture as HEVC with alpha (premultiplied colour). A green-screen original
  // is keyed with the same chromakey the Flow clips were made with.
  const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(alertCrop ?? '')
  const cut = m ? `crop=${m[1]}:${m[2]}:${m[3]}:${m[4]},` : ''
  const key = mascotGreen
    ? 'chromakey=0x00FF00:0.18:0.08,despill=type=green:mix=0.5:expand=0.2,'
    : ''
  const input = mascotGreen
    ? ['-i', resolve(mascot)]
    : ['-c:v', 'libvpx-vp9', '-i', resolve(mascot)]
  ff(
    ...input,
    '-vf',
    `${cut}${key}format=yuva420p`,
    '-an',
    '-c:v',
    'libvpx-vp9',
    '-b:v',
    '0',
    '-crf',
    '30',
    '-row-mt',
    '1',
    '-pix_fmt',
    'yuva420p',
    '-auto-alt-ref',
    '0',
    join(tmp, 'alert.webm'),
  )
  ff(
    ...input,
    '-filter_complex',
    `[0:v]${cut}${key}format=rgba,split=2[a][b];[b]alphaextract,split=2[al1][al2];` +
      `[a]format=gbrp[c];[c][al1]premultiply[pm];[pm][al2]alphamerge,format=bgra`,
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
if (alert && !sceneOnly) {
  // The alert clips sit on black: key them to alpha without a hard threshold.
  //  - soft alpha: the brightest channel of each pixel, pushed through a smoothstep from `floor`
  //    (the near-black backdrop is clear) to `top` (fully solid). Smoke, glow and sparks fade out
  //    with soft edges and, with the colour divided by that alpha, no dark fringe.
  //  - creature matte: dark parts of the emblem (black feathers, dark metal) are as dark as the
  //    backdrop, so a matte keeps them solid. It is the neutral (low-chroma, so not smoke or
  //    sparks) pixels brighter than `mask`, closed with round blurs (`close` = radius) so gaps
  //    between feathers fill, then softened by `blur`.
  //  alpha = max(soft, matte). WebM: straight colour (rgb / alpha). Mac HEVC: premultiplied.
  // Settings per pack live in flow-alert-keys.json so a re-run gives the same key.
  const keys = JSON.parse(readFileSync(join(here, 'flow-alert-keys.json'), 'utf8'))
  const { streak, ...K } = { ...keys.default, ...(keys[id] ?? {}) }
  for (const [name, v] of Object.entries(K)) {
    if (!Number.isFinite(v) || v < 0)
      throw new Error(`flow-alert-keys.json: ${name} must be a number >= 0`)
  }
  // `streak` removes a full-width light streak (the owner bans light sweeps): between t0 and t1
  // seconds, a band `h` px each side of row `y`, outside `x` px from the centre, is painted over
  // with the picture 70 rows below, so the haze and smoke carry on and no gap shows.
  // `vignette` (0..1) fades the key to clear towards the edges in an oval, for a burst that
  // lights the whole backdrop; 0 keeps just the plain edge fade.
  if (streak) {
    for (const n of ['y', 'h', 'x', 't0', 't1'])
      if (!Number.isFinite(streak[n]) || streak[n] < 0)
        throw new Error(`flow-alert-keys.json: streak.${n} must be a number >= 0`)
    if (streak.t1 <= streak.t0 || streak.h < 1)
      throw new Error('flow-alert-keys.json: streak needs t1 > t0 and h >= 1')
  }
  if (K.edge < 1) throw new Error('flow-alert-keys.json: edge must be at least 1')
  if (K.top <= K.floor) throw new Error('flow-alert-keys.json: top must be above floor')
  console.log(`${id}: alert key ${JSON.stringify({ ...K, streak })}`)
  const trim = alertCrop
    ? (() => {
        const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(alertCrop)
        if (!m) throw new Error('--alert-crop wants <w>:<h>:<x>:<y>')
        return `crop=${m[1]}:${m[2]}:${m[3]}:${m[4]},`
      })()
    : ''
  const vignette =
    K.vignette > 0 ? `*clip((1-hypot((X-W/2)/(W/2),(Y-H/2)/(H/2)))/${K.vignette},0,1)` : ''
  const size = /^(\d+):(\d+)/.exec(alertCrop ?? '')
  if (streak && !size) throw new Error('streak needs --alert-crop (the clip size)')
  // The mask clip must be exactly as long as the alert (the merge runs while both inputs last).
  const seconds = streak
    ? execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', resolve(alert)],
        { encoding: 'utf8' },
      ).trim()
    : '0'
  const head = streak
    ? `[0:v]${trim}format=gbrp,split=2[o][sh];[sh]crop=iw:ih-70:0:70,pad=${size[1]}:${size[2]}:0:0[shf];` +
      `nullsrc=s=${size[1]}x${size[2]}:r=24:d=${seconds},format=gray,` +
      `geq=lum='255*between(T,${streak.t0},${streak.t1})*max(0,1-pow((Y-${streak.y})/${streak.h},2))*clip((abs(X-W/2)-${streak.x})/40,0,1)',` +
      `format=gbrp[mk];[o][shf][mk]maskedmerge,split=3[c][p][q];`
    : `[0:v]${trim}format=gbrp,split=3[c][p][q];`
  const t = `clip((val-${K.floor})/(${K.top}-${K.floor}),0,1)`
  const closing =
    `gblur=sigma=${K.close},lut=y='if(gt(val,${K.grow}),255,0)',` +
    `gblur=sigma=${K.close},lut=y='if(gt(val,${K.shrink}),255,0)',gblur=sigma=${K.blur}`
  // [p] and [q] are two copies of the clip: [p] gives the brightest channel, [q] the darkest.
  const alpha =
    `[p]extractplanes=g+b+r[g][b][r];[g][b]blend=all_mode=lighten[gb];` +
    `[gb][r]blend=all_mode=lighten,format=gray,split=3[s][m][u];` +
    `[s]lut=y='255*pow(${t},2)*(3-2*${t})'[soft];` +
    `[q]extractplanes=g+b+r[g2][b2][r2];[g2][b2]blend=all_mode=darken[gb2];` +
    `[gb2][r2]blend=all_mode=darken,format=gray[mn];` +
    `[u][mn]blend=all_mode=difference,format=gray[chroma];` +
    `[m]gblur=sigma=${K.smooth},lut=y='if(gt(val,${K.mask}),255,0)'[lm];` +
    `[lm][chroma]blend=all_expr='if(lt(B,${K.chroma}),A,0)',${closing}[matte];` +
    `[soft][matte]blend=all_mode=lighten,` +
    // The clip is cropped to the emblem's box: fade the edges so smoke is never cut off hard.
    `geq=lum='lum(X,Y)*min(1,min(X,W-1-X)/${K.edge})*min(1,min(Y,H-1-Y)/${K.edge})${vignette}'`
  ff(
    '-i',
    resolve(alert),
    '-filter_complex',
    `${head}${alpha},split=2[a1][a2];` +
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
    `${head}${alpha},split=3[a1][a2][a3];` +
      `[c][a1]unpremultiply[u];[u][a2]premultiply[pm];[pm][a3]alphamerge,format=bgra`,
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
if (sceneOnly) {
  // Carry the existing files and manifest over; only the re-cut scene is new.
  const old = readFileSync(join(root, 'src/store-packs/flow/media', `${id}.ts`), 'utf8')
  const m = /Media = (\{[\s\S]*?\n\}) as const satisfies/.exec(old)
  if (!m) throw new Error(`cannot read the existing manifest of ${id}`)
  // The file is our own prettier-formatted object literal (not strict JSON), so read it as JS.
  const prev = new Function(`return (${m[1]})`)()
  const keepFiles = [
    prev.loop?.webm,
    prev.loop?.poster,
    prev.alert?.webm,
    prev.alert?.mac,
    ...Object.entries(prev.scenes ?? {})
      .filter(([k]) => !manifest.scenes?.[k])
      .flatMap(([, v]) => [v.webm, v.poster]),
  ].filter(Boolean)
  for (const f of keepFiles) copyFileSync(join(storeMedia, f.file), join(stage, basename(f.file)))
  const scenes = { ...prev.scenes, ...manifest.scenes }
  Object.assign(manifest, prev, { scenes })
}
rmSync(tmp, { recursive: true, force: true })
// The pack's vertical cuts (prepare-flow-vertical.mjs) live in the same folder: carry them over.
let verticalSource = ''
try {
  verticalSource = readFileSync(join(root, 'src/store-packs/flow/media/vertical.ts'), 'utf8')
} catch (e) {
  // No vertical cuts yet: nothing to carry over. Any other read error is real.
  if (e?.code !== 'ENOENT') throw e
}
const vm = /[vV]erticalMedia = (\{[\s\S]*?\n\}) as const satisfies/.exec(verticalSource)
const vertical = vm ? new Function(`return (${vm[1]})`)()[id] : undefined
// A listed file that is missing is an error (the pack would ship without it), so no catch here.
for (const v of Object.values(vertical ?? {}))
  for (const f of [v.webm, v.poster])
    copyFileSync(join(storeMedia, f.file), join(stage, basename(f.file)))
rmSync(outDir, { recursive: true, force: true })
renameSync(stage, outDir)
const name = id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())
writeFileSync(
  join(root, 'src/store-packs/flow/media', `${id}.ts`),
  `// Written by scripts/prepare-flow-media.mjs: do not edit.\nimport type { MediaFile } from '../types'\n\nexport const ${name}Media = ${JSON.stringify(manifest, null, 2)} as const satisfies {\n  loop?: { webm: MediaFile; poster: MediaFile }\n  scenes?: Partial<Record<'starting_soon' | 'brb' | 'ending' | 'just_chatting', { webm: MediaFile; poster: MediaFile }>>\n  alert?: { webm: MediaFile; mac: MediaFile }\n}\n`,
)
const total = [
  manifest.loop?.webm,
  manifest.loop?.poster,
  manifest.alert?.webm,
  manifest.alert?.mac,
  ...Object.values(manifest.scenes ?? {}).flatMap((v) => [v.webm, v.poster]),
].filter(Boolean)
console.log(
  `${id}: ${total.map((f) => `${f.file.split('.').pop()} ${(f.bytes / 1e6).toFixed(2)} MB`).join(', ')}`,
)
