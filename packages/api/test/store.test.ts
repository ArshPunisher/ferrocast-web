import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  FerroClient,
  baseLook,
  isCatalogNotPublishedError,
  newAlertDesign,
  parseFerrocastStoreLink,
  safeCreatorLinkUrl,
  storeApi,
  storeInstalledPulledReason,
  storeNeedsAppText,
  type ApiError,
  type Design,
} from '../src'
import { DEMO_TOKEN, DemoEngine } from '../src/demo'

function setup() {
  const demo = new DemoEngine({ latencyMs: 0, autoplay: false })
  const client = new FerroClient({
    base: demo.base,
    token: DEMO_TOKEN,
    fetch: demo.fetch,
    sleep: async () => {},
  })
  return { demo, client, store: storeApi(client) }
}

afterEach(() => vi.restoreAllMocks())

describe('Community Store client & demo engine (R37)', () => {
  it('a freshly installed design has updated_at equal to created_at even when the clock ticks between steps', async () => {
    // Regression: the install read the clock for created_at and the design list read it again for
    // updated_at, so a millisecond boundary between the two (a busy machine) made them differ.
    let t = 1_800_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => t++)
    const { store } = setup()
    const inst = await store.install('intermission-slate')
    expect(inst.designs.length).toBeGreaterThan(0)
    for (const d of inst.designs) expect(d.updated_at, d.id).toBe(d.created_at)
  })

  it('an item that asks for a newer Ferrocast is listed, marked, and refused with 409 on install', async () => {
    const { demo, store } = setup()
    demo.setStoreItemMinApp('aurora-pulse', '99.0.0')
    demo.setStoreItemMinApp('intermission-slate', '0.0.1')
    const items = (await store.catalog()).items
    const aurora = items.find((i) => i.id === 'aurora-pulse')!
    expect(aurora.min_app_version).toBe('99.0.0')
    expect(aurora.needs_newer_app).toBe(true)
    expect(storeNeedsAppText(aurora)).toBe('Needs Ferrocast 99.0.0 or later')
    const ok = items.find((i) => i.id === 'intermission-slate')!
    expect(ok.needs_newer_app).toBe(false)
    expect(storeNeedsAppText(ok)).toBeNull()
    expect(items.find((i) => i.id === 'foundry-goal-widget')!.min_app_version).toBeNull()
    await expect(store.install('aurora-pulse')).rejects.toMatchObject({
      status: 409,
      code: 'store_needs_newer_app',
    })
    expect((await store.installed()).installed).toEqual([])
    await store.install('intermission-slate')
  })

  it("the demo compares an item's minimum with the version its own status reports", async () => {
    const { demo, client, store } = setup()
    const current = (await client.updates()).current
    demo.setStoreItemMinApp('aurora-pulse', current)
    demo.setStoreItemMinApp('foundry-goal-widget', '3.9.0')
    const items = (await store.catalog()).items
    expect(items.find((i) => i.id === 'aurora-pulse')!.needs_newer_app).toBe(false)
    expect(items.find((i) => i.id === 'foundry-goal-widget')!.needs_newer_app).toBe(true)
    await store.install('aurora-pulse')
  })

  it('validates ferrocast:// install links and safe creator URLs strictly', () => {
    expect(parseFerrocastStoreLink('ferrocast://store/install/aurora-pulse')).toEqual({
      action: 'install',
      id: 'aurora-pulse',
      version: null,
    })
    expect(parseFerrocastStoreLink('ferrocast://install/foundry-goal-widget?v=1.0.0')).toEqual({
      action: 'install',
      id: 'foundry-goal-widget',
      version: '1.0.0',
    })
    expect(parseFerrocastStoreLink('ferrocast://store/item/intermission-slate')).toEqual({
      action: 'view',
      id: 'intermission-slate',
      version: null,
    })
    for (const bad of [
      'https://evil.com/store/install/aurora-pulse',
      'ferrocast://evil.com/install/aurora-pulse',
      'ferrocast://store/install/../secrets',
      'ferrocast://store/install/bad%2fid',
      'ferrocast://store/install/aurora-pulse?evil=1',
      'ferrocast://store/install/Bad!Id',
    ]) {
      expect(parseFerrocastStoreLink(bad), bad).toBeNull()
    }

    expect(safeCreatorLinkUrl('https://github.com/ArshPunisher')).toBe(
      'https://github.com/ArshPunisher',
    )
    for (const badUrl of [
      'javascript:alert(1)',
      'http://example.com',
      'https://127.0.0.1:47820/secret',
      'https://192.168.1.1/admin',
      'https://user:pass@github.com',
    ]) {
      expect(safeCreatorLinkUrl(badUrl), badUrl).toBeNull()
    }
  })

  it('installs, updates, uninstalls, undoes in one click, and resolves ferrocast:// without auto-installing', async () => {
    const { demo, store, client } = setup()
    const cat = await store.catalog()
    expect(cat.items.length).toBeGreaterThanOrEqual(5)
    expect(cat.creators.length).toBe(3)

    // Resolving a link always asks confirmation and never installs.
    const countBefore = (await store.installed()).installed.length
    const preview = await store.resolveLink('ferrocast://store/install/aurora-pulse')
    expect(preview.requires_confirmation).toBe(true)
    expect(preview.item.id).toBe('aurora-pulse')
    expect((await store.installed()).installed.length).toBe(countBefore)

    // Install theme -> adds designs; Undo -> removes them cleanly.
    const inst = await store.install('aurora-pulse')
    expect(inst.designs.length).toBe(2)
    expect((await client.designs()).some((d) => d.name === 'Aurora Pulse')).toBe(true)
    const undone = await store.undo(inst.undo.token)
    expect(undone.reverted_action).toBe('install')
    expect((await client.designs()).some((d) => d.name === 'Aurora Pulse')).toBe(false)

    // Install custom sandboxed p2e alert -> adds custom variation on follow rule.
    const alertInst = await store.install('arcade-ticker-alert')
    expect(alertInst.installed?.rule_ids.length).toBe(1)
    const follow = (await client.alertRules()).find((r) => r.kinds.includes('follow'))
    expect(
      follow?.variations.some(
        (v) => v.id.startsWith('store:arcade-ticker-alert:') && v.custom_enabled,
      ),
    ).toBe(true)

    // Install overlay, bump catalog version to 1.2.0, update, then Undo update -> back to 1.1.0.
    await store.install('intermission-slate')
    demo.bumpStoreItemVersion('intermission-slate', '1.2.0')
    const bumpedCat = await store.catalog(true)
    expect(bumpedCat.items.find((i) => i.id === 'intermission-slate')?.update_available).toBe(true)
    const upd = await store.update('intermission-slate')
    expect(upd.installed?.version).toBe('1.2.0')
    await store.undo(upd.undo.token)
    const afterUndo = await store.installed()
    expect(afterUndo.installed.find((i) => i.item_id === 'intermission-slate')?.version).toBe(
      '1.1.0',
    )
  })

  it('bumps updated_at on Store install, update, update-undo, and uninstall-undo', async () => {
    const { demo, store, client } = setup()
    const before = Date.now()
    const inst = await store.install('intermission-slate')
    const afterInstall = Date.now()
    const v1 = inst.designs[0]!
    expect(v1.created_at).toBeGreaterThanOrEqual(before)
    expect(v1.created_at).toBeLessThanOrEqual(afterInstall)
    expect(v1.updated_at).toBe(v1.created_at)

    demo.bumpStoreItemVersion('intermission-slate', '1.2.0')
    await store.catalog(true)
    const upd = await store.update('intermission-slate')
    const v2 = await client.design(v1.id)
    expect(v2.created_at).toBe(v1.created_at)
    expect(v2.updated_at).toBeGreaterThan(v1.updated_at)
    await expect(client.saveDesign({ ...v1, name: 'Stale v1' })).rejects.toMatchObject({
      status: 409,
      code: 'design_changed',
    } satisfies Partial<ApiError>)

    await store.undo(upd.undo.token)
    const afterUpdateUndo = await client.design(v1.id)
    expect(afterUpdateUndo.updated_at).toBeGreaterThan(v2.updated_at)
    await expect(client.saveDesign({ ...v2, name: 'Stale v2' })).rejects.toMatchObject({
      status: 409,
      code: 'design_changed',
    } satisfies Partial<ApiError>)

    const removed = await store.uninstall('intermission-slate')
    await store.undo(removed.undo.token)
    const afterUninstallUndo = await client.design(v1.id)
    expect(afterUninstallUndo.updated_at).toBeGreaterThan(afterUpdateUndo.updated_at)
    await expect(
      client.saveDesign({ ...afterUpdateUndo, name: 'Stale pre-uninstall' }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'design_changed',
    } satisfies Partial<ApiError>)
  })

  it('keeps installed items working and uninstallable even when catalog verification fails', async () => {
    const { demo, store } = setup()
    await store.install('foundry-goal-widget')
    demo.setStoreFault('bad_signature')
    await expect(store.catalog(true)).rejects.toMatchObject({
      status: 502,
      code: 'store_bad_signature',
    } satisfies Partial<ApiError>)
    demo.setStoreFault('oversized')
    await expect(store.catalog(true)).rejects.toMatchObject({
      status: 413,
      code: 'store_catalog_too_large',
    })

    const stillInstalled = await store.installed()
    expect(stillInstalled.installed.some((i) => i.item_id === 'foundry-goal-widget')).toBe(true)
    const removed = await store.uninstall('foundry-goal-widget')
    expect(removed.action).toBe('uninstall')
    await store.undo(removed.undo.token)
    expect(
      (await store.installed()).installed.some((i) => i.item_id === 'foundry-goal-widget'),
    ).toBe(true)
  })

  it('refuses every private or loopback spelling of a creator link', () => {
    for (const bad of [
      'https://[::1]/',
      'https://[::ffff:127.0.0.1]/',
      'https://[::ffff:10.0.0.5]/',
      'https://[fc00::1]/',
      'https://[fd12:3456::1]/',
      'https://[fe80::1]/',
      'https://[::]/',
      'https://0.0.0.0/',
      'https://127.0.0.2/',
      'https://169.254.169.254/',
      'https://10.1.2.3/',
      'https://192.168.1.1/',
      'https://172.16.0.1/',
      'https://100.64.0.1/',
      'https://localhost/',
      'https://printer.local/',
      'https://LOCALHOST./',
    ]) {
      expect(safeCreatorLinkUrl(bad), bad).toBeNull()
    }
    for (const good of [
      'https://example.com/me',
      'https://github.com/user',
      'https://[2606:4700::1111]/',
    ]) {
      expect(safeCreatorLinkUrl(good), good).not.toBeNull()
    }
  })

  it('puts the session in an asset URL so an image can load it', () => {
    const client = { baseUrl: 'http://127.0.0.1:47820', sessionToken: 'tok123' } as never
    const url = storeApi(client).assetUrl('aurora-pulse', 'preview 1.png')
    expect(url).toBe(
      'http://127.0.0.1:47820/api/v1/store/assets/aurora-pulse/preview%201.png?session=tok123',
    )
  })

  it('a Ferrocast link has no port or fragment and only a version parameter', () => {
    expect(parseFerrocastStoreLink('ferrocast://store/install/aurora-pulse?v=1.0.0')).toEqual({
      action: 'install',
      id: 'aurora-pulse',
      version: '1.0.0',
    })
    for (const bad of [
      'ferrocast://store:8080/install/aurora-pulse',
      'ferrocast://store/install/aurora-pulse#frag',
      'ferrocast://store/install/aurora-pulse?x=1',
      'ferrocast://store/install/aurora-pulse?v=1.0.0&x=1',
      'ferrocast://evil/install/aurora-pulse',
    ]) {
      expect(parseFerrocastStoreLink(bad), bad).toBeNull()
    }
  })
})

describe('the demo Store’s themes (the Themes library grid)', () => {
  it('has original themes across the genres, one vertical, with install counts', async () => {
    const { store } = setup()
    const themes = (await store.catalog()).items.filter((i) => i.kind === 'theme')
    expect(themes.map((t) => t.id)).toEqual(
      expect.arrayContaining([
        'aurora-pulse',
        'molten-studio-frame',
        'tracer-grid',
        'ember-hollow',
        'apex-lane',
        'porch-lantern',
        'pocket-portrait',
      ]),
    )
    const tags = new Set(themes.flatMap((t) => t.tags))
    for (const t of ['shooter', 'fantasy', 'racing', 'cozy', 'vertical'])
      expect(tags.has(t), t).toBe(true)
    expect(themes.every((t) => t.stats.installs > 0 && t.preview.design?.kind === 'theme')).toBe(
      true,
    )
    const portrait = themes.find((t) => t.id === 'pocket-portrait')!
    expect(
      portrait.preview.design?.kind === 'theme' &&
        portrait.preview.design.content.scenes.every((s) => s.height > s.width),
    ).toBe(true)
  })

  it('installs one into a real theme design that Undo removes again', async () => {
    const { store, client } = setup()
    const res = await store.install('tracer-grid')
    expect(res.designs).toHaveLength(1)
    const [d] = res.designs
    expect(d!.kind).toBe('theme')
    expect(d!.built_in).toBe(false)
    expect(
      (await store.installed()).installed.find((r) => r.item_id === 'tracer-grid')?.design_ids,
    ).toEqual([d!.id])
    await store.undo()
    expect((await client.designs()).some((x) => x.id === d!.id)).toBe(false)
  })

  it('an empty catalog (the real one today) answers with no items and is not an error', async () => {
    const { demo, store } = setup()
    demo.setStoreFault('empty')
    const cat = await store.catalog()
    expect(cat.items).toEqual([])
    expect(cat.stale).toBe(false)
    demo.setStoreFault(null)
    expect((await store.catalog()).items.length).toBeGreaterThan(5)
  })
})

describe('cloud store contract fields (Slice 5)', () => {
  it('exposes source, refresh_error, core, schema_version, abilities, scenes_hint, and has_alerts without inventing pulled', async () => {
    const { demo, store } = setup()
    const fresh = await store.catalog()
    expect(fresh.source).toBe('cloud')
    expect(fresh.refresh_error).toBeNull()
    expect('pulled' in fresh).toBe(false)
    const aurora = fresh.items.find((i) => i.id === 'aurora-pulse')!
    expect(aurora.core).toBe(false)
    expect(aurora.schema_version).toBe(1)
    expect(aurora.abilities).toEqual(['design.v1'])

    // Community item without preview.design can expose scenes_hint and has_alerts.
    demo.setStorePreviewHints('aurora-pulse', {
      scenes_hint: 5,
      has_alerts: true,
      omitDesign: true,
    })
    const hinted = (await store.catalog()).items.find((i) => i.id === 'aurora-pulse')!
    expect(hinted.preview.design).toBeUndefined()
    expect(hinted.preview.scenes_hint).toBe(5)
    expect(hinted.preview.has_alerts).toBe(true)

    // Cache / bundled fallback returns 200 on fresh=false with refresh_error, while fresh=true errors.
    demo.setStoreSource('cache', { code: 'store_unreachable', message: 'Offline.' })
    const cached = await store.catalog(false)
    expect(cached.source).toBe('cache')
    expect(cached.refresh_error).toEqual({ code: 'store_unreachable', message: 'Offline.' })
    expect(cached.items.length).toBeGreaterThan(0)
    await expect(store.catalog(true)).rejects.toMatchObject({
      status: 502,
      code: 'store_unreachable',
    })

    demo.setStoreSource('bundled', {
      code: 'store_unreachable',
      message: 'The catalog server didn’t answer: it said 404 Not Found',
    })
    const bundled = await store.catalog(false)
    expect(bundled.source).toBe('bundled')
    expect(bundled.items).toEqual([])
    expect(isCatalogNotPublishedError(bundled.refresh_error)).toBe(true)
    expect(isCatalogNotPublishedError({ code: 'store_unreachable', message: 'timeout' })).toBe(
      false,
    )
  })

  it('refuses installing core: true items and enforces pulled tombstone semantics', async () => {
    const { demo, store, client } = setup()
    const coreAlert: Design = {
      ...newAlertDesign('Core Alert', baseLook()),
      id: 'builtin.core-test',
      built_in: true,
      branded: true,
      origin: { type: 'built_in', from: null },
    }
    demo.addCoreStoreItem(coreAlert)
    const withCore = await store.catalog()
    const coreItem = withCore.items.find((i) => i.id === 'builtin.core-test')!
    expect(coreItem.core).toBe(true)
    expect(coreItem.schema_version).toBe(1)
    expect(coreItem.abilities).toEqual(['design.v1'])
    await expect(store.install('builtin.core-test')).rejects.toMatchObject({
      status: 409,
      code: 'store_core_builtin',
    })

    // Install a community theme with an alert companion, activate it, then pull the pack.
    const inst = await store.install('aurora-pulse')
    const alertDesign = inst.designs.find((d) => d.kind === 'alert')!
    await client.setActiveAlertDesign(alertDesign.id)

    demo.pullStoreItem('aurora-pulse', 'Removed due to a display bug')
    const afterPull = await store.catalog()
    expect(afterPull.items.some((i) => i.id === 'aurora-pulse')).toBe(false)
    expect('pulled' in afterPull).toBe(false)
    const instRow = afterPull.installed.find((r) => r.item_id === 'aurora-pulse')!
    expect(instRow.pulled_reason).toBe('Removed due to a display bug')
    expect(instRow.update_available).toBe(false)
    expect(storeInstalledPulledReason(instRow)).toBe('Removed due to a display bug')
    expect(storeInstalledPulledReason({ pulled_reason: '' })).toBe(
      'Removed from the Community Store',
    )
    expect(storeInstalledPulledReason({ pulled_reason: '   ' })).toBe(
      'Removed from the Community Store',
    )
    expect(storeInstalledPulledReason({ pulled_reason: null })).toBeNull()
    expect(storeInstalledPulledReason({})).toBeNull()

    // Pulled pack cannot be installed, updated, or resolved via deep link.
    await expect(store.install('aurora-pulse')).rejects.toMatchObject({
      status: 410,
      code: 'store_item_pulled',
    })
    await expect(store.update('aurora-pulse')).rejects.toMatchObject({
      status: 410,
      code: 'store_item_pulled',
    })
    await expect(store.resolveLink('ferrocast://store/install/aurora-pulse')).rejects.toMatchObject(
      {
        status: 410,
        code: 'store_item_pulled',
      },
    )
    // Active alert from pulled pack is cleared (or swapped to sparky-peeks when available).
    expect((await client.activeAlertDesign()).design_id).toBeNull()

    // Pulled pack can still be uninstalled cleanly, and cannot be restored via undo.
    const removed = await store.uninstall('aurora-pulse')
    expect(removed.action).toBe('uninstall')
    expect((await store.installed()).installed).toEqual([])
    expect((await store.installed()).last_undo).toBeNull()
    await expect(store.undo(removed.undo.token)).rejects.toMatchObject({
      status: 410,
      code: 'store_item_pulled',
    })
  })

  it('rejects unsafe Store CSS and canonicalizes valid Store CSS comments/escapes on install', async () => {
    for (const [itemId, css] of [
      ['aurora-pulse', 'a{background:u\\72l(https://x)}'],
      ['aurora-pulse', 'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}'],
      ['aurora-pulse', 'a{/* unclosed'],
      ['arcade-ticker-alert', 'a{background:u\\72l(https://x)}'],
      [
        'arcade-ticker-alert',
        'a{background:url(data:image/png;/*);background:url(https://x);b:url(*/)}',
      ],
      ['arcade-ticker-alert', 'a{content:"/*";background:url(https://attacker.example/x);b:"*/"}'],
    ] as const) {
      const { demo, store } = setup()
      demo.setStoreItemCss(itemId, css)
      await expect(store.install(itemId), `${itemId}:${css}`).rejects.toMatchObject({
        status: 422,
        code: 'store_unsafe_package',
      })
    }

    const { demo, store } = setup()
    demo.setStoreItemCss('aurora-pulse', '/* note */.bullet::before{content:"\\2022"}')
    const inst = await store.install('aurora-pulse')
    const alertDesign = inst.designs.find((d) => d.kind === 'alert')
    expect(alertDesign).toBeDefined()
    if (alertDesign?.kind === 'alert') {
      const lookCss = Object.values(alertDesign.content.events)[0]?.variations[0]?.look.css
      expect(lookCss).toBe('.bullet::before{content:"•"}')
    }
  })
})
