// What a recording is called in the picker, and a reel's export file name.

/** "Stream, 27 Dec" for a dated recording, else its own name. */
export function recordingName(clip: string): string {
  const stem = clip.replace(/\.[a-z0-9]+$/i, '')
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(stem)
  if (!m) return stem
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return `Stream, ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

/** A title as a file name the engine takes (the rules of `clipNameProblem`). */
export function fileName(title: string): string {
  const clean = [...title]
    .filter((c) => c >= ' ' && c !== '\u007f' && !'/\\:*?"<>|'.includes(c))
    .join('')
    .replace(/\.{2,}/g, '.')
    .slice(0, 100)
    .replace(/^[\s.]+|[\s.]+$/g, '')
  return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i.test(clean) || !clean ? 'Reel' : clean
}

/** Where a clip is on this computer. */
export function clipPath(folder: string, clip: string): string {
  const sep = folder.includes('\\') ? '\\' : '/'
  return folder.endsWith(sep) ? `${folder}${clip}` : `${folder}${sep}${clip}`
}

/** The recordings to look for moments in, newest first: the stream just finished comes before an
 *  older one with moments. Finished reels (edits or noted as `exported`) are excluded. */
export function recordingIds(
  clips: readonly { id: string; kind: string; modified: number }[],
  reels: readonly {
    source: { clip: string } | null
    exported?: string | null
    updated?: number
  }[],
): string[] {
  const exported = new Set(reels.flatMap((r) => (r.exported ? [r.exported] : [])))
  const byId = new Map(clips.map((c) => [c.id, c]))
  const latestReel = new Map<string, number>()
  const candidates = new Set<string>()

  for (const c of clips) {
    if (c.kind === 'recording' && !exported.has(c.id)) {
      candidates.add(c.id)
    }
  }
  for (const r of reels) {
    const clip = r.source?.clip
    if (!clip || exported.has(clip)) continue
    const known = byId.get(clip)
    if (known && known.kind !== 'recording') continue
    candidates.add(clip)
    if (r.updated !== undefined) {
      latestReel.set(clip, Math.max(latestReel.get(clip) ?? -Infinity, r.updated))
    }
  }

  return [...candidates].sort((a, b) => {
    const ca = byId.get(a)
    const cb = byId.get(b)
    if (ca && cb) return cb.modified - ca.modified || a.localeCompare(b)
    if (ca || cb) return ca ? -1 : 1
    return (latestReel.get(b) ?? 0) - (latestReel.get(a) ?? 0)
  })
}

/** A reel id carried in the hash address (`#/reels/<id>` or `#/reels?reel=<id>`), or null. */
export function addressReelId(hash: string): string | null {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?')
  const params = new URLSearchParams(query)
  const fromQuery = params.get('reel') ?? params.get('id')
  if (fromQuery) return fromQuery
  let parts: string[]
  try {
    parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return null // A broken address ("%E0%") names no reel.
  }
  if (parts[0] === 'reels' && parts[1] && parts[1] !== 'resources') return parts[1]
  return null
}
