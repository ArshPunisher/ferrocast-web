import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { MotionConfigContext, motion, useReducedMotion } from 'motion/react'
import {
  ArrowSquareOut,
  Bell,
  ChartLine,
  Broadcast,
  ChatsCircle,
  CloudArrowUp,
  Command,
  DotsThreeOutline,
  GearSix,
  HandCoins,
  PaintBrushBroad,
  House,
  Moon,
  SealCheck,
  SidebarSimple,
  UserCircle,
  ShieldCheck,
  SquaresFour,
  Storefront,
  Sun,
  UsersThree,
} from '@phosphor-icons/react'
import {
  LogoMark,
  Wordmark,
  cx,
  lockPageScroll,
  notifyPreviewOverlays,
  toast,
  usePreviewHole,
  currentToasts,
  dismissToast,
} from '@ferrocast/ui'
import {
  accountIsPro,
  accountName,
  accountPlanLine,
  describeError,
  cloudScreenAllowed,
  proPanelState,
  remoteScreenAllowed,
  type ProFeature,
  type ProView,
} from '@ferrocast/api'
import type { ThemePref } from '@ferrocast/api'
import { href, useRoute, type Route } from '../lib/router'
import {
  enterFolding,
  initialNav,
  isFolded,
  leaveFolding,
  toggleNav,
  type NavState,
} from '../lib/nav-fold'
import {
  applyThemePref,
  counterpart,
  kindOf,
  lastTheme,
  parseThemePref,
  prefersLight,
  THEME_APPLIED_EVENT,
} from '../lib/themes'
import { isLimited, useLive } from '../lib/store'
import { isCloud } from '../lib/boot'
import { useClient, useMediaQuery } from '../lib/hooks'
import {
  PRO_UNLOCKED_EVENT,
  accountInitials,
  proPlanLine,
  useProLiveAt,
  useProStatus,
} from '../lib/pro-status'
import { accountProOf, effectivePro, isEffectivePro } from '../lib/effective-pro'
import { ProUnlock } from './pro/ProUnlock'
import { StatusStrip } from './StatusStrip'
import { SafeModeBanner } from './safe-mode'
import { PanicButton } from './PanicButton'
import { RemoteStrip } from './remote'
import { UpdateDialogHost, UpdateNavItem } from './update'
import { AccountAvatar, SidebarAccount } from './account/parts'
import { useAccount, useAccountAt } from '../lib/account-status'
import { useUpdateWatch } from '../lib/update'
import { useIsFlush, useIsWide } from '../lib/wide'
import { StudioStatusBar } from './studio/desk/status-bar'

type NavItem = {
  route: Route
  label: string
  icon: typeof House
  match: Route['name'][]
  /** A Pro feature: listed only when its panel would show (on this relay, and Pro or on sale). */
  pro?: ProFeature
}

export const NAV: NavItem[] = [
  // Cloud mode's own page: listed only in cloud mode (Home isn't, it needs a PC).
  { route: { name: 'cloud' }, label: 'Cloud', icon: CloudArrowUp, match: ['cloud'] },
  { route: { name: 'home' }, label: 'Home', icon: House, match: ['home', 'recap'] },
  { route: { name: 'studio' }, label: 'Studio', icon: Broadcast, match: ['studio', 'reels'] },
  { route: { name: 'chat' }, label: 'Chat', icon: ChatsCircle, match: ['chat'] },
  { route: { name: 'alerts' }, label: 'Alerts', icon: Bell, match: ['alerts'] },
  {
    route: { name: 'overlays' },
    label: 'Overlays',
    icon: SquaresFour,
    match: ['overlays', 'overlay'],
  },
  {
    route: { name: 'designs' },
    label: 'Designs',
    icon: PaintBrushBroad,
    match: ['designs', 'designer'],
  },
  {
    route: { name: 'store' },
    label: 'Store',
    icon: Storefront,
    match: ['store'],
  },
  { route: { name: 'moderation' }, label: 'Moderation', icon: ShieldCheck, match: ['moderation'] },
  { route: { name: 'bot' }, label: 'Bot', icon: Command, match: ['bot'] },
  {
    route: { name: 'community' },
    label: 'Community',
    icon: UsersThree,
    match: ['community'],
  },
  { route: { name: 'tips' }, label: 'Tips', icon: HandCoins, match: ['tips'] },
  {
    route: { name: 'history' },
    label: 'Insights',
    icon: ChartLine,
    match: ['history'],
    pro: 'history',
  },
  { route: { name: 'settings' }, label: 'Settings', icon: GearSix, match: ['settings', 'import'] },
]

const MOBILE_MAIN = ['home', 'chat', 'alerts', 'moderation']
const CLOUD_MAIN = ['cloud', 'chat', 'alerts', 'overlays']

/** Fired after the sidebar changes the theme, so an open Settings screen can follow. */
export const THEME_EVENT = 'fc-theme-change'

/**
 * Desktop window only: makes a one-time link and opens the dashboard in the default browser,
 * already linked. The desktop sends any pair link to the browser instead of loading it here.
 */
/** Opens the dashboard in the default browser, already linked (desktop window only). */
function useOpenInBrowser(): { open: (() => void) | null; busy: boolean } {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  // A second click while the link is being made would make (and open) a second one.
  const opening = useRef(false)
  // The desktop window only (a phone's injected config has no session token).
  if (!window.__FERROCAST__?.token) return { open: null, busy }
  const open = () => {
    if (opening.current) return
    opening.current = true
    setBusy(true)
    client
      .pairCode()
      .then((l) => {
        // The query makes this a real navigation: a change after # alone stays inside the
        // page, and the desktop would never see it to hand it to the browser.
        window.location.assign(
          `${window.location.origin}/app/?browser=1#pair=${encodeURIComponent(l.code)}`,
        )
      })
      .catch((e: unknown) => {
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
      })
      .finally(() => {
        opening.current = false
        setBusy(false)
      })
  }
  return { open, busy }
}

/**
 * Desktop window only: makes a one-time link and opens the dashboard in the default browser,
 * already linked. The desktop sends any pair link to the browser instead of loading it here.
 */
function OpenInBrowser() {
  const { open, busy } = useOpenInBrowser()
  if (!open) return null
  return (
    <button
      type="button"
      onClick={open}
      disabled={busy}
      className="fc-press flex h-9 items-center gap-2.5 rounded-control px-2 text-[14.5px] font-medium text-text-3 hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-60"
    >
      <ArrowSquareOut size={17} className="shrink-0 text-icon" />
      Open in browser
    </button>
  )
}

/** The quick controls' three-way choice: the computer's, or the kind of theme. */
type QuickPref = 'system' | 'dark' | 'light'

function useTheme(): {
  theme: 'dark' | 'light'
  pref: QuickPref
  setPref: (p: QuickPref) => void
  toggle: () => void
} {
  const client = useClient()
  const readPref = (): ThemePref => parseThemePref(document.documentElement.dataset.theme)
  const [pref, setPrefState] = useState(readPref)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => kindOf(readPref(), prefersLight()))
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)')
    const on = () => setTheme(kindOf(readPref(), prefersLight()))
    // Settings › Appearance changes it too.
    const onSet = () => {
      setPrefState(readPref())
      on()
    }
    mq.addEventListener('change', on)
    window.addEventListener(THEME_EVENT, onSet)
    window.addEventListener(THEME_APPLIED_EVENT, onSet)
    return () => {
      mq.removeEventListener('change', on)
      window.removeEventListener(THEME_EVENT, onSet)
      window.removeEventListener(THEME_APPLIED_EVENT, onSet)
    }
  }, [])
  const choose = (next: ThemePref) => {
    applyThemePref(next)
    setPrefState(next)
    setTheme(kindOf(next, prefersLight()))
    // Same place Settings › Appearance keeps it, so the two never disagree.
    void client
      .settings()
      .then((s) => client.saveSettings({ ...s, theme: next }))
      .then(() => window.dispatchEvent(new Event(THEME_EVENT)))
      .catch(() => {
        // The local choice above still applies; the engine copy catches up next time.
      })
  }
  return {
    theme,
    pref: pref === 'system' ? 'system' : theme,
    // Dark and Light here mean the last dark or light theme chosen, not always Slate and Daylight.
    setPref: (q) => choose(q === 'system' ? 'system' : lastTheme(q)),
    toggle: () => choose(counterpart(pref, prefersLight())),
  }
}

function NavLink({
  item,
  active,
  onNavigate,
  seam = false,
  rail = false,
  count = 0,
}: {
  item: NavItem
  active: boolean
  onNavigate?: () => void
  /** Pro: the active item carries the two-tone seam. */
  seam?: boolean
  /** The folded sidebar: the icon alone, its name as a tooltip (and for screen readers). */
  rail?: boolean
  /** Open Paid Menu request count (shown only when above zero). */
  count?: number
}) {
  const Icon = item.icon
  const titleText =
    rail && count > 0 ? `${item.label} (${count} open)` : rail ? item.label : undefined
  return (
    <a
      href={href(item.route)}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      title={titleText}
      className={cx(
        'fc-press group relative flex h-10 items-center gap-3 rounded-[6px] px-3 text-[15px] font-semibold whitespace-nowrap transition-colors duration-150',
        'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
        // The current page is plain to see: a Molten wash, a bar at its edge, bold Molten text.
        active
          ? 'bg-[color-mix(in_srgb,var(--fc-accent)_18%,transparent)] font-bold text-[var(--fc-molten-text)] shadow-[inset_3px_0_0_var(--fc-accent)]'
          : 'text-text-2 hover:bg-surface-2 hover:text-text',
      )}
    >
      {seam && active && (
        <span
          aria-hidden="true"
          className={cx(
            'fc-seam absolute top-2 bottom-2 w-[3px] rounded-r-[3px]',
            rail ? '-left-2.5' : '-left-3',
          )}
        />
      )}
      <Icon
        size={19}
        weight={active ? 'fill' : 'regular'}
        className={cx('shrink-0', active ? 'text-[var(--fc-molten-text)]' : 'text-icon')}
      />
      <span className={cx(rail ? 'sr-only' : 'min-w-0 truncate')} title={item.label}>
        {item.label}
      </span>
      {count > 0 &&
        (rail ? (
          <span
            aria-hidden="true"
            data-testid="nav-tips-count"
            className="absolute right-1.5 bottom-1 font-mono text-[10px] font-semibold text-accent-text tabular-nums"
          >
            {count}
          </span>
        ) : (
          <span
            aria-hidden="true"
            data-testid="nav-tips-count"
            className="ml-auto shrink-0 font-mono text-[12px] font-semibold text-text-2 tabular-nums"
          >
            {count}
          </span>
        ))}
      {count > 0 && <span className="sr-only"> ({count} open requests)</span>}
    </a>
  )
}

const NAV_KEY = 'fc-nav-folded'

/**
 * The sidebar folds to a rail of icons and back when its logo is clicked (owner's pick
 * "A joined", 10 Nov); remembered on this computer. Folded by default: the Studio gets the
 * room. Its width is `--fc-nav-w` on the page, for the content and the Studio's status bar.
 */
function useNavFold(folding: boolean): [boolean, () => void] {
  const [nav, setNav] = useState<NavState>(() => {
    try {
      return initialNav(localStorage.getItem(NAV_KEY) !== '0')
    } catch {
      return initialNav(true)
    }
  })
  // A screen that folds the sidebar for room (Alerts): folded on arriving, the person's own
  // choice back on leaving (see lib/nav-fold.ts).
  useLayoutEffect(() => {
    setNav((s) => (folding ? enterFolding(s) : leaveFolding(s)))
  }, [folding])
  const view = folding ? enterFolding(nav) : nav
  const folded = isFolded(view)
  // The choice is saved only when it changes (never from the folding screen).
  const savedPref = useRef(nav.pref)
  useEffect(() => {
    if (savedPref.current === nav.pref) return
    savedPref.current = nav.pref
    try {
      localStorage.setItem(NAV_KEY, nav.pref ? '1' : '0')
    } catch {
      // Private windows: it still folds, just isn't remembered.
    }
  }, [nav.pref])
  // Before paint, so the Studio's status bar never starts at the other width.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--fc-nav-w', folded ? '60px' : '15rem')
    window.dispatchEvent(new CustomEvent('fc:nav-width-change'))
  }, [folded])
  useLayoutEffect(
    () => () => {
      document.documentElement.style.removeProperty('--fc-nav-w')
      window.dispatchEvent(new CustomEvent('fc:nav-width-change'))
    },
    [],
  )
  const flip = () => setNav((s) => toggleNav(folding ? enterFolding(s) : s))
  return [folded, flip]
}

/** The chrome "PRO" mark by the logo, once Pro is on. */
function ProMark() {
  return (
    <span
      role="img"
      aria-label="Ferrocast Pro is on"
      className="fc-pro-mark inline-flex h-5 shrink-0 items-center rounded-full px-2 font-mono text-[11.5px] font-bold tracking-[0.06em]"
    >
      <span aria-hidden="true">PRO</span>
    </span>
  )
}

/** Bottom of the sidebar once Pro is on: who's signed in, and the plan. */
function AccountChip({ pro }: { pro: ProView }) {
  const connectors = useLive((s) => s.connectors)
  const name =
    connectors?.twitch.account?.name ??
    connectors?.youtube.account?.name ??
    connectors?.kick.account?.name ??
    'Your channel'
  const initials = accountInitials(name)
  return (
    <a
      href={href({ name: 'settings', section: 'pro' })}
      className="fc-press flex items-center gap-2.5 rounded-[12px] border border-line bg-surface-2 p-2.5 hover:border-line-strong focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      data-testid="pro-account"
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 font-display text-[13px] font-bold text-text"
      >
        {initials}
      </span>
      <span className="min-w-0">
        <b
          className="block truncate text-[14.5px] leading-tight font-semibold text-text"
          title={name}
        >
          {name}
        </b>
        <small className="flex items-center gap-1 text-[13px] text-text-3">
          <SealCheck size={14} weight="fill" className="shrink-0 text-accent-text" aria-hidden />
          {proPlanLine(pro)}
        </small>
      </span>
    </a>
  )
}

/** The sidebar's seam draws down once, right after the unlock closes. */
function useSeamDraw(): boolean {
  const [draw, setDraw] = useState(false)
  useEffect(() => {
    const on = () => setDraw(true)
    window.addEventListener(PRO_UNLOCKED_EVENT, on)
    return () => window.removeEventListener(PRO_UNLOCKED_EVENT, on)
  }, [])
  return draw
}

/**
 * Measures a layout chrome element (`--fc-top` for the sticky header, `--fc-banners` for
 * top banners) so viewport-locked screens fit cleanly without outer page scrollbars.
 */
function useElementHeight<T extends HTMLElement>(
  cssVar: string,
  active = true,
  eventName?: string,
) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const root = document.documentElement
    const el = ref.current
    if (!active || !el) {
      const had = root.style.getPropertyValue(cssVar)
      root.style.removeProperty(cssVar)
      if (had && eventName) window.dispatchEvent(new CustomEvent(eventName))
      return
    }
    let last = ''
    let raf = 0
    const apply = () => {
      const next = `${Math.ceil(el.getBoundingClientRect().height)}px`
      if (next === last) return
      last = next
      root.style.setProperty(cssVar, next)
      if (eventName) window.dispatchEvent(new CustomEvent(eventName))
    }
    apply()
    if (typeof ResizeObserver !== 'function') {
      return () => {
        const had = root.style.getPropertyValue(cssVar)
        root.style.removeProperty(cssVar)
        if (had && eventName) window.dispatchEvent(new CustomEvent(eventName))
      }
    }
    const schedule = () => {
      if (raf) return
      if (typeof requestAnimationFrame !== 'function') {
        apply()
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        apply()
      })
    }
    const ro = new ResizeObserver(schedule)
    ro.observe(el)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      const had = root.style.getPropertyValue(cssVar)
      root.style.removeProperty(cssVar)
      if (had && eventName) window.dispatchEvent(new CustomEvent(eventName))
    }
  }, [cssVar, active, eventName])
  return ref
}

export function Shell({ children, demo }: { children: ReactNode; demo: boolean }) {
  const route = useRoute()
  const wide = useIsWide()
  const flush = useIsFlush()
  const { theme, pref: themePref, setPref: setThemePref, toggle: toggleTheme } = useTheme()
  const [more, setMore] = useState(false)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const moreInstantRef = useRef(false)
  const closeMoreInstant = useCallback((restoreFocus = false) => {
    moreInstantRef.current = restoreFocus
    setMore(false)
  }, [])
  const alerts = route.name === 'alerts'
  const [folded, flipNav] = useNavFold(alerts)
  const studio = route.name === 'studio'
  const safeMode = useLive((s) => s.status?.safe_mode ?? null)
  const remote = useLive((s) => s.remote)
  const conn = useLive((s) => s.conn)
  const tipRequests = useLive((s) => s.tipRequests)
  const reduce = useReducedMotion()
  useUpdateWatch()

  const firstRoute = useRef(true)
  useEffect(() => {
    closeMoreInstant(false)
    if (firstRoute.current) {
      firstRoute.current = false
      return
    }
    // Move focus to the new screen so keyboard and screen-reader users land in it.
    document.getElementById('main')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [route.name, closeMoreInstant])

  const isActive = (i: NavItem) => i.match.includes(route.name)
  // Pro entries show only when their panel would (no nagging): a failed check hides them.
  const rawProView = useProStatus()
  const proLiveAt = useProLiveAt()
  const account = useAccount()
  const accountAt = useAccountAt()
  const browser = useOpenInBrowser()
  const proView = remote
    ? null
    : effectivePro(rawProView, accountProOf(account), { proLiveAt, accountAt })
  // Pro on this PC, or (on the web dashboard) on the signed-in account.
  const isPro = remote
    ? accountIsPro(account)
    : isEffectivePro(rawProView, account, { proLiveAt, accountAt })
  // The account bar: the app always (signing in is optional), the web host once it has
  // accounts. A mod's phone never shows it.
  const showAccount = !!account && account.state !== 'off' && (!remote || remote.role === 'owner')
  const seamDraw = useSeamDraw()
  // The PC is off and the cloud bot stands in: chat, bans and history only (M10).
  const limited = isLimited(remote)
  // The Studio's status bar along the window's bottom, as in OBS: on a computer-sized window
  // of this PC's own dashboard (not a phone through Ferrocast's servers).
  const desk = useMediaQuery('(min-width: 1024px)')
  const cloud = isCloud(conn)
  const tipsCount = !cloud && !limited && remote?.role !== 'mod' ? tipRequests : 0
  const nav = NAV.filter(
    (i) =>
      // Cloud mode: only what runs in the cloud; a PC's dashboard never lists Cloud.
      (cloud ? cloudScreenAllowed(i.route.name) : i.route.name !== 'cloud') &&
      // A phone can't read Pro's status (it stays on the PC): the relay says whether an
      // owner's phone gets history (`history` on /r/v1/me and the `remote` frame).
      (remote
        ? !i.pro ||
          (i.route.name === 'history' && remote.role === 'owner' && remote.history === true)
        : !i.pro ||
          // Insights is free with an account (30 days): listed whenever the relay keeps history.
          (i.pro === 'history'
            ? !!proView?.features.history
            : proPanelState(proView, i.pro) !== 'hidden')) &&
      // A phone through Ferrocast's servers: only its role's screens (hidden, not greyed).
      (!remote || remoteScreenAllowed(remote.role, i.route.name, limited)),
  )
  const main = cloud ? CLOUD_MAIN : limited ? [...MOBILE_MAIN, 'history'] : MOBILE_MAIN
  const activeSafeMode = !remote && !cloud && safeMode?.active ? safeMode : null
  const headerRef = useElementHeight<HTMLElement>('--fc-top')
  const bannersRef = useElementHeight<HTMLDivElement>('--fc-banners', activeSafeMode !== null)
  const bottomNavRef = useElementHeight<HTMLElement>('--fc-bottomnav', !desk, 'fc:bottomnav-change')
  const tabs = nav.filter((i) => main.includes(i.route.name))
  const ThemeIcon = theme === 'dark' ? Sun : Moon

  return (
    <div className="min-h-dvh bg-bg text-text">
      <a
        href="#main"
        onClick={(e) => {
          // Hash routing: don't let "#main" navigate; just move focus.
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
        className="sr-only z-[80] rounded-control bg-btn-primary px-3 py-2 text-sm font-semibold text-on-btn-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside
        aria-label="Sidebar"
        className={cx(
          'fixed inset-y-0 left-0 z-30 hidden flex-col overflow-x-hidden border-r border-line bg-bg pt-3 pb-3 lg:flex',
          !studio &&
            'transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          // From state, not the page variable: right on the first paint, no slide on load.
          folded ? 'w-[60px] px-2.5' : 'w-60 px-3',
        )}
      >
        {isPro && (
          <motion.span
            // Remounts when the unlock closes, so the new `initial` draws it down once.
            key={seamDraw ? 'draw' : 'still'}
            aria-hidden="true"
            data-testid="pro-seam"
            className="fc-seam pointer-events-none absolute inset-y-0 right-0 w-px origin-top opacity-85"
            initial={seamDraw && !reduce ? { scaleY: 0 } : false}
            animate={{ scaleY: 1 }}
            transition={{ duration: 0.7, delay: 0.12, ease: [0.65, 0, 0.35, 1] }}
          />
        )}
        <div className={cx('mb-5 flex items-center gap-2', folded ? 'px-0' : 'px-1')}>
          {/* The logo folds the sidebar to icons and back (Home is the first item below). */}
          <button
            type="button"
            onClick={flipNav}
            aria-expanded={!folded}
            aria-label={folded ? 'Show the menu' : 'Hide the menu'}
            title={folded ? 'Show the menu' : 'Hide the menu'}
            className={cx(
              'fc-press group flex h-10 items-center gap-2 rounded-[6px] px-2 hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
              folded ? 'w-10 justify-center px-0' : 'min-w-0 flex-1',
            )}
          >
            {folded ? (
              <LogoMark size={24} />
            ) : (
              <>
                <Wordmark size="sm" />
                <SidebarSimple size={17} aria-hidden className="ml-auto shrink-0 text-icon" />
              </>
            )}
          </button>
          {isPro && !folded && <ProMark />}
        </div>
        <nav
          aria-label="Main"
          className="-mx-1.5 -my-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-1.5 py-1 [scrollbar-width:none]"
        >
          {nav.map((i) => (
            <NavLink
              key={i.label}
              item={i}
              active={isActive(i)}
              seam={isPro}
              rail={folded}
              count={i.route.name === 'tips' ? tipsCount : 0}
            />
          ))}
        </nav>
        {folded ? (
          <div className="mt-auto flex flex-col items-center gap-1">
            {demo && (
              // Folded, demo mode still says so: a small mark that opens the sidebar's note.
              <button
                type="button"
                onClick={flipNav}
                aria-label="Demo mode: a simulated stream"
                title="Demo mode: a simulated stream"
                className="fc-press mb-1 rounded-full border border-accent-line bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.06em] text-accent-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
              >
                DEMO
              </button>
            )}
            <UpdateNavItem rail />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              className="fc-press grid size-10 place-items-center rounded-[6px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              <ThemeIcon size={18} />
            </button>
            {/* The account and Pro live in the open sidebar: this opens it. */}
            <button
              type="button"
              onClick={flipNav}
              aria-label={account?.state === 'signed_in' ? 'Your account' : 'Sign in and Pro'}
              title={account?.state === 'signed_in' ? 'Your account' : 'Sign in and Pro'}
              className="fc-press grid size-10 place-items-center rounded-[6px] text-icon hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              {account?.state === 'signed_in' ? (
                <AccountAvatar view={account} pro={isPro} />
              ) : (
                <UserCircle size={22} />
              )}
            </button>
          </div>
        ) : (
          <div className="mt-auto flex flex-col gap-2 px-1">
            {demo && <DemoNote />}
            <UpdateNavItem />
            {showAccount && account ? (
              <SidebarAccount
                view={account}
                pro={isPro}
                planLine={proView?.active ? proPlanLine(proView) : null}
                utils={{ openInBrowser: browser.open, theme, toggleTheme, themePref, setThemePref }}
              />
            ) : (
              <>
                {isPro && proView && <AccountChip pro={proView} />}
                <OpenInBrowser />
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="fc-press flex h-9 items-center gap-2.5 rounded-control px-2 text-[14.5px] font-medium text-text-3 hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  <ThemeIcon size={17} className="shrink-0 text-icon" />
                  {theme === 'dark' ? 'Light theme' : 'Dark theme'}
                </button>
              </>
            )}
          </div>
        )}
      </aside>

      <div
        className={cx(
          'fc-shell-col',
          !studio &&
            'transition-[padding] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          folded ? 'lg:pl-[60px]' : 'lg:pl-60',
        )}
      >
        {/* Top bar */}
        <header
          ref={headerRef}
          data-app-header=""
          className={cx(
            'sticky top-0 z-20 border-b border-line bg-bg pt-[env(safe-area-inset-top)]',
            // The Studio on a computer starts at its own one-row header (owner, 10 Nov): no
            // platform strip or Panic above it. Hidden, not removed, so Panic's shortcut still
            // works there. The Alerts editor wants the room too (owner, 6 Dec).
            (studio || alerts) && 'lg:hidden',
          )}
        >
          {remote && <RemoteStrip remote={remote} />}
          <div
            data-testid="topbar"
            className="flex h-14 min-w-0 items-center gap-2 overflow-hidden px-3 sm:gap-3 sm:px-6"
          >
            <a href="#/home" className="shrink-0 lg:hidden" aria-label="Ferrocast home">
              <Wordmark
                size="sm"
                className="[&>span:last-child]:hidden sm:[&>span:last-child]:inline"
              />
            </a>
            {isPro && (
              <span className="hidden shrink-0 sm:inline-flex lg:hidden">
                <ProMark />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <StatusStrip summary={alerts} />
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="fc-press hidden size-9 items-center justify-center rounded-control text-icon hover:bg-surface-2 hover:text-text sm:inline-flex lg:hidden"
            >
              <ThemeIcon size={18} />
            </button>
            {showAccount && account?.state === 'signed_in' && (
              <a
                href={href({ name: 'account' })}
                aria-label="Account"
                data-testid="account-avatar-link"
                className="fc-press shrink-0 rounded-full focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none lg:hidden"
              >
                <AccountAvatar view={account} pro={isPro} size={32} />
              </a>
            )}
            {!limited && !cloud && <PanicButton />}
          </div>
        </header>

        {activeSafeMode && (
          <div ref={bannersRef} data-banners-wrap="true">
            <SafeModeBanner safeMode={activeSafeMode} />
          </div>
        )}

        <main
          id="main"
          tabIndex={-1}
          className={cx(
            'mx-auto w-full outline-none',
            flush
              ? 'px-2.5 pt-2.5 pb-[calc(76px+env(safe-area-inset-bottom))] sm:px-3.5 sm:pt-3'
              : 'px-4 pt-5 pb-[calc(88px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-7',
            // Full-width screens (the Studio's desk, docked Alerts and Chat+Events fill the window).
            studio && wide
              ? 'max-w-none lg:px-3 lg:pt-2 lg:pb-[calc(0.5rem+var(--fc-statusbar,0px))]'
              : alerts
                ? 'max-w-none lg:pb-[calc(2rem+var(--fc-statusbar,0px))]'
                : flush && wide
                  ? 'max-w-none lg:px-3.5 lg:pt-3 lg:pb-[calc(0.75rem+var(--fc-statusbar,0px))]'
                  : wide
                    ? 'max-w-none lg:pb-[calc(1.25rem+var(--fc-statusbar,0px))]'
                    : 'max-w-[1400px] lg:pb-[calc(3rem+var(--fc-statusbar,0px))]',
          )}
        >
          {children}
        </main>
      </div>

      {/* Phone tab bar */}
      <nav
        ref={bottomNavRef}
        aria-label="Main"
        data-tab-bar
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul
          className="mx-auto grid h-16 max-w-lg"
          style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}
        >
          {tabs.map((i) => {
            const Icon = i.icon
            const active = isActive(i)
            return (
              <li key={i.label}>
                <a
                  href={href(i.route)}
                  aria-current={active ? 'page' : undefined}
                  className={cx(
                    'flex h-full flex-col items-center justify-center gap-1 text-[13px] font-medium',
                    active ? 'text-text' : 'text-text-3',
                  )}
                >
                  <Icon
                    size={22}
                    weight={active ? 'fill' : 'regular'}
                    className={active ? 'text-[var(--fc-molten-text)]' : 'text-icon'}
                  />
                  {i.label === 'Moderation' ? 'Mod' : i.label}
                </a>
              </li>
            )
          })}
          <li>
            <button
              ref={moreBtnRef}
              type="button"
              onClick={() => setMore(true)}
              aria-haspopup="dialog"
              aria-expanded={more}
              className={cx(
                'flex h-full w-full flex-col items-center justify-center gap-1 text-[13px] font-medium',
                [
                  'overlays',
                  'overlay',
                  'bot',
                  'community',
                  'store',
                  'tips',
                  'history',
                  'settings',
                  'import',
                ].includes(route.name)
                  ? 'text-text'
                  : 'text-text-3',
              )}
            >
              <DotsThreeOutline
                size={22}
                className={
                  [
                    'overlays',
                    'overlay',
                    'bot',
                    'community',
                    'store',
                    'tips',
                    'history',
                    'settings',
                    'import',
                  ].includes(route.name)
                    ? undefined
                    : 'text-icon'
                }
              />
              More
            </button>
          </li>
        </ul>
      </nav>

      {desk && !remote && <StudioStatusBar />}
      {!remote && <ProUnlock pro={proView} />}
      <UpdateDialogHost />

      <MoreSheet
        open={more}
        onClose={() => {
          moreInstantRef.current = false
          setMore(false)
        }}
        returnFocusRef={moreBtnRef}
        restoreOnExternalCloseRef={moreInstantRef}
      >
        <nav aria-label="More" className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            {nav
              .filter((i) => !main.includes(i.route.name))
              .map((i) => {
                const Icon = i.icon
                const active = isActive(i)
                return (
                  <a
                    key={i.label}
                    href={href(i.route)}
                    draggable={false}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => closeMoreInstant(active)}
                    className={cx(
                      'fc-press relative flex h-[76px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[14px] px-2 text-center transition-colors duration-150',
                      'focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                      active
                        ? 'bg-[color-mix(in_srgb,var(--fc-accent)_16%,transparent)] font-bold text-[var(--fc-molten-text)]'
                        : 'bg-surface-2 font-semibold text-text-2 hover:bg-surface-3 hover:text-text',
                    )}
                  >
                    <Icon
                      size={22}
                      weight={active ? 'fill' : 'regular'}
                      aria-hidden="true"
                      className={cx(
                        'shrink-0',
                        active ? 'text-[var(--fc-molten-text)]' : 'text-icon',
                      )}
                    />
                    <span className="max-w-full truncate text-[12.5px] leading-tight">
                      {i.label}
                    </span>
                    {i.route.name === 'tips' && tipsCount > 0 && (
                      <>
                        <span
                          aria-hidden="true"
                          data-testid="more-tips-count"
                          className="absolute top-2 right-2.5 font-mono text-[11.5px] font-semibold text-text-2 tabular-nums"
                        >
                          {tipsCount}
                        </span>
                        <span className="sr-only"> ({tipsCount} open requests)</span>
                      </>
                    )}
                  </a>
                )
              })}
          </div>

          <UpdateNavItem roomy onOpen={() => closeMoreInstant(false)} />

          <div className="overflow-hidden rounded-[14px] border border-line bg-surface-2 divide-y divide-line">
            {browser.open && (
              <button
                type="button"
                disabled={browser.busy}
                onClick={() => {
                  closeMoreInstant(true)
                  browser.open?.()
                }}
                className="fc-press flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-[14.5px] font-medium text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none disabled:opacity-60"
              >
                <ArrowSquareOut size={19} aria-hidden="true" className="shrink-0 text-icon" />
                <span className="min-w-0 flex-1 truncate">Open in browser</span>
              </button>
            )}

            <button
              type="button"
              role="switch"
              aria-checked={theme === 'dark'}
              onClick={toggleTheme}
              className="fc-press flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-left text-[14.5px] font-medium text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
            >
              <span className="flex min-w-0 items-center gap-3">
                <ThemeIcon size={19} aria-hidden="true" className="shrink-0 text-icon" />
                <span className="truncate">Dark theme</span>
              </span>
              <span
                aria-hidden="true"
                className={cx(
                  'relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-200',
                  theme === 'dark' ? 'border-arc bg-arc' : 'border-transparent bg-line-strong',
                )}
              >
                <span
                  className={cx(
                    'absolute top-[3px] left-[3px] size-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[var(--fc-ease-out)]',
                    theme === 'dark' ? 'translate-x-4' : 'translate-x-0',
                  )}
                />
              </span>
            </button>
            {showAccount && account?.state === 'signed_in' ? (
              <a
                href={href({ name: 'account' })}
                draggable={false}
                data-testid={isPro ? 'pro-account' : undefined}
                onClick={() => closeMoreInstant(route.name === 'account')}
                className="fc-press flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
              >
                <AccountAvatar
                  view={account}
                  pro={isPro}
                  size={32}
                  gap={isPro ? 'var(--fc-surface-2)' : undefined}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] leading-tight font-semibold text-text">
                    {accountName(account.account)}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-[12.5px] leading-tight text-text-3">
                    {isPro && (
                      <SealCheck
                        size={13}
                        weight="fill"
                        className="shrink-0 text-accent-text"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">
                      {isPro
                        ? proView?.active
                          ? proPlanLine(proView)
                          : account.pro?.active
                            ? accountPlanLine(account)
                            : 'Pro'
                        : 'Free plan'}
                    </span>
                  </span>
                </span>
              </a>
            ) : (
              isPro &&
              proView && (
                <MoreProAccountRow pro={proView} onNavigate={() => closeMoreInstant(false)} />
              )
            )}
          </div>

          {demo && <DemoNote />}
        </nav>
      </MoreSheet>
    </div>
  )
}

function MoreProAccountRow({ pro, onNavigate }: { pro: ProView; onNavigate: () => void }) {
  const connectors = useLive((s) => s.connectors)
  const name =
    connectors?.twitch.account?.name ??
    connectors?.youtube.account?.name ??
    connectors?.kick.account?.name ??
    'Your channel'
  const initials = accountInitials(name)
  return (
    <a
      href={href({ name: 'settings', section: 'pro' })}
      draggable={false}
      onClick={onNavigate}
      data-testid="pro-account"
      className="fc-press flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-surface-3 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 font-display text-[13px] font-bold text-text"
      >
        {initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] leading-tight font-semibold text-text">
          {name}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-[12.5px] leading-tight text-text-3">
          <SealCheck
            size={13}
            weight="fill"
            className="shrink-0 text-accent-text"
            aria-hidden="true"
          />
          <span className="truncate">{proPlanLine(pro)}</span>
        </span>
      </span>
    </a>
  )
}

const MORE_SWIPE_PX = 70
const MORE_FLICK_VELOCITY = 0.45

function useSheetReducedMotion(): boolean {
  const osReduce = useReducedMotion()
  const config = useContext(MotionConfigContext)
  if (config.reducedMotion === 'always') return true
  if (typeof document !== 'undefined' && document.documentElement.dataset.reduceMotion === 'true') {
    return true
  }
  return Boolean(osReduce)
}

function MoreSheet({
  open,
  onClose,
  returnFocusRef,
  restoreOnExternalCloseRef,
  children,
}: {
  open: boolean
  onClose: () => void
  returnFocusRef: RefObject<HTMLButtonElement | null>
  restoreOnExternalCloseRef: RefObject<boolean>
  children: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const reduce = useSheetReducedMotion()
  const reduceRef = useRef(reduce)
  reduceRef.current = reduce

  const closingRef = useRef(false)
  const suppressClickRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rafRef = useRef(0)

  usePreviewHole(panelRef, { active: open, deps: [open] })
  useEffect(() => (open ? lockPageScroll() : undefined), [open])
  // A short "saved" note would sit over the sheet's last row: clear the
  // routine ones when the menu opens (warnings and errors stay).
  useEffect(() => {
    if (!open) return
    for (const t of currentToasts()) if (t.tone === 'ok' || t.tone === 'info') dismissToast(t.id)
  }, [open])

  const clearPendingAnim = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const finishClose = useCallback(
    (restoreFocus: boolean) => {
      clearPendingAnim()
      closingRef.current = false
      const d = dialogRef.current
      if (d?.open) d.close()
      onClose()
      if (restoreFocus) returnFocusRef.current?.focus({ preventScroll: true })
    },
    [clearPendingAnim, onClose, returnFocusRef],
  )

  const animateClose = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    clearPendingAnim()
    const panel = panelRef.current
    const backdrop = backdropRef.current
    if (reduceRef.current || !panel || !backdrop) {
      finishClose(true)
      return
    }
    let done = false
    const complete = () => {
      if (done) return
      done = true
      panel.removeEventListener('transitionend', onEnd)
      finishClose(true)
    }
    const onEnd = (e: TransitionEvent) => {
      if (e.target === panel && e.propertyName === 'transform') complete()
    }
    panel.addEventListener('transitionend', onEnd)
    // Same exit as the Tips sheet: it speeds up as it leaves, and the dim
    // fades over the same time so it never lingers after the sheet is gone.
    panel.style.transition = 'transform 180ms cubic-bezier(0.4, 0, 1, 1)'
    panel.style.transform = 'translateY(100%)'
    backdrop.style.transition = 'opacity 180ms cubic-bezier(0.4, 0, 1, 1)'
    backdrop.style.opacity = '0'
    timerRef.current = setTimeout(complete, 220)
  }, [clearPendingAnim, finishClose])

  useLayoutEffect(() => {
    const d = dialogRef.current
    const panel = panelRef.current
    const backdrop = backdropRef.current
    if (!d) return

    if (open) {
      clearPendingAnim()
      closingRef.current = false
      if (!d.open) {
        d.showModal()
        window.dispatchEvent(new Event('fc:raise-toasts'))
      }
      panel?.focus({ preventScroll: true })
      // WebKit scrolls the dialog to the focused panel even with preventScroll,
      // while the panel still sits below the screen: the sheet then flew up
      // past the top and snapped back. The dialog never scrolls (overflow
      // clip); put it back at the top in case the engine already moved it.
      d.scrollTop = 0
      notifyPreviewOverlays()

      if (panel && backdrop) {
        if (reduceRef.current || typeof requestAnimationFrame !== 'function') {
          panel.style.transition = ''
          panel.style.transform = 'translateY(0px)'
          backdrop.style.transition = ''
          backdrop.style.opacity = '1'
        } else {
          panel.style.transition = 'none'
          panel.style.transform = 'translateY(100%)'
          backdrop.style.transition = 'none'
          backdrop.style.opacity = '0'
          void panel.offsetHeight
          rafRef.current = requestAnimationFrame(() => {
            rafRef.current = 0
            panel.style.transition = 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'
            panel.style.transform = 'translateY(0px)'
            backdrop.style.transition = 'opacity 280ms ease-out'
            backdrop.style.opacity = '1'
            timerRef.current = setTimeout(() => {
              timerRef.current = null
              notifyPreviewOverlays()
            }, 300)
          })
        }
      }
    } else {
      clearPendingAnim()
      closingRef.current = false
      if (d.open) {
        d.close()
        if (restoreOnExternalCloseRef.current) {
          returnFocusRef.current?.focus({ preventScroll: true })
        }
      }
    }
  }, [open, clearPendingAnim, returnFocusRef, restoreOnExternalCloseRef])

  useEffect(() => clearPendingAnim, [clearPendingAnim])

  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      animateClose()
    }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [animateClose])

  const dragCleanupRef = useRef<(() => void) | null>(null)
  useEffect(() => () => dragCleanupRef.current?.(), [])

  const onPanelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (closingRef.current) return
    const panel = panelRef.current
    const backdrop = backdropRef.current
    if (!panel || !backdrop) return

    const fromHandle = Boolean((e.target as HTMLElement).closest('[data-sheet-handle]'))
    if (!fromHandle && bodyRef.current && bodyRef.current.scrollTop > 0) return

    dragCleanupRef.current?.()
    const st = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: performance.now(),
      vy: 0,
      offset: 0,
      active: false,
      fromHandle,
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancelDrag)
      dragCleanupRef.current = null
    }

    const springBack = () => {
      if (reduceRef.current) {
        panel.style.transition = ''
        panel.style.transform = 'translateY(0px)'
        backdrop.style.transition = ''
        backdrop.style.opacity = '1'
        return
      }
      panel.style.transition = 'transform 280ms cubic-bezier(0.34, 1.24, 0.64, 1)'
      panel.style.transform = 'translateY(0px)'
      backdrop.style.transition = 'opacity 240ms ease-out'
      backdrop.style.opacity = '1'
    }

    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== st.pointerId || closingRef.current) return
      const dx = m.clientX - st.startX
      const dy = m.clientY - st.startY
      if (!st.active) {
        if (!st.fromHandle && bodyRef.current && bodyRef.current.scrollTop > 0) {
          cleanup()
          return
        }
        if (dy < -6 || Math.abs(dx) > Math.abs(dy) + 6) {
          cleanup()
          return
        }
        if (dy <= 6 || dy <= Math.abs(dx)) return
        st.active = true
        panel.style.transition = 'none'
        backdrop.style.transition = 'none'
        try {
          panel.setPointerCapture?.(m.pointerId)
        } catch {
          // Synthetic pointer events in tests may have no active pointer id.
        }
      }
      if (m.cancelable) m.preventDefault()
      const now = performance.now()
      const dt = now - st.lastTime
      if (dt > 0) {
        const instVy = (m.clientY - st.lastY) / dt
        st.vy = st.vy * 0.4 + instVy * 0.6
        st.lastY = m.clientY
        st.lastTime = now
      }
      const offset = Math.max(0, m.clientY - st.startY - 6)
      st.offset = offset
      panel.style.transform = `translateY(${offset}px)`
      const h = panel.offsetHeight || 400
      backdrop.style.opacity = String(Math.max(0, 1 - offset / h))
    }

    const onUp = (u: PointerEvent) => {
      if (u.pointerId !== st.pointerId) return
      cleanup()
      try {
        if (panel.hasPointerCapture?.(u.pointerId)) panel.releasePointerCapture(u.pointerId)
      } catch {
        // ignore
      }
      if (!st.active) return
      suppressClickRef.current = true
      setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
      const effectiveVy = performance.now() - st.lastTime > 100 ? 0 : st.vy
      if (st.offset > MORE_SWIPE_PX || effectiveVy > MORE_FLICK_VELOCITY) {
        animateClose()
      } else {
        springBack()
      }
    }

    const onCancelDrag = (c: PointerEvent) => {
      if (c.pointerId !== st.pointerId) return
      cleanup()
      try {
        if (panel.hasPointerCapture?.(c.pointerId)) panel.releasePointerCapture(c.pointerId)
      } catch {
        // ignore
      }
      if (st.active) springBack()
    }

    dragCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancelDrag)
  }

  const onDialogKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key !== 'Tab') return
    const panel = panelRef.current
    if (!panel) return
    const hasBoxModel = document.body.getClientRects().length > 0
    const focusables = [
      ...panel.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => !hasBoxModel || el.offsetParent !== null || el.getClientRects().length > 0)
    if (focusables.length === 0) {
      e.preventDefault()
      panel.focus()
      return
    }
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = document.activeElement
    if (e.shiftKey) {
      if (active === first || active === panel || !panel.contains(active)) {
        e.preventDefault()
        last.focus()
      }
    } else if (active === last || active === panel || !panel.contains(active)) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="More"
      onKeyDown={onDialogKeyDown}
      onClick={(e) => {
        if (e.target === dialogRef.current) animateClose()
      }}
      className="fc-dialog m-0 h-dvh max-h-none w-screen max-w-none overflow-clip bg-transparent p-0 text-text backdrop:bg-transparent"
    >
      {open && (
        <div className="relative flex h-full w-full items-end justify-center">
          <div
            ref={backdropRef}
            aria-hidden="true"
            onClick={animateClose}
            className="fixed inset-0 bg-[var(--fc-backdrop,rgb(4_5_8/0.62))]"
          />
          <div
            ref={panelRef}
            tabIndex={-1}
            data-over-preview
            onPointerDown={onPanelPointerDown}
            onClickCapture={(e) => {
              if (suppressClickRef.current) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            className="relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-[20px] border-x border-t border-line-strong bg-surface-1 shadow-pop outline-none after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-8 after:bg-surface-1"
          >
            <div data-sheet-handle className="shrink-0 touch-none select-none">
              <div className="flex justify-center pt-2.5 pb-1">
                <span aria-hidden="true" className="h-1 w-9 rounded-full bg-line-strong" />
              </div>
              <div className="px-4 pt-1 pb-2.5">
                <h2 className="font-display text-[16px] leading-tight font-bold tracking-tight text-text">
                  More
                </h2>
              </div>
            </div>
            <div
              ref={bodyRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-0.5 pb-[max(16px,env(safe-area-inset-bottom))]"
            >
              {children}
            </div>
          </div>
        </div>
      )}
    </dialog>
  )
}

function DemoNote() {
  return (
    <div className="rounded-control border border-accent-line bg-accent-soft px-3 py-2.5 text-[14px] leading-snug text-text-2">
      <span className="font-semibold text-text">Demo mode.</span> This is a simulated stream. Open
      the dashboard from the Ferrocast app to see yours.
    </div>
  )
}
