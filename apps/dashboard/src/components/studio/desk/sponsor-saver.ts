import type { SponsorInput } from '@ferrocast/api'

export type SaveState = 'saved' | 'saving' | 'dirty' | 'error'

interface Entry {
  /** The newest edit, whether waiting, on its way or saved. */
  input: SponsorInput
  /** `input` has not been sent yet. */
  waiting: boolean
  timer: ReturnType<typeof setTimeout> | null
  run: Promise<boolean> | null
}

/**
 * Saves edits by themselves, one request at a time for each sponsor, so an older
 * edit can't arrive after a newer one and none is dropped on the way out.
 */
export class SponsorSaver {
  private readonly entries = new Map<string, Entry>()

  constructor(
    private readonly send: (id: string, input: SponsorInput) => Promise<void>,
    /** Told of every step; the open window puts itself here. */
    public onState: (id: string, state: SaveState, error: unknown) => void,
  ) {}

  /** The newest edit that the app may not have answered yet. */
  latest(id: string): SponsorInput | null {
    return this.entries.get(id)?.input ?? null
  }

  save(id: string, input: SponsorInput, delayMs = 0): Promise<boolean> {
    const e: Entry = this.entries.get(id) ?? { input, waiting: true, timer: null, run: null }
    this.entries.set(id, e)
    e.input = input
    e.waiting = true
    if (e.timer !== null) clearTimeout(e.timer)
    e.timer = null
    if (delayMs <= 0) return this.flush(id)
    this.onState(id, 'dirty', null)
    e.timer = setTimeout(() => void this.flush(id), delayMs)
    return Promise.resolve(true)
  }

  /** Sends what waits now. True when everything is saved. */
  flush(id: string): Promise<boolean> {
    const e = this.entries.get(id)
    if (!e) return Promise.resolve(true)
    if (e.timer !== null) clearTimeout(e.timer)
    e.timer = null
    // A run under way takes the newest edit along before it ends.
    e.run ??= this.run(id, e)
    return e.run
  }

  flushAll(): void {
    for (const [id, e] of this.entries) if (e.waiting) void this.flush(id)
  }

  /** Before a sponsor is removed: nothing more is sent for it. */
  async drop(id: string): Promise<void> {
    const e = this.entries.get(id)
    if (!e) return
    if (e.timer !== null) clearTimeout(e.timer)
    e.timer = null
    e.waiting = false
    await e.run
    this.entries.delete(id)
  }

  private async run(id: string, e: Entry): Promise<boolean> {
    try {
      while (e.waiting) {
        e.waiting = false
        this.onState(id, 'saving', null)
        await this.send(id, e.input)
      }
      this.entries.delete(id)
      this.onState(id, 'saved', null)
      return true
    } catch (error) {
      e.waiting = true
      this.onState(id, 'error', error)
      return false
    } finally {
      e.run = null
    }
  }
}
