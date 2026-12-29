import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import {
  ApiError,
  cloudBotApi,
  cloudScreenAllowed,
  describeError,
  remoteHome,
  remoteScreenAllowed,
} from '@ferrocast/api'
import { Button, SparkMark, Skeleton, Toaster, Wordmark } from '@ferrocast/ui'
import {
  chooseWeb,
  cloudOffered,
  clearRemote,
  clearSession,
  isCloud,
  connect,
  demo,
  pair,
  pairCodeFromHash,
  pairRemote,
  savedRemoteClient,
  linkOf,
  setRemoteLink,
  type Connection,
  type RemoteProblem,
} from './lib/boot'
import { isLimited, loadFull, startLive, stopLive, useLive } from './lib/store'
import { isMenuMessage, runMenu } from './lib/menu'
import { refreshUpdate } from './lib/update'
import {
  ZOOM_STEP,
  fitPreview,
  togglePreviewLock,
  zoomView,
} from './components/studio/desk/preview'
import { parseRoute, useRoute } from './lib/router'
import { Shell } from './components/Shell'
import { Home } from './screens/Home'
import { StudioGlobal } from './components/studio/moments'
import { LiveAlertToasts } from './components/studio/live-alerts'
import { RemoteGate } from './components/remote'
import { SafeModeScreen } from './components/safe-mode'
import { CrashReportPrompt } from './components/crash-report-prompt'
import { StreamReportPrompt } from './components/stream-report-prompt'

// Home is in the first bundle; other screens load when first opened, and
// every screen is fetched in the background once the dashboard is idle so
// switching pages never flashes the loading placeholder.
type Loaded<T> = { default: T }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any screen props
function screen<T extends ComponentType<any>>(load: () => Promise<T>) {
  let done: T | null = null
  let pending: Promise<T> | null = null
  const preload = () =>
    (pending ??= load().then(
      (c) => (done = c),
      (e: unknown) => {
        pending = null // let the first real open try again
        throw e
      },
    ))
  const C = lazy<T>(() => {
    // A screen already fetched resolves at once (a sync thenable), so React
    // renders it in the same pass instead of showing the fallback.
    if (done) {
      const mod = done
      return { then: (ok: (v: Loaded<T>) => void) => ok({ default: mod }) } as Promise<Loaded<T>>
    }
    return preload().then((c) => ({ default: c }))
  })
  screens.push(preload)
  return C
}
const screens: Array<() => Promise<unknown>> = []
/** Fetch every screen's code in the background (errors retry on first open). */
function preloadScreens() {
  for (const p of screens) p().catch(() => undefined)
}
const Chat = screen(() => import('./screens/Chat').then((m) => m.Chat))
const AlertsEditor = screen(() => import('./screens/AlertsEditor').then((m) => m.AlertsEditor))
const Overlays = screen(() => import('./screens/Overlays').then((m) => m.Overlays))
const OverlayEditor = screen(() => import('./screens/OverlayEditor').then((m) => m.OverlayEditor))
const Moderation = screen(() => import('./screens/Moderation').then((m) => m.Moderation))
const Bot = screen(() => import('./screens/Bot').then((m) => m.Bot))
const Community = screen(() => import('./screens/Community').then((m) => m.Community))
const Recap = screen(() => import('./screens/Recap').then((m) => m.Recap))
const Tips = screen(() => import('./screens/Tips').then((m) => m.Tips))
const Designs = screen(() => import('./screens/Designs').then((m) => m.Designs))
const Designer = screen(() => import('./screens/Designer').then((m) => m.Designer))
const Store = screen(() => import('./screens/Store').then((m) => m.Store))
const Import = screen(() => import('./screens/Import').then((m) => m.Import))
const Studio = screen(() => import('./screens/Studio').then((m) => m.Studio))
const Reels = screen(() => import('./screens/Reels').then((m) => m.Reels))
const Settings = screen(() => import('./screens/Settings').then((m) => m.Settings))
const History = screen(() => import('./screens/History').then((m) => m.History))
const Plans = screen(() => import('./screens/Plans').then((m) => m.Plans))
const Account = screen(() => import('./screens/Account').then((m) => m.Account))
const Cloud = screen(() => import('./screens/Cloud').then((m) => m.Cloud))
const Onboarding = screen(() => import('./screens/Onboarding').then((m) => m.Onboarding))

type Phase =
  | { kind: 'booting' }
  | { kind: 'pairing'; base: string; code: string; error: string | null; hint: string | null }
  | { kind: 'failed'; error: ApiError | null; message: string; hint: string | null }
  | { kind: 'ready' }
  /** A phone through Ferrocast's servers that can't show the dashboard yet. */
  | {
      kind: 'remote'
      problem: RemoteProblem | { pairing: string } | { failed: string; hint: string | null }
    }

async function hydrate(conn: Connection): Promise<boolean> {
  const live = useLive.getState()
  live.setConn(conn)
  if (isLimited(conn.remote)) {
    // A phone whose PC is off, the cloud bot standing in (M10): only the cloud's chat loads
    // (the relay answers no status, queue or events); the screens are chat, bans, history.
    const chat = await conn.client.chat(200)
    live.seed({ chat, events: [] })
    startLive(conn)
    return true
  }
  const done = await loadFull(conn)
  startLive(conn)
  return done
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: 'booting' })
  const [setupDone, setSetupDone] = useState(true)
  const [safeModeDismissed, setSafeModeDismissed] = useState(false)
  const conn = useLive((s) => s.conn)
  const remoteNow = useLive((s) => s.remote)
  const safeMode = useLive((s) => s.status?.safe_mode ?? null)
  const route = useRoute()

  // StrictMode (and "Try again") can start a boot while another is still running; only
  // the newest one may change what's on screen.
  const bootId = useRef(0)

  const start = useCallback(async (c: Connection, id: number) => {
    try {
      const done = await hydrate(c)
      if (id !== bootId.current) return
      // A phone never runs first-time setup: that's on the PC (accounts, OBS).
      // Cloud mode is set up on its Cloud page, never the PC's first run.
      setSetupDone(done || c.mode === 'remote' || c.remote !== undefined || isCloud(c))
      setSafeModeDismissed(false)
      setPhase({ kind: 'ready' })
    } catch (e) {
      if (id !== bootId.current) return
      stopLive()
      const err = e instanceof ApiError ? e : null
      const d = describeError(e)
      if (err?.status === 401 && c.mode === 'browser') clearSession()
      if (c.mode === 'remote' || c.remote) {
        // The PC went off between "online" and loading, or this phone was removed.
        if (err?.code === 'pc_offline')
          return setPhase({
            kind: 'remote',
            problem:
              c.remote?.cloudPaused && c.remote.role === 'owner' ? 'cloud_paused' : 'pc_offline',
          })
        // Removed: forget the token. Pro paused: keep it, it works again once Pro is back.
        if (err?.status === 401) {
          clearRemote()
          return setPhase({ kind: 'remote', problem: 'unpaired' })
        }
        if (err?.status === 402) return setPhase({ kind: 'remote', problem: 'pro_paused' })
      }
      setPhase({ kind: 'failed', error: err, message: d.message, hint: d.hint })
    }
  }, [])

  const boot = useCallback(async () => {
    const id = ++bootId.current
    setPhase({ kind: 'booting' })
    let r
    try {
      r = await connect()
    } catch (e) {
      // Only a phone's first check can fail here (the relay can't be reached).
      if (id !== bootId.current) return
      const d = describeError(e)
      setPhase({ kind: 'remote', problem: { failed: d.message, hint: d.hint } })
      return
    }
    if (id !== bootId.current) return
    if ('remoteProblem' in r) {
      setPhase({ kind: 'remote', problem: r.remoteProblem })
      return
    }
    if ('remotePairing' in r) {
      setPhase({ kind: 'remote', problem: { pairing: r.remotePairing.code } })
      try {
        await pairRemote(r.remotePairing.api, r.remotePairing.code)
      } catch (e) {
        if (id !== bootId.current) return
        // The code is single use: drop it so "Try again" doesn't resend a spent code.
        history.replaceState(null, '', location.pathname + location.search)
        const d = describeError(e)
        setPhase({ kind: 'remote', problem: { failed: d.message, hint: d.hint } })
        return
      }
      if (id !== bootId.current) return
      void boot()
      return
    }
    if ('unpaired' in r) {
      setPhase({
        kind: 'failed',
        error: null,
        message: 'Link this browser to Ferrocast',
        hint: 'In the Ferrocast app, open Settings → Other devices → “Make a link”, then open that link here. Links work once and last 2 minutes.',
      })
      return
    }
    if ('pairing' in r) {
      setPhase({
        kind: 'pairing',
        base: r.pairing.base,
        code: r.pairing.code,
        error: null,
        hint: null,
      })
      try {
        const c = await pair(r.pairing.base, r.pairing.code)
        if (id !== bootId.current) return
        await start(c, id)
      } catch (e) {
        if (id !== bootId.current) return
        // The code is single use: drop it so "Try again" doesn't resend a spent code.
        history.replaceState(null, '', location.pathname + location.search)
        const d = describeError(e)
        setPhase({
          kind: 'pairing',
          base: r.pairing.base,
          code: r.pairing.code,
          error: d.message,
          hint: d.hint,
        })
      }
      return
    }
    await start(r, id)
  }, [start])

  useEffect(() => {
    void boot()
    return () => stopLive()
  }, [boot])

  // Once the dashboard is up, fetch the other screens while nothing else runs.
  const ready = phase.kind === 'ready'
  useEffect(() => {
    if (!ready) return
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 400))
    const cancel = window.cancelIdleCallback ?? window.clearTimeout
    const id = idle(preloadScreens)
    return () => cancel(id)
  }, [ready])

  // The Mac menu bar (the desktop app) hands the page what an item means.
  const menuClient = conn?.client
  useEffect(() => {
    const onMenu = (e: Event) => {
      const msg = (e as CustomEvent).detail as unknown
      if (!isMenuMessage(msg)) return
      runMenu(msg, {
        navigate: (hash) => {
          window.location.hash = hash
        },
        checkUpdates: async () => {
          if (!menuClient) return
          await menuClient.checkUpdates()
          await refreshUpdate(menuClient)
        },
        toggleLock: togglePreviewLock,
        zoom: (how) =>
          how === 'fit' ? fitPreview() : zoomView(how === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP),
      })
    }
    window.addEventListener('ferrocast:menu', onMenu)
    const onDeeplink = (e: Event) => {
      const detail = (e as CustomEvent<{ uri?: unknown }>).detail
      const uri = typeof detail?.uri === 'string' ? detail.uri : null
      if (uri) window.location.hash = `#/store?link=${encodeURIComponent(uri)}`
    }
    window.addEventListener('ferrocast:deeplink', onDeeplink)
    return () => {
      window.removeEventListener('ferrocast:menu', onMenu)
      window.removeEventListener('ferrocast:deeplink', onDeeplink)
    }
  }, [menuClient])

  // The app restarted (or forgot this browser): the live socket only retries, so ask once
  // whether this tab is still signed in, and if not, show "Link this browser" instead of
  // old data that never updates.
  const socket = useLive((s) => s.socket)
  useEffect(() => {
    // (The desktop window's token can't go stale: the app reloads it. A phone hears it from
    // its live socket's close code or ticket instead, below.)
    if (socket !== 'retrying' || !conn || conn.mode === 'desktop' || conn.mode === 'remote') return
    let gone = false
    const c = conn
    void c.client.status().catch((e: unknown) => {
      if (gone || !(e instanceof ApiError) || e.status !== 401) return
      clearSession()
      void boot()
    })
    return () => {
      gone = true
    }
  }, [socket, conn, boot])

  // A phone's live socket closed for good (removed 4401, Pro paused 4402, open in another
  // tab 4409): show why instead of a dashboard that never updates.
  const remoteGone = useLive((s) => s.remoteGone)
  useEffect(() => {
    if (!remoteGone) return
    useLive.setState({ remoteGone: null })
    setPhase({ kind: 'remote', problem: remoteGone })
  }, [remoteGone])

  // A pairing link pasted into a tab that's already open only changes the hash: pair now
  // instead of waiting for a reload.
  useEffect(() => {
    const onHash = () => {
      if (pairCodeFromHash()) void boot()
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [boot])

  // An owner's phone with the PC off switches the cloud bot back on: chat and bans open.
  const cloudOn = async () => {
    const c = useLive.getState().conn
    const client = c?.client ?? savedRemoteClient('owner')
    if (!client) throw new ApiError(401, 'unauthorized', 'This phone isn’t paired any more.')
    await cloudBotApi(client).setEnabled(true)
    if (c?.mode === 'demo' && c.remote) {
      // The demo keeps its engine (a boot would start it again from the address).
      const remote = {
        ...c.remote,
        cloud: true,
        cloudPaused: false,
        cloudModeration: window.__ferrocastDemo?.cloudModeration() ?? {},
      }
      const next = { ...c, remote }
      setRemoteLink(linkOf(remote))
      await start(next, ++bootId.current)
      return
    }
    await boot()
  }

  const tryDemo = async () => {
    const id = ++bootId.current
    setPhase({ kind: 'booting' })
    await start(await demo(), id)
  }

  if (phase.kind === 'booting' || (phase.kind === 'ready' && !conn)) return <Splash />
  // The web dashboard with no PC to open: cloud mode runs without one (CLOUD.md).
  const useCloud = () => {
    chooseWeb('cloud')
    history.replaceState(null, '', `${location.pathname}${location.search}#/cloud`)
    void boot()
  }
  if (phase.kind === 'remote')
    return (
      <RemoteGate
        problem={phase.problem}
        onRetry={() => void boot()}
        onCloudOn={cloudOn}
        {...(cloudOffered ? { onUseCloud: useCloud } : {})}
      />
    )
  if (phase.kind === 'pairing')
    return <Pairing phase={phase} onRetry={() => void boot()} onDemo={() => void tryDemo()} />
  if (phase.kind === 'failed')
    return <BootFailed phase={phase} onRetry={() => void boot()} onDemo={() => void tryDemo()} />

  const isDemo = conn?.mode === 'demo'
  if (!setupDone)
    return (
      <>
        <ScreenBoundary>
          <Suspense fallback={<Splash />}>
            <Onboarding demo={isDemo} onDone={() => setSetupDone(true)} />
          </Suspense>
        </ScreenBoundary>
        <Toaster />
      </>
    )

  // After a crash or `--safe-mode` launch on this PC: show the calm Safe Mode screen before
  // entering the dashboard until the streamer loads scenes, starts normally, or opens blank.
  if (
    !remoteNow &&
    !isCloud(conn) &&
    !safeModeDismissed &&
    safeMode?.active &&
    (safeMode.offer || safeMode.collection_pending)
  ) {
    return (
      <>
        <SafeModeScreen safeMode={safeMode} onResolved={() => setSafeModeDismissed(true)} />
        <Toaster />
      </>
    )
  }

  // A phone sees only its role's screens: others open its home instead (hidden, not greyed).
  // While its PC is off and the cloud bot stands in, only chat, bans and history (M10).
  const remoteRole = remoteNow?.role
  const limited = isLimited(remoteNow)
  // History is the one Pro screen a phone gets, and only when the relay says so.
  const phoneHistoryOff =
    remoteRole !== undefined && route.name === 'history' && !remoteNow?.history
  const shown =
    remoteRole && (!remoteScreenAllowed(remoteRole, route.name, limited) || phoneHistoryOff)
      ? parseRoute(`#/${remoteHome(remoteRole, limited)}`)
      : // Cloud mode: only what runs in the cloud; the rest opens the Cloud page.
        isCloud(conn) && !cloudScreenAllowed(route.name)
        ? parseRoute('#/cloud')
        : route
  let screen
  switch (shown.name) {
    case 'chat':
      screen = <Chat />
      break
    case 'alerts':
      screen = <AlertsEditor ruleId={shown.rule === 'legacy' ? undefined : shown.rule} />
      break
    case 'overlays':
      screen = <Overlays />
      break
    case 'overlay':
      screen = <OverlayEditor id={shown.id} />
      break
    case 'moderation':
      screen = <Moderation />
      break
    case 'bot':
      screen = <Bot />
      break
    case 'community':
      screen = <Community section={shown.section} />
      break
    case 'recap':
      screen = <Recap />
      break
    case 'tips':
      screen = <Tips />
      break
    case 'settings':
      screen = <Settings section={shown.section} />
      break
    case 'import':
      screen = <Import source={shown.source} demo={isDemo} />
      break
    case 'designs':
      screen = <Designs tab={shown.tab ?? 'themes'} orientation={shown.orientation} />
      break
    case 'designer':
      screen = <Designer id={shown.id} />
      break
    case 'store':
      screen = <Store route={shown} />
      break
    case 'studio':
      screen = <Studio section={shown.section} />
      break
    case 'reels':
      screen = <Reels id={shown.id} resources={shown.resources ?? false} />
      break
    case 'history':
      screen = <History />
      break
    case 'plans':
      screen = <Plans />
      break
    case 'account':
      screen = <Account />
      break
    case 'cloud':
      // A PC's own dashboard has no Cloud page yet (that's the app's sync, M6).
      screen = isCloud(conn) ? <Cloud connected={shown.connected} /> : <Home />
      break
    default:
      screen = <Home />
  }
  return (
    <>
      <Shell demo={isDemo}>
        <ScreenBoundary key={route.name}>
          <Suspense fallback={<ScreenLoading />}>{screen}</Suspense>
        </ScreenBoundary>
      </Shell>
      <StudioGlobal />
      <LiveAlertToasts />
      <CrashReportPrompt />
      <StreamReportPrompt />
      <Toaster />
    </>
  )
}

/** Browsers word a failed `import()` of a vanished file in their own way. */
const STALE_CHUNK =
  /dynamically imported module|importing a module script failed|loading chunk|loading css chunk/i

export function isStaleChunkError(error: unknown): boolean {
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  return STALE_CHUNK.test(text)
}

const RELOAD_STAMP = 'fc-stale-chunk-reload'
let reloadingForNewBuild = false

/**
 * Reloads once for a new build. A second failure within a minute is not a stale page (the file
 * is really missing), so it shows the error with its Reload button instead of looping.
 */
export function reloadForNewBuild(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_STAMP) ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(RELOAD_STAMP, String(Date.now()))
  } catch {
    return false
  }
  reloadingForNewBuild = true
  location.reload()
  return true
}

// Vite reports a screen's preloaded files that fail to load; the same recovery applies.
// Leaving the page cancels downloads still running (screens fetched in the
// background), which fail like a stale build; reloading then would cancel the
// page the reader is going to. The flag clears if they stay (a leave warning).
let leaving = false
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    leaving = true
    window.setTimeout(() => (leaving = false), 3000)
  })
  window.addEventListener('pagehide', () => (leaving = true))
  window.addEventListener('pageshow', () => (leaving = false))
  window.addEventListener('vite:preloadError', (event) => {
    if (leaving) {
      event.preventDefault()
      return
    }
    if (reloadForNewBuild()) event.preventDefault()
  })
}

/**
 * Keeps one broken screen (a render bug, or a chunk that vanished because the app updated
 * while this tab was open) from blanking the whole dashboard.
 */
class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Screen failed to render', error, info.componentStack)
    // A screen file that is gone (the app was rebuilt or updated under this open window) heals by
    // itself: the new page has the new file names.
    if (isStaleChunkError(error)) reloadForNewBuild()
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children
    // Reloading is under way: show the loading state, not an error that is about to vanish.
    if (reloadingForNewBuild) return <ScreenLoading />
    return (
      <div
        role="alert"
        className="flex max-w-lg flex-col items-start gap-3 rounded-panel border border-danger/30 bg-danger-soft p-5"
      >
        <h1 className="font-display text-lg font-semibold">This screen couldn’t open.</h1>
        <p className="text-sm text-text-2">
          Ferrocast may have updated while this window was open. Reloading fixes it, and nothing you
          saved is lost.
        </p>
        <Button variant="primary" onClick={() => location.reload()}>
          Reload
        </Button>
      </div>
    )
  }
}

function ScreenLoading() {
  return (
    <div role="status" className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-64" />
    </div>
  )
}

function Splash() {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg"
      role="status"
      aria-label="Starting Ferrocast"
    >
      <SparkMark size={72} />
      <p className="text-sm text-text-3">Connecting to Ferrocast…</p>
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-10">
      <div className="flex w-full max-w-md flex-col items-start gap-5">
        <Wordmark />
        {children}
      </div>
    </main>
  )
}

function Pairing({
  phase,
  onRetry,
  onDemo,
}: {
  phase: Extract<Phase, { kind: 'pairing' }>
  onRetry: () => void
  onDemo: () => void
}) {
  return (
    <Centered>
      {phase.error ? (
        <div role="alert" className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">{phase.error}</h1>
          {phase.hint && <p className="text-sm leading-relaxed text-text-2">{phase.hint}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={onRetry}>
              Try again
            </Button>
            <Button variant="ghost" onClick={onDemo}>
              Look around the demo
            </Button>
          </div>
        </div>
      ) : (
        <div role="status" className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">Linking this browser…</h1>
          <p className="text-sm text-text-2">
            Using the one-time code <span className="font-mono text-text">{phase.code}</span> from
            your Ferrocast app.
          </p>
        </div>
      )}
    </Centered>
  )
}

function BootFailed({
  phase,
  onRetry,
  onDemo,
}: {
  phase: Extract<Phase, { kind: 'failed' }>
  onRetry: () => void
  onDemo: () => void
}) {
  const offline = phase.error?.offline ?? false
  return (
    <Centered>
      <div role="alert" className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-bold tracking-tight">{phase.message}</h1>
        {phase.hint && <p className="text-sm leading-relaxed text-text-2">{phase.hint}</p>}
        {offline && (
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-text-2">
            <li>Open the Ferrocast app (it may be in your tray or menu bar).</li>
            <li>Choose “Open in browser” to get a fresh link.</li>
          </ol>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
          <Button variant="ghost" onClick={onDemo}>
            Look around the demo
          </Button>
        </div>
      </div>
    </Centered>
  )
}
