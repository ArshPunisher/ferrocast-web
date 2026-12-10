// The packs a person saved in the Store (the heart in a pack's window). Kept in this browser,
// like the other small view settings; a pack that leaves the catalog just stops showing.

import { toast } from '@ferrocast/ui'

export const KEY = 'fc.store.saved'

export function readSaved(): Set<string> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

/** The list with `id` added, or taken out when it was there; the result is saved. */
export function toggleSaved(current: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(current)
  if (!next.delete(id)) next.add(id)
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]))
  } catch {
    // Storage full or blocked: the heart still works for this visit.
  }
  return next
}

export async function copyStoreInstallLink(id: string): Promise<void> {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard')
    await navigator.clipboard.writeText(`ferrocast://store/install/${id}`)
    toast({ tone: 'info', message: 'Link copied' })
  } catch {
    toast({
      tone: 'error',
      message: 'Couldn’t copy the link',
      hint: 'Allow copying in this window, then try again.',
    })
  }
}
