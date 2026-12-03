// Undoing a Store install after "Use theme". The engine's Undo takes the pack's designs out, but
// what "Use theme" made out of them stays behind: overlays that point at designs which are gone,
// and no alert playing (the engine clears the pack's alert it removed and cannot know which one
// was active before). So the dashboard remembers, when a Store design is used, which alert was
// active, and an Undo of the install asks first, then takes the overlays made from the pack out
// and puts that alert back. Dashboard-only: it uses the overlays and active-alert API as they are.

import type {
  Design,
  FerroClient,
  Overlay,
  StoreInstalledItem,
  StoreUndoSummary,
} from '@ferrocast/api'

const KEY = 'fc-store-prev-alert'
const KEEP = 60

/** What the dashboard calls on the engine: a slice of the client, so tests can stand in for it. */
export type UndoClient = Pick<
  FerroClient,
  'activeAlertDesign' | 'setActiveAlertDesign' | 'overlays' | 'deleteOverlay' | 'designs'
>

interface Memory {
  /** The alert that was active before the design was used; null = none was on. */
  prev: string | null
  at: number
}

function read(): Record<string, Memory> {
  try {
    const raw = localStorage.getItem(KEY)
    const v: unknown = raw ? JSON.parse(raw) : {}
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, Memory>) : {}
  } catch {
    return {}
  }
}

function write(m: Record<string, Memory>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(m))
  } catch {
    // Private mode or a full disk: Undo then says the alert is left unset, which is still true.
  }
}

/**
 * Call just before a design from a theme is used (its alert style, a screen, the whole theme):
 * keeps the alert that is active now, keyed by that design. Never throws, never blocks the use.
 */
export async function rememberPrevAlert(
  client: Pick<FerroClient, 'activeAlertDesign'>,
  design: Design,
): Promise<void> {
  const own =
    design.kind === 'theme'
      ? design.content.alert_design
      : design.kind === 'alert'
        ? design.id
        : null
  let cur: string | null
  try {
    cur = (await client.activeAlertDesign()).design_id
  } catch {
    return
  }
  const m = read()
  // Using the pack again while its own alert plays says nothing new: keep the first memory.
  if (m[design.id] && cur !== null && cur === own) return
  m[design.id] = { prev: cur, at: Date.now() }
  // Only the newest few are kept: a design that is gone leaves a note nobody reads.
  const newest = Object.entries(m)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, KEEP)
  write(Object.fromEntries(newest))
}

function recall(ids: ReadonlySet<string>): Memory | null {
  const m = read()
  const found = [...ids]
    .map((id) => m[id])
    .filter(
      (x): x is Memory => !!x && typeof x.at === 'number' && (x.prev === null || !ids.has(x.prev)),
    )
    .sort((a, b) => b.at - a.at)
  return found[0] ?? null
}

function forget(ids: ReadonlySet<string>): void {
  const m = read()
  for (const id of ids) delete m[id]
  write(m)
}

/** What the active alert becomes after the Undo. */
export type AlertPlan =
  /** The earlier alert goes back (`id` null: none was on, so none is). */
  | { kind: 'restore'; id: string | null; name: string | null }
  /** Nothing was remembered: no alert is left playing. */
  | { kind: 'unset' }

export interface UndoPlan {
  /** The overlays made from the pack: they go with it. */
  overlays: Overlay[]
  /** Null when the active alert is not the pack's (it stays as it is). */
  alert: AlertPlan | null
}

/**
 * What undoing `undo` would take with it, or null when it takes nothing extra (and needs no
 * question). Only an install is asked about: an update and an uninstall change no overlay.
 * Throws when the overlays or the active alert can't be read: better no Undo than a silent one.
 */
export async function planStoreUndo(
  client: UndoClient,
  undo: StoreUndoSummary,
  rec: StoreInstalledItem | null,
): Promise<UndoPlan | null> {
  if (undo.action !== 'install' || !rec) return null
  const ids = new Set(rec.design_ids)
  const [all, active] = await Promise.all([client.overlays(), client.activeAlertDesign()])
  const overlays = all.filter((o) => !!o.design && ids.has(o.design.id))
  const ownActive = active.design_id !== null && ids.has(active.design_id)
  if (overlays.length === 0 && !ownActive) return null
  let alert: AlertPlan | null = null
  if (ownActive) {
    alert = { kind: 'unset' }
    const mem = recall(ids)
    if (mem && mem.prev === null) alert = { kind: 'restore', id: null, name: null }
    else if (mem && mem.prev !== null) {
      // The earlier alert counts only while it still exists. A list that can't be read is not
      // "it is gone": the error goes up, so the person can retry instead of losing the memory.
      const found = (await client.designs('alert')).find((d) => d.id === mem.prev)
      if (found) alert = { kind: 'restore', id: found.id, name: found.name }
    }
  }
  return { overlays, alert }
}

export interface UndoResult {
  /** False when the Store's own undo did not happen: nothing else was touched. */
  ok: boolean
  /** Names of what could not be put right afterwards. */
  failed: string[]
}

/**
 * Does the Undo: the Store's own first (if it fails nothing else is touched, and the person's
 * overlays are safe), then the overlays made from the pack go, then the earlier alert comes back,
 * but only if no alert is playing by then (one picked meanwhile stays).
 */
export async function runStoreUndo(
  client: UndoClient,
  perform: () => Promise<boolean>,
  plan: UndoPlan,
  rec: StoreInstalledItem,
): Promise<UndoResult> {
  // Only an alert that is the pack's now is put back: one the person switched off or changed
  // while the question was open is theirs.
  const ids = new Set(rec.design_ids)
  const before = await client.activeAlertDesign().then(
    (a) => a.design_id,
    () => null,
  )
  const packPlaying = before !== null && ids.has(before)
  if (!(await perform())) return { ok: false, failed: [] }
  const failed: string[] = []
  for (const o of plan.overlays) {
    try {
      await client.deleteOverlay(o.id)
    } catch {
      failed.push(o.name)
    }
  }
  if (packPlaying && plan.alert?.kind === 'restore' && plan.alert.id !== null) {
    try {
      if ((await client.activeAlertDesign()).design_id === null) {
        await client.setActiveAlertDesign(plan.alert.id)
      }
    } catch {
      failed.push(plan.alert.name ?? 'Your earlier alert')
    }
  }
  forget(ids)
  return { ok: true, failed }
}
