import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BUILTINS } from '@ferrocast/designs'
import { FerroClient, type ThemeDesign } from '@ferrocast/api'
import { DEMO_TOKEN, DemoEngine } from '@ferrocast/api/demo'
import { Toaster } from '@ferrocast/ui'
import { useLive } from './store'
import { useThemeStore, type ThemeStore } from './theme-store'

let root: Root | null = null
let demo: DemoEngine | null = null

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve()
  })
}

async function mountStore(engine: DemoEngine, onChanged = () => {}): Promise<() => ThemeStore> {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const client = new FerroClient({
    base: engine.base,
    token: DEMO_TOKEN,
    fetch: engine.fetch,
    sleep: async () => {},
  })
  useLive.setState({ conn: { client } as never })
  let latest!: ThemeStore
  function Probe() {
    latest = useThemeStore(onChanged)
    return null
  }
  const el = document.body.appendChild(document.createElement('div'))
  root = createRoot(el)
  await act(async () => {
    root!.render(
      <>
        <Probe />
        <Toaster />
      </>,
    )
  })
  return () => latest
}

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount())
    root = null
  }
  demo?.dispose()
  demo = null
  document.body.innerHTML = ''
})

describe('useThemeStore 4.2 catalog contract', () => {
  it('excludes core: true built-ins, tracks source/refreshError, and uninstalls pulled packs', async () => {
    demo = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const builtinTheme = BUILTINS.find((d): d is ThemeDesign => d.kind === 'theme')!
    demo.addCoreStoreItem(builtinTheme)

    let changedCount = 0
    const getStore = await mountStore(demo, () => {
      changedCount += 1
    })
    await flush()

    const initial = getStore()
    expect(initial.status).toBe('ready')
    expect(initial.source).toBe('cloud')
    expect(initial.refreshError).toBeNull()
    expect(initial.items.some((i) => i.id === builtinTheme.id)).toBe(false)

    // Switch to cached fallback while cloud is unreachable -> keeps cached items and sets offline.
    demo.setStoreSource('cache', { code: 'store_unreachable', message: 'Offline.' })
    await act(async () => {
      getStore().reload(false)
    })
    await flush()
    expect(getStore().status).toBe('offline')
    expect(getStore().source).toBe('cache')
    expect(getStore().refreshError).toEqual({ code: 'store_unreachable', message: 'Offline.' })
    expect(getStore().items.length).toBeGreaterThan(0)

    // Bundled day-0 offline (with core built-ins only, 0 community themes) -> status is offline.
    demo.setStoreSource('bundled', { code: 'store_unreachable', message: 'Offline.' })
    await act(async () => {
      getStore().reload(false)
    })
    await flush()
    expect(getStore().status).toBe('offline')
    expect(getStore().source).toBe('bundled')
    expect(getStore().items).toEqual([])

    // Bundled with 404 catalog-not-published error -> empty (not an offline error).
    demo.setStoreSource('bundled', {
      code: 'store_unreachable',
      message: 'The catalog server didn’t answer: it said 404 Not Found',
    })
    await act(async () => {
      getStore().reload(false)
    })
    await flush()
    expect(getStore().status).toBe('empty')
    expect(getStore().source).toBe('bundled')

    // Back online: install a theme, pull it, then verify pulled tombstone + uninstall by id/title.
    demo.setStoreSource('cloud', null)
    await act(async () => {
      getStore().reload(false)
    })
    await flush()

    const target = getStore().items.find((i) => i.kind === 'theme')!
    await act(async () => {
      await getStore().install(target)
    })
    await flush()

    demo.pullStoreItem(target.id, 'Removed from Store for a shader bug')
    await act(async () => {
      getStore().reload(false)
    })
    await flush()

    expect(getStore().pulled).toEqual([
      expect.objectContaining({ id: target.id, reason: 'Removed from Store for a shader bug' }),
    ])
    expect(getStore().installed.find((r) => r.item_id === target.id)?.pulled_reason).toBe(
      'Removed from Store for a shader bug',
    )

    const beforeChanged = changedCount
    await act(async () => {
      await getStore().uninstall({ id: target.id, title: target.title })
    })
    await flush()
    expect(getStore().installed.some((r) => r.item_id === target.id)).toBe(false)
    expect(changedCount).toBeGreaterThan(beforeChanged)
    expect(getStore().refreshing).toBe(false)
    expect(document.body.textContent).toContain(`${target.title} uninstalled.`)
    expect(document.body.textContent).not.toContain('Undo brings it back')
  })
})
