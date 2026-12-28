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

/** The recordings to look for moments in, newest first (the engine lists finished reels as edits). */
export function recordingIds(
  clips: readonly { id: string; kind: string; modified: number }[],
  reels: readonly { source: { clip: string } | null }[],
): string[] {
  const files = clips
    .filter((c) => c.kind === 'recording')
    .sort((a, b) => b.modified - a.modified)
    .map((c) => c.id)
  return [...new Set([...files, ...reels.flatMap((r) => (r.source ? [r.source.clip] : []))])]
}
