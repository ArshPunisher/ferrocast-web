import { ApiError, type FerroClient, type ReelDoc, type ReelsApi, type Word } from '@ferrocast/api'
import { withCaptionLook, type CaptionLook } from './looks'

export interface PendingWordEntry {
  job: string | null
  look: CaptionLook
  fetching?: boolean
}

interface PendingState {
  entries: Map<string, PendingWordEntry>
  seenJobs: Set<string>
  listeners: Set<() => void>
}

const stores = new WeakMap<FerroClient, PendingState>()

function stateFor(client: FerroClient): PendingState {
  let s = stores.get(client)
  if (!s) {
    s = { entries: new Map(), seenJobs: new Set(), listeners: new Set() }
    stores.set(client, s)
  }
  return s
}

function notify(s: PendingState) {
  for (const fn of s.listeners) fn()
}

export function getPendingWords(client: FerroClient): Record<string, PendingWordEntry> {
  return Object.fromEntries(stateFor(client).entries.entries())
}

export function setPendingWords(
  client: FerroClient,
  reelId: string,
  entry: PendingWordEntry,
): void {
  const s = stateFor(client)
  s.entries.set(reelId, entry)
  notify(s)
}

export function clearPendingWords(client: FerroClient, reelId: string): void {
  const s = stateFor(client)
  const prev = s.entries.get(reelId)
  if (prev?.job) s.seenJobs.delete(prev.job)
  if (s.entries.delete(reelId)) notify(s)
}

export function markSeenWordJob(client: FerroClient, jobId: string): void {
  stateFor(client).seenJobs.add(jobId)
}

export function hasSeenWordJob(client: FerroClient, jobId: string): boolean {
  return stateFor(client).seenJobs.has(jobId)
}

export function subscribePendingWords(client: FerroClient, fn: () => void): () => void {
  const s = stateFor(client)
  s.listeners.add(fn)
  return () => {
    s.listeners.delete(fn)
  }
}

export function applyWordsToDoc(doc: ReelDoc, words: Word[], fallbackLook: CaptionLook): ReelDoc {
  if (doc.captions) {
    return { ...doc, captions: { ...doc.captions, on: true, words } }
  }
  const base = withCaptionLook(doc, fallbackLook)
  return { ...base, captions: { ...base.captions!, on: true, words } }
}

const savingWords = new WeakMap<FerroClient, Set<string>>()

/** Attaches finished words to a reel on the server (used when another screen unmounted first). */
export async function saveWordsToReel(
  client: FerroClient,
  api: ReelsApi,
  reelId: string,
  words: Word[],
  fallbackLook: CaptionLook,
): Promise<boolean> {
  let inflight = savingWords.get(client)
  if (!inflight) {
    inflight = new Set()
    savingWords.set(client, inflight)
  }
  if (inflight.has(reelId)) return false
  inflight.add(reelId)
  try {
    const first = await api.open(reelId)
    const nextDoc = applyWordsToDoc(first.doc, words, fallbackLook)
    try {
      await api.save(reelId, nextDoc, first.rev)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409 && e.code === 'reel_changed')) throw e
      const fresh = await api.open(reelId)
      await api.save(reelId, applyWordsToDoc(fresh.doc, words, fallbackLook), fresh.rev)
    }
    return true
  } finally {
    inflight.delete(reelId)
  }
}
