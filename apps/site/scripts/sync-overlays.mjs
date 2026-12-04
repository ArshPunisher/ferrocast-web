// Copies the overlay and theme packs from the Ferrocast store repo into this site, so the
// /overlays/ pages build on Cloudflare Pages (which clones only this repo, not the store).
//
//   node scripts/sync-overlays.mjs [path-to-ferrocast-store]
//
// Run by hand when the store catalog changes, then commit the result. It only reads the
// store; it writes src/data/overlay-packs.json and public/overlays/<id>/*.webp.
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const store = resolve(process.argv[2] ?? join(site, '../../../ferrocast-store'))
const catalogPath = join(store, 'store-catalog.json')
if (!existsSync(catalogPath))
  throw new Error(`No store catalog at ${catalogPath}. Pass the store path.`)

const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'))
const outImages = join(site, 'public/overlays')
rmSync(outImages, { recursive: true, force: true })

const SCENE_ORDER = ['starting_soon', 'in_game', 'just_chatting', 'brb', 'ending']
const packs = []
let totalBytes = 0
let totalFiles = 0

for (const item of catalog.items) {
  if (item.kind !== 'theme' && item.kind !== 'alert') continue
  const design = item.preview.design
  const scenes = (design.content.scenes ?? []).map((s) => {
    const texts = []
    const kinds = new Set()
    let countdown = false
    for (const l of s.layers) {
      const c = l.config ?? {}
      kinds.add(l.kind === 'layer' ? c.type : l.kind)
      if (l.kind === 'layer' && c.type === 'text' && typeof c.text === 'string') {
        if (c.text.includes('{time}') && c.countdown) countdown = true
        else if (!c.text.includes('{')) texts.push(c.text)
      }
    }
    return { key: s.key, name: s.name, texts, countdown, layers: [...kinds].sort() }
  })
  scenes.sort((a, b) => SCENE_ORDER.indexOf(a.key) - SCENE_ORDER.indexOf(b.key))
  const events = Object.keys(design.content.events ?? {})

  const images = []
  for (const a of item.assets) {
    if (a.role !== 'preview') continue
    const m = /^(landscape|vertical)-(.+)\.webp$/.exec(a.name)
    if (!m) throw new Error(`${item.id}: unexpected asset name ${a.name}`)
    const from = join(store, a.url)
    const to = join(outImages, item.id, a.name)
    mkdirSync(dirname(to), { recursive: true })
    copyFileSync(from, to)
    const meta = await sharp(to).metadata()
    const bytes = statSync(to).size
    totalBytes += bytes
    totalFiles += 1
    images.push({
      file: a.name,
      orientation: m[1],
      scene: m[2],
      width: meta.width,
      height: meta.height,
      bytes,
    })
  }
  const rank = (i) =>
    (i.orientation === 'landscape' ? 0 : 100) +
    (i.scene === 'alert' ? 50 : SCENE_ORDER.indexOf(i.scene))
  images.sort((a, b) => rank(a) - rank(b))

  packs.push({
    id: item.id,
    kind: item.kind,
    title: item.title,
    summary: item.summary,
    tags: item.tags,
    style: design.tags.style,
    motion: design.tags.motion,
    palette: item.preview.palette,
    version: item.version,
    license: item.license,
    minAppVersion: item.min_app_version,
    pro: design.pro === true,
    branded: design.branded === true,
    scenes,
    events,
    images,
  })
}

const out = join(site, 'src/data/overlay-packs.json')
writeFileSync(out, JSON.stringify({ catalogVersion: catalog.version, packs }, null, 2) + '\n')
// The repo's format check wants prettier's layout.
execFileSync('pnpm', ['exec', 'prettier', '--write', out], { cwd: site, stdio: 'inherit' })
console.log(`${packs.length} packs, ${totalFiles} images, ${totalBytes} bytes`)
