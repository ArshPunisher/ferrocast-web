import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Design, Overlay, StoreInstalledItem, StoreUndoSummary } from '@ferrocast/api'
import { planStoreUndo, rememberPrevAlert, runStoreUndo, type UndoClient } from './store-undo'

const undo: StoreUndoSummary = {
  token: 't1',
  action: 'install',
  item_id: 'pack',
  item_title: 'Pack',
  created_at: 1,
}
const rec = {
  item_id: 'pack',
  kind: 'theme',
  design_ids: ['th-land', 'th-vert', 'pack-alert'],
} as unknown as StoreInstalledItem

const theme = (id: string, alert: string | null = 'pack-alert') =>
  ({
    id,
    kind: 'theme',
    name: id,
    content: { alert_design: alert, scenes: [] },
  }) as unknown as Design
const alertDesign = (id: string, name = id) => ({ id, kind: 'alert', name }) as unknown as Design

function overlay(id: string, designId: string | null): Overlay {
  return {
    id,
    name: `Overlay ${id}`,
    design: designId ? { id: designId, scene: 'x', branded: true, follows: true } : null,
  } as unknown as Overlay
}

function fake(state: { active: string | null; overlays?: Overlay[]; alerts?: Design[] }) {
  const calls: string[] = []
  const client: UndoClient = {
    activeAlertDesign: vi.fn(async () => ({ design_id: state.active })),
    setActiveAlertDesign: vi.fn(async (id: string | null) => {
      calls.push(`set:${id}`)
      state.active = id
      return { design_id: id }
    }),
    overlays: vi.fn(async () => state.overlays ?? []),
    deleteOverlay: vi.fn(async (id: string) => {
      calls.push(`del:${id}`)
    }),
    designs: vi.fn(async () => state.alerts ?? []),
  }
  return { client, calls }
}

beforeEach(() => localStorage.clear())

describe('rememberPrevAlert', () => {
  it('remembers the alert that was active before a theme was used', async () => {
    const s = { active: 'mine' as string | null, alerts: [alertDesign('mine', 'My alert')] }
    const { client } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toEqual({ kind: 'restore', id: 'mine', name: 'My alert' })
  })

  it('a second use that finds the pack own alert active keeps the first memory', async () => {
    const s = { active: 'mine' as string | null, alerts: [alertDesign('mine', 'My alert')] }
    const { client } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    await rememberPrevAlert(client, theme('th-land'))
    await rememberPrevAlert(client, theme('th-vert'))
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toMatchObject({ kind: 'restore', id: 'mine' })
  })

  it('never throws when the active alert cannot be read', async () => {
    const { client } = fake({ active: null })
    client.activeAlertDesign = vi.fn(async () => {
      throw new Error('offline')
    })
    await expect(rememberPrevAlert(client, theme('th-land'))).resolves.toBeUndefined()
  })
})

describe('which alert comes back', () => {
  it('the one that was playing before the latest use, when the person changed it in between', async () => {
    const s = {
      active: 'a' as string | null,
      alerts: [alertDesign('a', 'Alert A'), alertDesign('b', 'Alert B')],
    }
    const { client } = fake(s)
    await rememberPrevAlert(client, theme('th-land')) // A was playing
    s.active = 'pack-alert'
    await new Promise((r) => setTimeout(r, 2))
    s.active = 'b' // the person picks B
    await rememberPrevAlert(client, theme('th-vert')) // then uses the vertical layout
    s.active = 'pack-alert'
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toEqual({ kind: 'restore', id: 'b', name: 'Alert B' })
  })
})

describe('planStoreUndo', () => {
  it('lists the overlays made from the pack and nothing else', async () => {
    const { client } = fake({
      active: null,
      overlays: [
        overlay('a', 'th-land'),
        overlay('b', 'th-vert'),
        overlay('c', 'other'),
        overlay('d', null),
      ],
    })
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.overlays.map((o) => o.id)).toEqual(['a', 'b'])
  })

  it('says the alert is left unset when the pack alert is active and nothing was remembered', async () => {
    const { client } = fake({ active: 'pack-alert', overlays: [overlay('a', 'th-land')] })
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toEqual({ kind: 'unset' })
  })

  it('leaves the alert alone when the person picked another one since', async () => {
    const { client } = fake({ active: 'other-alert', overlays: [overlay('a', 'th-land')] })
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toBeNull()
    expect(plan?.overlays).toHaveLength(1)
  })

  it('needs no confirm when there is nothing the undo would take with it', async () => {
    const { client } = fake({ active: 'other-alert', overlays: [overlay('c', 'other')] })
    expect(await planStoreUndo(client, undo, rec)).toBeNull()
  })

  it('only an install is confirmed: undoing an update or an uninstall is as before', async () => {
    const { client } = fake({ active: 'pack-alert', overlays: [overlay('a', 'th-land')] })
    expect(await planStoreUndo(client, { ...undo, action: 'update' }, rec)).toBeNull()
    expect(await planStoreUndo(client, { ...undo, action: 'uninstall' }, rec)).toBeNull()
    expect(await planStoreUndo(client, undo, null)).toBeNull()
  })

  it('a remembered alert that no longer exists counts as nothing remembered', async () => {
    const s = { active: 'gone' as string | null, alerts: [] as Design[] }
    const { client } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toEqual({ kind: 'unset' })
  })

  it('a failed alert list is an error, not a deleted alert: Undo is not planned and the memory stays', async () => {
    const s = {
      active: 'prev-alert' as string | null,
      alerts: [{ id: 'prev-alert', name: 'Mine' }] as Design[],
    }
    const { client } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    ;(client.designs as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('offline'))
    await expect(planStoreUndo(client, undo, rec)).rejects.toThrow('offline')
    // Retrying once the list can be read still finds the earlier alert.
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toEqual({ kind: 'restore', id: 'prev-alert', name: 'Mine' })
  })

  it('an alert that was off before is remembered as off', async () => {
    const s = { active: null as string | null, overlays: [overlay('a', 'th-land')] }
    const { client } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    const plan = await planStoreUndo(client, undo, rec)
    expect(plan?.alert).toEqual({ kind: 'restore', id: null, name: null })
  })
})

describe('runStoreUndo', () => {
  it('undoes the install, removes the overlays, then puts the earlier alert back', async () => {
    const s = {
      active: 'mine' as string | null,
      overlays: [overlay('a', 'th-land'), overlay('b', 'th-vert')],
      alerts: [alertDesign('mine')],
    }
    const { client, calls } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    const plan = (await planStoreUndo(client, undo, rec))!
    const order: string[] = []
    const perform = vi.fn(async () => {
      order.push('undo')
      s.active = null // the engine clears the pack's alert it removed
      return true
    })
    client.deleteOverlay = vi.fn(async (id: string) => {
      order.push(`del:${id}`)
    })
    const res = await runStoreUndo(client, perform, plan, rec)
    expect(res).toEqual({ ok: true, failed: [] })
    expect(order).toEqual(['undo', 'del:a', 'del:b'])
    expect(calls).toEqual(['set:mine'])
    // The memory is used up: a later undo finds nothing remembered.
    s.active = 'pack-alert'
    expect((await planStoreUndo(client, undo, rec))?.alert).toEqual({ kind: 'unset' })
  })

  it('touches nothing when the undo itself fails', async () => {
    const { client, calls } = fake({ active: 'pack-alert', overlays: [overlay('a', 'th-land')] })
    const plan = (await planStoreUndo(client, undo, rec))!
    const res = await runStoreUndo(client, async () => false, plan, rec)
    expect(res.ok).toBe(false)
    expect(calls).toEqual([])
  })

  it('does not override an alert the person picked while the dialog was open', async () => {
    const s = {
      active: 'mine' as string | null,
      alerts: [alertDesign('mine')],
      overlays: [overlay('a', 'th-land')],
    }
    const { client, calls } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    const plan = (await planStoreUndo(client, undo, rec))!
    const res = await runStoreUndo(
      client,
      async () => {
        s.active = 'picked-meanwhile'
        return true
      },
      plan,
      rec,
    )
    expect(res.ok).toBe(true)
    expect(calls).toEqual(['del:a'])
  })

  it('puts nothing back when the person switched the pack alert off while the question was open', async () => {
    const s = {
      active: 'mine' as string | null,
      alerts: [alertDesign('mine')],
      overlays: [overlay('a', 'th-land')],
    }
    const { client, calls } = fake(s)
    await rememberPrevAlert(client, theme('th-land'))
    s.active = 'pack-alert'
    const plan = (await planStoreUndo(client, undo, rec))!
    s.active = null // switched off after the plan was made
    const res = await runStoreUndo(client, async () => true, plan, rec)
    expect(res.ok).toBe(true)
    expect(calls).toEqual(['del:a'])
  })

  it('reports an overlay that could not be removed and still does the rest', async () => {
    const s = {
      active: null as string | null,
      overlays: [overlay('a', 'th-land'), overlay('b', 'th-vert')],
    }
    const { client } = fake(s)
    client.deleteOverlay = vi.fn(async (id: string) => {
      if (id === 'a') throw new Error('locked')
    })
    const plan = (await planStoreUndo(client, undo, rec))!
    const res = await runStoreUndo(client, async () => true, plan, rec)
    expect(res).toEqual({ ok: true, failed: ['Overlay a'] })
    expect(client.deleteOverlay).toHaveBeenCalledTimes(2)
  })
})
