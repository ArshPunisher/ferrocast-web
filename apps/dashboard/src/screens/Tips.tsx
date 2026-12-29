import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ArrowSquareOut,
  CaretDown,
  Check,
  CopySimple,
  Desktop,
  DeviceMobile,
  EyeSlash,
  Lock,
  ShieldCheck,
  Warning,
  X,
} from '@phosphor-icons/react'
import {
  ApiError,
  TIP_LIMITS,
  formatMoney,
  proApi,
  proPanelState,
  tipBrandApi,
  tipDomainApi,
  tipPalette,
  TIP_PAGE_ID_PROVIDERS,
  TIP_PROVIDER_KEYS,
  TIP_PROVIDER_NAMES,
  checkedTipPage,
  describeError,
  normaliseTipHandle,
  tipDisplayNameProblem,
  tipHandleProblem,
  tipLinkProblem,
  tipMenuApi,
  tipMenuItemAvailable,
  tipMessageProblem,
  tipPageIdProblem,
  tipSecretProblem,
  tipTextLength,
  remoteAllowed,
  CREATOR_NEXT_GRACE_MS,
  creatorNextStillShows,
  creatorPageApi,
  parseCreatorNextAt,
  type CreatorPage,
  type TipProviderInput,
  type TipProviderKey,
  type TipSettings,
  type TipSettingsInput,
  type TipBrand,
  type TipColours,
  type TipGoal,
  type TipDomain,
  type TipMenuView,
} from '@ferrocast/api'
import {
  Badge,
  BrandIcon,
  Button,
  Dialog,
  Field,
  IconButton,
  InfoTip,
  Input,
  Skeleton,
  Switch,
  copyText,
  cx,
  lockPageScroll,
  toast,
  useFlash,
} from '@ferrocast/ui'
import { LoadError, PageHeader } from '../components/Panel'
import { ProChip } from '../components/pro/ProChip'
import { PRO_LINE } from '../components/pro/ProPanel'
import { savedColours } from '../components/tips/Branding'
import { GoalPage, goalPct } from '../components/tips/GoalPage'
import { LookDock } from '../components/tips/LookDock'
import { MenuPage } from '../components/tips/MenuPage'
import { OwnAddress } from '../components/tips/OwnAddress'
import { RequestsPage } from '../components/tips/RequestsPage'
import { CreatorPageEditor } from '../components/tips/CreatorPage'
import {
  TipPreview,
  type PreviewMenuItem,
  type TipColourHighlight,
  type TipEditorZone,
} from '../components/tips/TipPreview'
import { useClient, useMediaQuery, useResource } from '../lib/hooks'
import { useUnsavedWarning } from '../lib/unsaved'
import { isCloud } from '../lib/boot'
import { isLimited, useLive } from '../lib/store'
import { externalLink } from '../lib/external'
import { href } from '../lib/router'
import { useFlushPage, useWidePage } from '../lib/wide'

// How tips work: the streamer makes their own payment page with each provider, pastes its
// link here, points the provider's webhook at the address Ferrocast shows, and pastes that
// webhook's secret back. The relay then lists the provider buttons on a public tip page and
// checks every payment notice. Ferrocast never touches the money.

interface Guide {
  blurb: string
  /** What the viewer's button says on the public tip page (mirrors relay `mod.rs`). */
  previewLabel: string
  previewHint: string
  pageLabel: string
  pageHint: string
  pagePlaceholder: string
  createUrl: string
  createLabel: string
  /** What to add to the provider's page so alerts carry the tipper's name and message ('' when the provider sends them itself). */
  fields: string
  /** The exact keys the relay reads, for the (i) next to it. */
  fieldsTip: string
  webhookHow: string
  events: readonly string[]
  webhookUrl: string
  webhookLabel: string
  secretLabel: string
  secretHint: string
  secretPlaceholder: string
  testHint: string
}

const GUIDES: Record<TipProviderKey, Guide> = {
  razorpay: {
    blurb: 'UPI, cards and netbanking for viewers in India.',
    previewLabel: 'UPI or card',
    previewHint: 'Razorpay',
    pageLabel: 'Your Razorpay page link',
    pageHint: 'A page where viewers pick the amount, on razorpay.me, pages.razorpay.com or rzp.io.',
    pagePlaceholder: 'https://razorpay.me/@yourname',
    createUrl: 'https://dashboard.razorpay.com/app/paymentpages',
    createLabel: 'Open Payment Pages',
    fields:
      'Add a Name field and a Message field to your page, so alerts show who tipped and what they wrote.',
    fieldsTip:
      'Ferrocast reads the payment notes. It looks for name (or full_name, your_name) and message (or msg, comment). Without them the alert says “Someone” and has no message.',
    webhookHow:
      'In Razorpay: Account & Settings → Webhooks → Add new webhook. Paste this address, set a secret, and tick:',
    events: [
      'payment.captured',
      'payment_link.paid',
      'refund.processed',
      'payment.dispute.created',
    ],
    webhookUrl: 'https://dashboard.razorpay.com/app/webhooks',
    webhookLabel: 'Open Razorpay webhooks',
    secretLabel: 'Webhook secret',
    secretHint: 'The one you set in Razorpay. At least 8 characters.',
    secretPlaceholder: 'The secret you chose in Razorpay',
    testHint: 'For trying Razorpay test mode. Test payments alert like real tips.',
  },
  kofi: {
    blurb: 'Your Ko-fi page. Ko-fi takes no cut of tips.',
    previewLabel: 'Ko-fi',
    previewHint: 'Card or PayPal',
    pageLabel: 'Your Ko-fi page link',
    pageHint: 'Like ko-fi.com/yourname.',
    pagePlaceholder: 'https://ko-fi.com/yourname',
    createUrl: 'https://ko-fi.com/manage',
    createLabel: 'Open Ko-fi',
    fields: '',
    fieldsTip: '',
    webhookHow: 'In Ko-fi: Settings → More → API → Webhooks. Paste this address and press Update.',
    events: [],
    webhookUrl: 'https://ko-fi.com/manage/webhooks',
    webhookLabel: 'Open Ko-fi webhooks',
    secretLabel: 'Verification token',
    secretHint: 'On the same Ko-fi page, under Advanced.',
    secretPlaceholder: 'Ko-fi verification token',
    testHint: 'For Ko-fi’s “Send test”. Tests alert like real tips.',
  },
  stripe: {
    blurb: 'Cards and wallets worldwide, paid out to your bank.',
    previewLabel: 'Card',
    previewHint: 'Stripe',
    pageLabel: 'Your Stripe Payment Link',
    pageHint: 'A buy.stripe.com link set to “Customers choose what to pay”.',
    pagePlaceholder: 'https://buy.stripe.com/…',
    createUrl: 'https://dashboard.stripe.com/payment-links',
    createLabel: 'Open Payment Links',
    fields: 'Add two custom text fields, Name and Message, to your Payment Link.',
    fieldsTip:
      'Add custom fields of the text type. Ferrocast reads the field whose key contains name, and the one whose key contains message. Labels Name and Message give those keys. Without them the alert says “Someone” with no message.',
    webhookHow: 'In Stripe: Developers → Webhooks → Add endpoint. Paste this address and pick:',
    events: [
      'checkout.session.completed',
      'checkout.session.async_payment_succeeded',
      'charge.refunded',
      'charge.dispute.created',
    ],
    webhookUrl: 'https://dashboard.stripe.com/webhooks',
    webhookLabel: 'Open Stripe webhooks',
    secretLabel: 'Signing secret',
    secretHint: 'Starts with whsec_. Never paste an API key (sk_…).',
    secretPlaceholder: 'whsec_…',
    testHint: 'For trying Stripe test cards. Test payments alert like real tips.',
  },
}

const EASE = [0.22, 1, 0.36, 1] as const
/** Where tip pages live before the relay has said so (the first save). */
const TIP_HOST = 'tip.clearcraftlabs.com'

type PageDraft = { handle: string; display_name: string; message: string }
type Problem = { message: string; hint: string | null }
type PageField = keyof PageDraft
type ProviderField = 'page_url' | 'secret' | 'page_id'
type InspectorPanel = 'profile' | 'pay' | 'goal' | 'address' | 'menu' | 'requests' | 'creator'
type PreviewMode = 'phone' | 'desktop'

interface ProviderDraft {
  page_url: string
  page_id: string
  test_mode: boolean
  secret: string
  /** Showing the secret field although one is saved. */
  replacing: boolean
}

const pageDraftOf = (t: TipSettings): PageDraft => ({
  handle: t.handle,
  display_name: t.display_name,
  message: t.message,
})

function providerDraftOf(t: TipSettings, key: TipProviderKey): ProviderDraft {
  const p = t[key]
  return {
    page_url: p?.page_url ?? '',
    page_id: p?.page_id ?? '',
    test_mode: p?.test_mode ?? false,
    secret: '',
    replacing: false,
  }
}

/** Whether what is typed for a provider differs from what is saved (a secret typed counts). */
function providerDirty(state: TipSettings[TipProviderKey], d: ProviderDraft | undefined): boolean {
  if (!d) return false
  return (
    d.page_url.trim() !== (state?.page_url ?? '') ||
    d.page_id.trim() !== (state?.page_id ?? '') ||
    d.test_mode !== (state?.test_mode ?? false) ||
    d.secret.trim() !== ''
  )
}

const sameDraft = (a: ProviderDraft, b: ProviderDraft) =>
  a.page_url === b.page_url &&
  a.page_id === b.page_id &&
  a.test_mode === b.test_mode &&
  a.secret === b.secret &&
  a.replacing === b.replacing

/** The saved providers as a save body (blank secrets keep the stored ones). */
function savedProvider(t: TipSettings, key: TipProviderKey): TipProviderInput | null {
  const p = t[key]
  return p ? { page_url: p.page_url, page_id: p.page_id, test_mode: p.test_mode, secret: '' } : null
}

function body(
  t: TipSettings,
  page: PageDraft,
  change?: { key: TipProviderKey; value: TipProviderInput | null },
): TipSettingsInput {
  const out: TipSettingsInput = {
    handle: page.handle,
    display_name: page.display_name,
    message: page.message,
    razorpay: savedProvider(t, 'razorpay'),
    kofi: savedProvider(t, 'kofi'),
    stripe: savedProvider(t, 'stripe'),
  }
  if (change) out[change.key] = change.value
  return out
}

function pageProblems(d: PageDraft): Partial<Record<PageField, string>> {
  const out: Partial<Record<PageField, string>> = {}
  const h = tipHandleProblem(d.handle)
  if (h) out.handle = h
  const n = tipDisplayNameProblem(d.display_name)
  if (n) out.display_name = n
  const m = tipMessageProblem(d.message)
  if (m) out.message = m
  return out
}

function providerProblems(
  key: TipProviderKey,
  d: ProviderDraft,
  hasSecret: boolean,
): Partial<Record<ProviderField, string>> {
  const out: Partial<Record<ProviderField, string>> = {}
  const l = tipLinkProblem(key, d.page_url)
  if (l) out.page_url = l
  const s = tipSecretProblem(key, d.replacing || !hasSecret ? d.secret : '', hasSecret)
  if (s) out.secret = s
  const i = tipPageIdProblem(key, d.page_id)
  if (i) out.page_id = i
  return out
}

/** Which field a server message is about, so it shows next to that field. */
function pageFieldOf(message: string): PageField | null {
  if (/tip page name/i.test(message)) return 'handle'
  if (/display name/i.test(message)) return 'display_name'
  if (/tip page message/i.test(message)) return 'message'
  return null
}
function providerFieldOf(message: string): ProviderField | null {
  if (/link id|plink_/i.test(message)) return 'page_id'
  if (/secret|api key|whsec_|token/i.test(message)) return 'secret'
  if (/link must be/i.test(message)) return 'page_url'
  return null
}

const joined = (p: Problem) => (p.hint ? `${p.message} ${p.hint}` : p.message)

/** Smooth crossfade+blur swap between two 16-18px icons (disabled under reduced motion). */
function IconSwap({
  swapped,
  a,
  b,
  reduce,
}: {
  swapped: boolean
  a: ReactNode
  b: ReactNode
  reduce: boolean | null
}) {
  return (
    <span className="relative inline-grid size-[18px] shrink-0 place-items-center">
      <span
        aria-hidden="true"
        className={cx(
          'col-start-1 row-start-1 grid place-items-center',
          !reduce && 'transition-[opacity,transform,filter] duration-200 ease-[var(--fc-ease-out)]',
          swapped
            ? reduce
              ? 'opacity-0'
              : 'scale-75 opacity-0 blur-[4px]'
            : 'scale-100 opacity-100 blur-0',
        )}
      >
        {a}
      </span>
      <span
        aria-hidden="true"
        className={cx(
          'col-start-1 row-start-1 grid place-items-center',
          !reduce && 'transition-[opacity,transform,filter] duration-200 ease-[var(--fc-ease-out)]',
          swapped
            ? 'scale-100 opacity-100 blur-0'
            : reduce
              ? 'opacity-0'
              : 'scale-110 opacity-0 blur-[4px]',
        )}
      >
        {b}
      </span>
    </span>
  )
}

export function Tips() {
  useWidePage()
  useFlushPage()

  const client = useClient()
  const res = useResource((c) => c.tips())
  const reduce = useReducedMotion()
  const isDesktopLayout = useMediaQuery('(min-width: 901px)')
  const isNarrowPhone = useMediaQuery('(max-width: 760px)')
  const saved = res.data

  const [page, setPage] = useState<PageDraft | null>(null)
  const [pageTried, setPageTried] = useState(false)
  const [pageError, setPageError] = useState<Problem | null>(null)
  const [savingPage, setSavingPage] = useState(false)
  const [savedPageFlash, flashSavedPage] = useFlash(1400)
  const [copiedTopLink, flashCopiedTopLink] = useFlash(1400)

  const [open, setOpen] = useState<TipProviderKey | null>(null)
  // What is typed in each provider's setup lives here, so closing a row or opening another
  // keeps it (the row itself unmounts).
  const [drafts, setDrafts] = useState<Partial<Record<TipProviderKey, ProviderDraft>>>({})
  const [takingDown, setTakingDown] = useState(false)
  const [busyDown, setBusyDown] = useState(false)

  // Editor shell state: desktop starts open on Profile; <= 900px opens the sheet on tap (or when !live).
  // Same query as isDesktopLayout, so the first render and the layout agree.
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(wideAtStart)
  const [activePanel, setActivePanel] = useState<InspectorPanel>('profile')
  const [selectedZone, setSelectedZone] = useState<TipEditorZone | null>(() =>
    wideAtStart() ? 'profile' : null,
  )
  const [highlightColour, setHighlightColour] = useState<TipColourHighlight | null>(null)
  const [dockCloseSignal, setDockCloseSignal] = useState(0)

  // Preview width mode: Phone (390px) vs Desktop (full).
  const [previewMode, setPreviewMode] = useState<PreviewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 760 ? 'phone' : 'desktop',
  )
  const [userPickedMode, setUserPickedMode] = useState(false)

  const handleRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const messageRef = useRef<HTMLTextAreaElement>(null)
  const inspectorRef = useRef<HTMLElement>(null)
  const previewWrapRef = useRef<HTMLDivElement>(null)
  const previewBoxRef = useRef<HTMLDivElement>(null)
  const previewPageRef = useRef<HTMLDivElement>(null)
  const tipsRootRef = useRef<HTMLDivElement>(null)
  const tipsHeaderRef = useRef<HTMLElement>(null)
  const initLiveDone = useRef(false)
  const prevDesktopLayout = useRef(isDesktopLayout)

  // Cloud mode (no PC): the page and its providers only. Pro's extras stay with a PC's Pro.
  const conn = useLive((s) => s.conn)
  const remote = useLive((s) => s.remote)
  const storeStatus = useLive((s) => s.status)
  const tipRequests = useLive((s) => s.tipRequests)
  const tipRequestsPendingOpen = useLive((s) => s.tipRequestsPendingOpen)
  const cloud = isCloud(conn)
  const isMod = remote?.role === 'mod'
  const limited = isLimited(remote)
  const menuReadOnly = remote !== null && !remoteAllowed(remote.role, 'PUT', '/tips/menu')
  const statusRes = useResource((c) =>
    cloud || remote !== null || storeStatus ? Promise.resolve(null) : c.status(),
  )
  const liveStatus = storeStatus ?? (statusRes.error ? null : statusRes.data)
  // Pro: branding and the goal page (shown only when the relay has them and Pro is open).
  const pro = useResource((c) => (cloud ? Promise.resolve(null) : proApi(c).status()))
  const proData = pro.error ? null : pro.data
  const brandState = cloud ? 'hidden' : proPanelState(proData, 'tip_brand')
  const proOpen = brandState === 'open'
  const [brand, setBrand] = useState<TipBrand | null>(null)
  const [draft, setDraft] = useState<TipColours | null>(null)
  const [goal, setGoal] = useState<TipGoal | null>(null)
  const [goalLoaded, setGoalLoaded] = useState(false)
  // The main currency (Settings) is where a new goal starts.
  const settings = useResource((c) => c.settings())
  const [brandError, setBrandError] = useState<unknown>(null)
  const [goalError, setGoalError] = useState<unknown>(null)
  const [brandTry, setBrandTry] = useState(0)

  useEffect(() => {
    if (!proOpen) return
    let alive = true
    const api = tipBrandApi(client)
    setBrandError(null)
    setGoalError(null)
    setGoalLoaded(false)
    api.brand().then(
      (b) => alive && setBrand(b),
      (e: unknown) => {
        if (!alive) return
        setBrand(null)
        setBrandError(e)
      },
    )
    api.goal().then(
      (g) => {
        if (alive) {
          setGoal(g)
          setGoalLoaded(true)
        }
      },
      (e: unknown) => {
        if (!alive) return
        // No goal yet is a 404. Anything else is an error, not an empty form: saving an
        // empty form could replace a goal that never loaded.
        if (e instanceof ApiError && e.status === 404) {
          setGoal(null)
          setGoalLoaded(true)
        } else setGoalError(e)
      },
    )
    return () => {
      alive = false
    }
  }, [proOpen, client, brandTry])

  // Pro: the tip page on the streamer's own address (its own feature switch on the relay).
  const domainState = cloud ? 'hidden' : proPanelState(proData, 'tip_domain')
  const domainOpen = domainState === 'open'
  const [domain, setDomain] = useState<TipDomain | null>(null)
  const [domainLoaded, setDomainLoaded] = useState(false)
  const [domainError, setDomainError] = useState<unknown>(null)
  const [domainTry, setDomainTry] = useState(0)

  useEffect(() => {
    if (!domainOpen) return
    let alive = true
    setDomainError(null)
    setDomainLoaded(false)
    tipDomainApi(client)
      .get()
      .then(
        (d) => {
          if (!alive) return
          setDomain(d)
          setDomainLoaded(true)
        },
        (e: unknown) => {
          if (!alive) return
          // None yet is a 404; anything else shows with Try again.
          if (e instanceof ApiError && e.status === 404) {
            setDomain(null)
            setDomainLoaded(true)
          } else setDomainError(e)
        },
      )
    return () => {
      alive = false
    }
  }, [domainOpen, client, domainTry])

  // Pro Paid Menu (only when on the relay and Pro + `tip_menu` are open).
  const [menuProLocked, setMenuProLocked] = useState(false)
  const menuState = cloud ? 'hidden' : menuProLocked ? 'locked' : proPanelState(proData, 'tip_menu')
  const menuOpen = menuState === 'open'
  const [menu, setMenu] = useState<TipMenuView | null>(null)
  const [previewMenu, setPreviewMenu] = useState<TipMenuView | null>(null)
  const [menuLoaded, setMenuLoaded] = useState(false)
  const [menuLoadVersion, setMenuLoadVersion] = useState(0)
  const [menuError, setMenuError] = useState<unknown>(null)
  const [menuTry, setMenuTry] = useState(0)
  const reloadPro = pro.reload

  useEffect(() => {
    setMenuProLocked(false)
  }, [client, cloud])

  useEffect(() => {
    setMenuLoaded(false)
    setMenu(null)
    setPreviewMenu(null)
    setMenuError(null)
    if (!menuOpen || isMod) return
    let alive = true
    tipMenuApi(client)
      .getMenu()
      .then((m) => {
        if (!alive) return
        setMenu(m)
        setPreviewMenu(m)
        setMenuLoaded(true)
        setMenuLoadVersion((v) => v + 1)
      })
      .catch((e) => {
        if (!alive) return
        if (e instanceof ApiError && e.status === 402) {
          setMenuProLocked(true)
          reloadPro()
          return
        }
        setMenuError(e)
      })
    return () => {
      alive = false
    }
  }, [menuOpen, isMod, client, menuTry, reloadPro])

  // Pro Creator Page (PC-only, Pro `creator_page`).
  const [creatorProLocked, setCreatorProLocked] = useState(false)
  const creatorState =
    cloud || remote !== null
      ? 'hidden'
      : creatorProLocked
        ? 'locked'
        : proPanelState(proData, 'creator_page')
  const creatorOpen = creatorState === 'open'
  const [creator, setCreator] = useState<CreatorPage | null>(null)
  const [previewCreator, setPreviewCreator] = useState<CreatorPage | null>(null)
  const [creatorLoaded, setCreatorLoaded] = useState(false)
  const [creatorLoadVersion, setCreatorLoadVersion] = useState(0)
  const [creatorError, setCreatorError] = useState<unknown>(null)
  const [creatorTry, setCreatorTry] = useState(0)

  useEffect(() => {
    setCreatorProLocked(false)
  }, [client, cloud])

  useEffect(() => {
    setCreatorLoaded(false)
    setCreator(null)
    setPreviewCreator(null)
    setCreatorError(null)
    if (!creatorOpen || remote !== null) return
    let alive = true
    creatorPageApi(client)
      .get()
      .then((cp) => {
        if (!alive) return
        setCreator(cp)
        setPreviewCreator(cp)
        setCreatorLoaded(true)
        setCreatorLoadVersion((v) => v + 1)
      })
      .catch((e) => {
        if (!alive) return
        if (e instanceof ApiError && e.status === 402) {
          setCreatorProLocked(true)
          reloadPro()
          return
        }
        setCreatorError(e)
      })
    return () => {
      alive = false
    }
  }, [creatorOpen, remote, client, creatorTry, reloadPro])

  const [, setCreatorExpiryTick] = useState(0)
  const effectivePreviewCreator = previewCreator ?? creator
  const previewNextAt =
    creatorOpen && effectivePreviewCreator?.next.on ? effectivePreviewCreator.next.at : null

  useEffect(() => {
    if (!previewNextAt) return undefined
    const parsed = parseCreatorNextAt(previewNextAt)
    if (!parsed) return undefined
    const deadline = parsed.ms + CREATOR_NEXT_GRACE_MS + 1
    let timer: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      const remaining = deadline - Date.now()
      if (remaining <= 0) return
      // Cap delay below 2^31-1 ms so distant stream dates don't clamp setTimeout to 1ms.
      timer = setTimeout(
        () => {
          if (Date.now() < deadline) {
            arm()
            return
          }
          setCreatorExpiryTick((n) => n + 1)
        },
        Math.min(remaining, 2_147_000_000),
      )
    }
    arm()
    return () => {
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [previewNextAt])

  // Presence of any Viewer Request (shows "Requests" in the header even when Pro or menu is off).
  const [hasAnyRequest, setHasAnyRequest] = useState(false)
  const [requestsChecked, setRequestsChecked] = useState(false)
  const [requestsVisited, setRequestsVisited] = useState(false)

  useEffect(() => {
    setHasAnyRequest(false)
    setRequestsChecked(false)
    if (cloud || isMod || limited || typeof client.request !== 'function') {
      setRequestsChecked(true)
      return
    }
    let alive = true
    const trFrames = useLive.getState().tipRequestsFrames
    void tipMenuApi(client)
      .requests({ limit: 1 })
      .then((p) => {
        if (!alive) return
        if (p.requests.length > 0 || p.open_count > 0) setHasAnyRequest(true)
        useLive.getState().setTipRequests(p.open_count, trFrames)
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setRequestsChecked(true)
      })
    return () => {
      alive = false
    }
  }, [cloud, isMod, limited, client])

  useEffect(() => {
    if (activePanel === 'requests') setRequestsVisited(true)
  }, [activePanel])

  useEffect(() => {
    if (!tipRequestsPendingOpen || cloud || isMod || limited || !saved) return
    useLive.getState().clearTipRequestsOpen()
    setDockCloseSignal((n) => n + 1)
    setActivePanel('requests')
    setSelectedZone(null)
    setInspectorOpen(true)
  }, [cloud, isMod, limited, saved, tipRequestsPendingOpen])

  useEffect(() => {
    // Set the draft once; `savePage` refreshes it after a save. Provider saves and taking the
    // page down keep what was typed (so making the page again is one click).
    if (saved && !page) setPage(pageDraftOf(saved))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved])

  // Open Profile by default when page isn't live yet (on all viewports), or on desktop load.
  useEffect(() => {
    if (!saved || initLiveDone.current) return
    initLiveDone.current = true
    if (saved.page_url === null) {
      setActivePanel('profile')
      setSelectedZone('profile')
      setInspectorOpen(true)
    }
  }, [saved])

  // Follow narrow/wide default preview mode unless user explicitly toggled Phone/Desktop.
  useEffect(() => {
    if (!userPickedMode) {
      setPreviewMode(isNarrowPhone ? 'phone' : 'desktop')
    }
  }, [isNarrowPhone, userPickedMode])

  // Crossing the 1080px breakpoint closes the sheet cleanly on narrow viewports (when live)
  // and restores the desktop panel state when widening.
  useEffect(() => {
    if (prevDesktopLayout.current === isDesktopLayout) return
    prevDesktopLayout.current = isDesktopLayout
    if (isDesktopLayout) {
      setInspectorOpen(true)
      setSelectedZone((z) => z ?? (activePanel === 'address' ? null : 'profile'))
    } else if (saved?.page_url !== null) {
      setInspectorOpen(false)
      setSelectedZone(null)
    }
  }, [isDesktopLayout, activePanel, saved?.page_url])

  const sheetTriggerRef = useRef<HTMLElement | null>(null)
  const panelHeadingRef = useRef<HTMLHeadingElement>(null)
  const closeInspector = useCallback(() => {
    setInspectorOpen(false)
    setSelectedZone(null)
    // Focus goes back once the stage is no longer inert (after the commit, below).
    restoreFocusRef.current = sheetTriggerRef.current
    sheetTriggerRef.current = null
  }, [])
  const restoreFocusRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (inspectorOpen) return
    const back = restoreFocusRef.current
    restoreFocusRef.current = null
    if (back?.isConnected) back.focus({ preventScroll: true })
  }, [inspectorOpen])

  // The open sheet is modal on <= 900px: the page under it stays put (same lock as dialogs).
  // Counted with the dialogs' lock, so closing a confirm inside the sheet keeps the page locked.
  useEffect(
    () => (!isDesktopLayout && inspectorOpen ? lockPageScroll() : undefined),
    [isDesktopLayout, inspectorOpen],
  )

  // Escape closes the bottom sheet on <= 900px (when no modal dialog or popover is open).
  useEffect(() => {
    if (isDesktopLayout || !inspectorOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('dialog[open], [data-popover-surface]')) return
      e.preventDefault()
      closeInspector()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isDesktopLayout, inspectorOpen, closeInspector])

  // Proportionally scale Desktop preview when viewing Desktop mode in a very narrow container.
  useLayoutEffect(() => {
    const box = previewBoxRef.current
    const inner = previewPageRef.current
    if (!box || !inner) return
    const apply = () => {
      if (previewMode === 'desktop') {
        const avail = box.clientWidth
        if (avail > 0 && avail < 620) {
          const targetW = 780
          const s = avail / targetW
          const height = `${Math.ceil(inner.scrollHeight * s)}px`
          if (inner.style.width !== `${targetW}px`) inner.style.width = `${targetW}px`
          if (inner.style.transform !== `scale(${s})`) inner.style.transform = `scale(${s})`
          inner.style.transformOrigin = 'top left'
          if (box.style.height !== height) box.style.height = height
          return
        }
      }
      inner.style.width = ''
      inner.style.transform = ''
      inner.style.transformOrigin = ''
      box.style.height = ''
    }
    apply()
    if (typeof ResizeObserver !== 'function') return
    // A frame later: resizing what is observed inside the callback is a "ResizeObserver loop"
    // in WebKit, which slower machines report as an error.
    let raf = 0
    const ro = new ResizeObserver(() => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        apply()
      })
    })
    ro.observe(box)
    ro.observe(inner)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [previewMode, page, saved, brand, draft, goal, inspectorOpen])

  const tipsReady = Boolean(saved && page)
  useLayoutEffect(() => {
    const root = tipsRootRef.current
    const header = tipsHeaderRef.current
    if (!tipsReady || !root || !header) return
    const apply = () => {
      const h = Math.ceil(header.getBoundingClientRect().height)
      if (h > 0) root.style.setProperty('--fc-tips-head', `${h}px`)
    }
    apply()
    if (typeof ResizeObserver !== 'function') return
    let raf = 0
    const ro = new ResizeObserver(() => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        apply()
      })
    })
    ro.observe(header)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      root.style.removeProperty('--fc-tips-head')
    }
  }, [tipsReady])

  // Bottom sheet swipe-to-dismiss on <= 900px.
  const dragState = useRef<{ active: boolean; startY: number; startTime: number; dy: number }>({
    active: false,
    startY: 0,
    startTime: 0,
    dy: 0,
  })

  const onGrabDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDesktopLayout) return
    // Buttons inside the swipe area keep their own clicks: capturing the
    // pointer here would retarget the click to this div.
    if ((e.target as HTMLElement).closest('button, a, input, [role="button"]')) return
    dragState.current = { active: true, startY: e.clientY, startTime: Date.now(), dy: 0 }
    if (inspectorRef.current) inspectorRef.current.style.transition = 'none'
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onGrabMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const st = dragState.current
    if (!st.active || !inspectorRef.current) return
    const raw = e.clientY - st.startY
    st.dy = raw < 0 ? raw * 0.18 : raw
    inspectorRef.current.style.transform = `translateY(${st.dy}px)`
  }

  const onGrabEnd = () => {
    const st = dragState.current
    if (!st.active) return
    st.active = false
    const el = inspectorRef.current
    const velocity = st.dy / Math.max(1, Date.now() - st.startTime)
    const close = st.dy > 70 || velocity > 0.35
    if (!el) {
      if (close) closeInspector()
      return
    }
    if (!close) {
      el.style.transition = ''
      el.style.transform = ''
      return
    }
    // Carry on down from where the finger let go, then hand back to the closed CSS state.
    // Keep it visible until the slide ends: an inline transition replaces the
    // CSS one, so it must carry the delayed visibility change too.
    el.style.transition = 'transform 180ms cubic-bezier(0.4, 0, 1, 1), visibility 0s linear 180ms'
    el.style.transform = 'translateY(calc(100% + 24px))'
    closeInspector()
    window.setTimeout(() => {
      el.style.transition = ''
      el.style.transform = ''
    }, 200)
  }

  // Before the page exists too: a half-filled form is work.
  useUnsavedWarning(
    (!!saved &&
      !!page &&
      (normaliseTipHandle(page.handle) !== saved.handle ||
        page.display_name !== saved.display_name ||
        page.message !== saved.message)) ||
      (!!saved && TIP_PROVIDER_KEYS.some((k) => providerDirty(saved[k], drafts[k]))),
  )

  if (res.error)
    return (
      <div className="p-4 sm:p-6">
        <PageHeader title="Tips" />
        <LoadError error={res.error} onRetry={res.reload} />
      </div>
    )

  if (!saved || !page)
    return (
      <div className="flex flex-col" aria-busy="true" aria-label="Loading tips editor">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-1 px-4 py-3 sm:px-6">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-10 w-52 rounded-full" />
          <Skeleton className="h-10 w-64 rounded-full" />
        </div>
        <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 min-[901px]:grid-cols-[minmax(0,1fr)_clamp(380px,34vw,560px)]">
          <div className="flex flex-col items-center gap-4">
            <Skeleton className="h-[460px] w-full max-w-[820px] rounded-[24px]" />
            <Skeleton className="h-14 w-full max-w-[460px] rounded-[22px]" />
          </div>
          <div className="hidden flex-col gap-4 min-[901px]:flex">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="ml-auto h-10 w-28" />
          </div>
        </div>
      </div>
    )

  const live = saved.page_url !== null
  const problems = pageProblems(page)
  const serverField = pageError ? pageFieldOf(pageError.message) : null
  const fieldError = (f: PageField) =>
    (pageTried ? problems[f] : undefined) ??
    (pageError && serverField === f ? joined(pageError) : null)
  const dirty =
    !live ||
    normaliseTipHandle(page.handle) !== saved.handle ||
    page.display_name !== saved.display_name ||
    page.message !== saved.message
  const handle = normaliseTipHandle(page.handle)
  // The link minus its name: the relay says where pages live once there is one.
  const linkBase = (saved.page_url ?? `https://${TIP_HOST}/`).replace(/[^/]*$/, '')
  const activeUrl =
    live && domain?.status === 'live' && domain.page_url ? domain.page_url : saved.page_url
  const pillText = (activeUrl ?? `${linkBase}${handle || 'yourname'}`).replace(/^https?:\/\//, '')

  const edit = (patch: Partial<PageDraft>) => {
    setPage({ ...page, ...patch })
    setPageError(null)
  }

  const openPanel = (
    panel: InspectorPanel,
    zone: TipEditorZone | null,
    focusEl?: HTMLElement | null,
  ) => {
    // The phone sheet is modal: remember what opened it, move focus in, give it back on close.
    if (
      !isDesktopLayout &&
      document.activeElement instanceof HTMLElement &&
      !inspectorRef.current?.contains(document.activeElement)
    ) {
      sheetTriggerRef.current = document.activeElement
    }
    setDockCloseSignal((n) => n + 1)
    setActivePanel(panel)
    setSelectedZone(zone)
    setInspectorOpen(true)
    const target = focusEl ?? (isDesktopLayout ? null : panelHeadingRef.current)
    if (target) {
      // No scroll while the sheet slides in (WebKit would scroll the moving sheet); once it
      // is in place, bring the field into view inside it if needed.
      requestAnimationFrame(() => {
        target.focus({ preventScroll: true })
        window.setTimeout(() => {
          if (target.isConnected) target.scrollIntoView?.({ block: 'nearest' })
        }, 320)
      })
    }
  }

  const handleZoneSelect = (zone: TipEditorZone) => {
    if (zone === 'profile') {
      openPanel('profile', 'profile', nameRef.current)
    } else if (zone === 'about') {
      openPanel('profile', 'about', messageRef.current)
    } else if (zone === 'pay') {
      if (!live) return
      openPanel('pay', 'pay')
    } else if (zone === 'goal') {
      if (!live) return
      openPanel('goal', 'goal')
    } else if (zone === 'menu') {
      if (!live) return
      openPanel('menu', 'menu')
    } else if (
      zone === 'creator' ||
      zone === 'creator_live' ||
      zone === 'creator_next' ||
      zone === 'creator_work' ||
      zone === 'creator_links'
    ) {
      if (!live) return
      openPanel('creator', zone)
    }
  }

  const savePage = async () => {
    setPageTried(true)
    setPageError(null)
    const first = (['handle', 'display_name', 'message'] as const).find((f) => problems[f])
    if (first) {
      // The sheet is already open here, so focus may scroll to the field.
      ;({ handle: handleRef, display_name: nameRef, message: messageRef })[first].current?.focus()
      return
    }
    setSavingPage(true)
    try {
      const r = await client.saveTips(body(saved, page))
      res.set(r)
      setPage(pageDraftOf(r))
      setPageTried(false)
      flashSavedPage()
      toast({
        tone: 'ok',
        message: live ? 'Tip page saved.' : 'Your tip page is up. Now add a way to pay.',
      })
      if (!live) {
        setOpen(TIP_PROVIDER_KEYS.find((k) => !r[k]) ?? null)
        openPanel('pay', 'pay')
      }
    } catch (e) {
      const d = describeError(e)
      setPageError(d)
      const f = pageFieldOf(d.message)
      openPanel(
        'profile',
        f === 'message' ? 'about' : 'profile',
        f
          ? { handle: handleRef, display_name: nameRef, message: messageRef }[f].current
          : undefined,
      )
    } finally {
      setSavingPage(false)
    }
  }

  const takeDown = async () => {
    setBusyDown(true)
    try {
      await client.deleteTips()
      setTakingDown(false)
      setOpen(null)
      setDrafts({})
      res.set({
        ...saved,
        page_url: null,
        webhooks: null,
        razorpay: null,
        kofi: null,
        stripe: null,
      })
      openPanel('profile', 'profile')
      toast({
        tone: 'ok',
        message: 'Your tip page is down.',
        hint: `The name ${saved.handle} stays yours for ${TIP_LIMITS.holdDays} days if you want it back.`,
      })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusyDown(false)
    }
  }

  const providersOn = TIP_PROVIDER_KEYS.filter((k) => saved[k]).map((k) => TIP_PROVIDER_NAMES[k])
  const testProviders = TIP_PROVIDER_KEYS.filter((k) => saved[k]?.test_mode).map(
    (k) => TIP_PROVIDER_NAMES[k],
  )
  const previewButtons = TIP_PROVIDER_KEYS.filter((k) => saved[k]).map((k) => ({
    key: k,
    label: GUIDES[k].previewLabel,
    hint: GUIDES[k].previewHint,
  }))

  const panelTitle =
    activePanel === 'profile'
      ? live
        ? 'Profile'
        : 'Create your tip page'
      : activePanel === 'pay'
        ? 'Ways to pay'
        : activePanel === 'goal'
          ? 'Goal'
          : activePanel === 'menu'
            ? 'Menu'
            : activePanel === 'creator'
              ? 'Creator page'
              : activePanel === 'requests'
                ? 'Requests'
                : 'Your own address'

  const panelIsPro =
    activePanel === 'goal' ||
    activePanel === 'address' ||
    activePanel === 'menu' ||
    activePanel === 'creator'
  const canOpenAddress = !cloud && domainState !== 'hidden'
  const showRequestsBtn =
    !cloud &&
    !isMod &&
    !limited &&
    (hasAnyRequest ||
      tipRequests > 0 ||
      activePanel === 'requests' ||
      (menuOpen && requestsChecked))

  const effectivePreviewMenu = previewMenu ?? menu
  const previewMenuItems: PreviewMenuItem[] =
    live && menuOpen && menuLoaded && !menuError && effectivePreviewMenu
      ? effectivePreviewMenu.items
          .filter((i) => i.on)
          .map((i) => ({
            code: i.code,
            title: i.title,
            price: formatMoney({ minor: i.amount, currency: i.currency }),
            available: tipMenuItemAvailable(i, effectivePreviewMenu.pages, saved),
          }))
      : []

  const pcLive = Boolean(
    !cloud &&
    remote === null &&
    liveStatus &&
    (liveStatus.live.twitch || liveStatus.live.youtube || liveStatus.live.kick),
  )

  return (
    <div
      ref={tipsRootRef}
      className="flex min-h-[calc(100dvh-var(--fc-top,56px)-var(--fc-banners,0px))] flex-col"
    >
      {/* Top Bar: Title, Phone/Desktop toggle, Page link pill */}
      <header
        ref={tipsHeaderRef}
        inert={!isDesktopLayout && inspectorOpen}
        className="fc-tips-header-shell sticky top-[var(--fc-top,56px)] z-10 border-b border-line bg-surface-1"
      >
        <div className="fc-tips-header px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="font-display text-[21px] font-extrabold tracking-[-0.025em] text-text sm:text-[24px]">
              Tips
            </h1>
            <InfoTip label="About tips">
              Tips go straight to you via Razorpay, Ko-fi or Stripe. Ferrocast takes no cut (your
              provider’s fees apply).
            </InfoTip>
          </div>

          {/* Phone / Desktop preview toggle */}
          <div
            role="group"
            aria-label="Preview size"
            className="fc-tips-preview-switch relative grid shrink-0 grid-cols-2 rounded-full bg-surface-3 p-1"
          >
            {(
              [
                { mode: 'phone' as const, label: 'Phone', Icon: DeviceMobile },
                { mode: 'desktop' as const, label: 'Desktop', Icon: Desktop },
              ] as const
            ).map(({ mode, label, Icon }) => {
              const active = previewMode === mode
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setUserPickedMode(true)
                    setPreviewMode(mode)
                  }}
                  className={cx(
                    'fc-press relative z-[1] inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-[13.5px] font-semibold whitespace-nowrap transition-colors duration-150 md:min-h-9 md:px-3.5',
                    'focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                    active ? 'text-text' : 'text-text-2 hover:text-text',
                  )}
                >
                  {active && (
                    <motion.span
                      {...(reduce ? {} : { layoutId: 'tips-preview-pill' })}
                      transition={{ duration: reduce ? 0 : 0.22, ease: EASE }}
                      aria-hidden="true"
                      className="absolute inset-0 -z-[1] rounded-full bg-surface-1 shadow-1"
                    />
                  )}
                  <IconSwap
                    swapped={active}
                    reduce={reduce}
                    a={<Icon size={16} weight="regular" />}
                    b={<Icon size={16} weight="fill" />}
                  />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>

          {/* Page link pill */}
          <div data-testid="tips-header-actions" className="fc-tips-header-actions flex-wrap">
            {!cloud && remote === null && live && creatorState !== 'hidden' && (
              <Button
                variant={activePanel === 'creator' && inspectorOpen ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={activePanel === 'creator' && inspectorOpen}
                onClick={() => openPanel('creator', 'creator')}
                className="min-h-[44px] shrink-0 md:min-h-10"
              >
                Creator page
              </Button>
            )}
            {showRequestsBtn && (
              <Button
                variant={activePanel === 'requests' && inspectorOpen ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={activePanel === 'requests' && inspectorOpen}
                onClick={() => openPanel('requests', null)}
                className="min-h-[44px] shrink-0 md:min-h-10"
              >
                <span>Requests</span>
                {tipRequests > 0 && (
                  <>
                    <span
                      aria-hidden="true"
                      data-testid="tips-requests-count"
                      className="ml-1.5 font-mono text-[12px] font-semibold tabular-nums"
                    >
                      {tipRequests}
                    </span>
                    <span className="sr-only"> ({tipRequests} open requests)</span>
                  </>
                )}
              </Button>
            )}
            <div
              data-testid="page-link-pill"
              aria-label={live ? 'Your tip page is live' : 'Your tip page is not live yet'}
              className="flex min-h-[44px] min-w-[min(100%,210px)] flex-1 items-center gap-1 rounded-full border border-line bg-surface-2 py-0.5 pr-1 pl-3.5 sm:min-w-0 sm:flex-initial sm:max-w-[340px] md:min-h-10"
            >
              <span
                aria-hidden="true"
                className={cx(
                  'size-2 shrink-0 rounded-full transition-colors',
                  live
                    ? 'bg-ok shadow-[0_0_0_3px_var(--fc-ok-soft)]'
                    : 'bg-text-3 shadow-[0_0_0_3px_rgb(150_166_182/0.18)]',
                )}
              />
              {canOpenAddress ? (
                <button
                  type="button"
                  onClick={() => openPanel('address', null)}
                  title="Your own address"
                  aria-label={`Page link ${pillText}. Open your own address settings`}
                  className="fc-press min-h-[44px] min-w-0 flex-1 truncate rounded-full px-2 text-left font-mono text-[13px] font-medium text-text-2 transition-colors hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none md:min-h-9"
                >
                  <span translate="no">{pillText}</span>
                </button>
              ) : (
                <span
                  translate="no"
                  title={pillText}
                  className="min-w-0 flex-1 truncate px-2 font-mono text-[13px] font-medium text-text-2"
                >
                  {pillText}
                </span>
              )}
              {live && activeUrl && (
                <>
                  <span className="relative inline-flex shrink-0">
                    {copiedTopLink && !reduce && (
                      <span
                        aria-hidden="true"
                        className="fc-tip-save-pulse pointer-events-none absolute -inset-[2px] rounded-full border-2 border-[var(--fc-btn-primary)]"
                      />
                    )}
                    <button
                      type="button"
                      aria-label={copiedTopLink ? 'Link copied' : 'Copy tip page link'}
                      onClick={() =>
                        void copyText(activeUrl).then((ok) =>
                          ok
                            ? flashCopiedTopLink()
                            : toast({
                                tone: 'error',
                                message: 'Couldn’t copy the link.',
                                hint: 'Select it and copy it by hand.',
                              }),
                        )
                      }
                      className="fc-press grid size-11 shrink-0 place-items-center rounded-full text-icon transition-colors hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none md:size-9"
                    >
                      <IconSwap
                        swapped={copiedTopLink}
                        reduce={reduce}
                        a={<CopySimple size={17} />}
                        b={<Check size={17} weight="bold" className="text-ok" />}
                      />
                    </button>
                  </span>
                  <a
                    {...externalLink(activeUrl)}
                    aria-label="Open tip page"
                    className="fc-press grid size-11 shrink-0 place-items-center rounded-full text-icon transition-colors hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none md:size-9"
                  >
                    <ArrowSquareOut size={17} aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Workbench: Center Stage + Right Contextual Inspector / Bottom Sheet */}
      <div
        className="fc-tips-workspace relative flex-1"
        data-inspector-open={inspectorOpen ? 'true' : 'false'}
      >
        <div
          inert={!isDesktopLayout && inspectorOpen}
          className="fc-tips-stage flex min-w-0 flex-col items-center px-3 py-4 sm:px-7 sm:py-5"
          onClick={(e) => {
            if (e.target === e.currentTarget || e.target === previewWrapRef.current) {
              setSelectedZone(null)
            }
          }}
        >
          {testProviders.length > 0 && (
            <p
              data-testid="test-mode-banner"
              role="status"
              className="mb-4 flex w-full max-w-[920px] items-start gap-2.5 rounded-control border border-warn/50 bg-warn-soft px-3.5 py-2.5 text-[14.5px] leading-snug text-text shadow-1"
            >
              <Warning size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
              <span>
                Test mode is on for {testProviders.join(' and ')}. Test payments alert like real
                tips. Turn it off in each provider before you go live.
              </span>
            </p>
          )}

          {/* Live tip page preview frame */}
          <div ref={previewWrapRef} className="flex w-full flex-col items-center">
            <figure
              className={cx(
                'm-0 w-full transition-[max-width] duration-200 ease-[var(--fc-ease-out)]',
                previewMode === 'phone' ? 'max-w-[390px]' : 'max-w-[920px]',
              )}
            >
              <figcaption className="sr-only">
                {previewCaption(proOpen ? brand : null, proOpen && draft !== null)}
              </figcaption>
              <div
                ref={previewBoxRef}
                className={cx(
                  'w-full overflow-hidden shadow-2',
                  previewMode === 'phone'
                    ? 'rounded-[28px] border border-line-strong'
                    : 'rounded-[18px] border border-line',
                )}
              >
                <div ref={previewPageRef}>
                  <TipPreview
                    name={page.display_name.trim() || 'Your name'}
                    message={page.message.trim()}
                    buttons={previewButtons}
                    palette={tipPalette(proOpen ? (draft ?? savedColours(brand)) : null)}
                    avatarUrl={proOpen ? (brand?.avatar_url ?? null) : null}
                    bannerUrl={proOpen ? (brand?.banner_url ?? null) : null}
                    goal={
                      proOpen && goal
                        ? {
                            title: goal.title,
                            raised: formatMoney({ minor: goal.raised, currency: goal.currency }),
                            target: formatMoney({ minor: goal.target, currency: goal.currency }),
                            pct: goalPct(goal),
                          }
                        : null
                    }
                    showGoalSlot={live && proOpen && !goal}
                    menu={previewMenuItems}
                    showMenuSlot={
                      live &&
                      menuOpen &&
                      menuLoaded &&
                      !menuError &&
                      !menuReadOnly &&
                      previewMenuItems.length === 0
                    }
                    creator={live && creatorOpen ? effectivePreviewCreator : null}
                    showCreatorSlot={
                      live &&
                      creatorOpen &&
                      creatorLoaded &&
                      !creatorError &&
                      !(
                        (effectivePreviewCreator?.next.on &&
                          (effectivePreviewCreator.next.at === null ||
                            creatorNextStillShows(effectivePreviewCreator.next.at))) ||
                        effectivePreviewCreator?.work.on ||
                        (effectivePreviewCreator?.links.on &&
                          effectivePreviewCreator.links.items.length > 0) ||
                        (effectivePreviewCreator?.live && pcLive)
                      )
                    }
                    pcLive={pcLive}
                    live={live}
                    selectedZone={selectedZone}
                    onSelectZone={handleZoneSelect}
                    highlightColour={highlightColour}
                    brand={proOpen ? brand : null}
                    onBrandSaved={(b) => setBrand(b)}
                    brandLocked={brandState === 'locked'}
                    showImageButtons={!cloud && brandState !== 'hidden' && !brandError}
                    onLockedImageClick={() =>
                      toast({
                        tone: 'info',
                        message: PRO_LINE,
                        action: {
                          label: 'Settings › Pro',
                          href: href({ name: 'settings', section: 'pro' }),
                        },
                      })
                    }
                  />
                </div>
              </div>
            </figure>
          </div>

          {/* Pro load error or floating bottom Look dock */}
          {!cloud && !!pro.error && (
            <div id="tip-pro" className="mt-4 w-full max-w-[540px]">
              <LoadError error={pro.error} onRetry={pro.reload} />
            </div>
          )}

          {!cloud && !pro.error && brandState !== 'hidden' && (
            <LookDock
              brand={brand}
              brandError={brandError}
              onRetry={() => setBrandTry((n) => n + 1)}
              draft={draft}
              onDraft={setDraft}
              onSaved={(b) => setBrand(b)}
              onHighlight={setHighlightColour}
              locked={brandState === 'locked'}
              closeSignal={dockCloseSignal}
            />
          )}
        </div>

        {/* Scrim for <= 900px bottom sheet */}
        {!isDesktopLayout && (
          <div
            aria-hidden="true"
            onClick={closeInspector}
            data-open={inspectorOpen ? 'true' : 'false'}
            className="fc-tips-scrim fixed inset-0 z-40 bg-[var(--fc-backdrop)]"
          />
        )}

        {/* Contextual Inspector (right side panel > 900px, bottom sheet <= 900px) */}
        <aside
          ref={inspectorRef}
          aria-label={panelTitle}
          inert={!inspectorOpen}
          data-tall={activePanel === 'pay' ? 'true' : undefined}
          className="fc-tips-inspector flex min-w-0 flex-col overflow-hidden border-l border-line bg-surface-1"
        >
          {/* Sheet top (handle + title) is the swipe-down area on <= 900px; the side panel keeps its close button. */}
          <div
            onPointerDown={onGrabDown}
            onPointerMove={onGrabMove}
            onPointerUp={onGrabEnd}
            onPointerCancel={onGrabEnd}
            className="shrink-0 touch-none max-[900px]:cursor-grab min-[901px]:touch-auto"
          >
            <div aria-hidden="true" className="flex justify-center pt-2 pb-0.5 min-[901px]:hidden">
              <span className="h-1 w-9 rounded-full bg-line-strong" />
            </div>
            <div className="flex items-center gap-2.5 border-b border-line px-5 pt-1 pb-2.5 min-[901px]:py-3.5">
              <h2
                ref={panelHeadingRef}
                tabIndex={-1}
                className="min-w-0 truncate font-display text-[16px] font-extrabold tracking-tight text-text focus-visible:outline-none min-[901px]:text-[18px]"
              >
                {panelTitle}
              </h2>
              {panelIsPro && <ProChip />}
              {isDesktopLayout ? (
                <IconButton
                  label="Close panel"
                  onClick={closeInspector}
                  className="ml-auto size-11 min-h-[44px] min-w-[44px] rounded-full"
                >
                  <X size={18} />
                </IconButton>
              ) : (
                // No visible X on the sheet (swipe or tap outside); screen readers still get a close.
                <button
                  type="button"
                  onClick={closeInspector}
                  className="sr-only focus:not-sr-only focus:ml-auto focus:text-[14px] focus:font-semibold focus:text-accent-text"
                >
                  Close panel
                </button>
              )}
            </div>
          </div>

          <div className="fc-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 pb-[max(24px,env(safe-area-inset-bottom))]">
            {/* Profile panel */}
            <section
              id="tip-page"
              aria-label="Profile"
              className={cx(
                activePanel === 'profile' ? 'fc-tip-panel-active flex flex-col gap-5' : 'hidden',
              )}
            >
              <form
                noValidate
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  void savePage()
                }}
              >
                <Field label="Name viewers see" error={fieldError('display_name')}>
                  {(p) => (
                    <Input
                      {...p}
                      ref={nameRef}
                      name="display_name"
                      value={page.display_name}
                      placeholder="Your stream name…"
                      className="h-11"
                      onChange={(e) => edit({ display_name: e.target.value })}
                    />
                  )}
                </Field>

                <Field label="Page link" error={fieldError('handle')}>
                  {(p) => (
                    <div
                      className={cx(
                        'flex h-11 min-w-0 items-center overflow-hidden rounded-control border bg-inset transition-[border-color,box-shadow] duration-150',
                        'focus-within:border-accent-text focus-within:shadow-[0_0_0_3px_var(--fc-accent-soft)]',
                        fieldError('handle')
                          ? 'border-danger'
                          : 'border-line-strong hover:border-text-3',
                      )}
                    >
                      <span
                        translate="no"
                        className="shrink-0 pl-3 font-mono text-[13.5px] whitespace-nowrap text-text-3 select-none"
                      >
                        {linkBase.replace(/^https?:\/\//, '')}
                      </span>
                      <input
                        {...p}
                        ref={handleRef}
                        name="handle"
                        aria-label="Page name"
                        value={page.handle}
                        maxLength={40}
                        autoCapitalize="none"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="yourname"
                        className="h-full min-w-0 flex-1 bg-transparent pr-3 pl-0.5 font-mono text-[15px] text-text outline-none"
                        onChange={(e) => edit({ handle: e.target.value })}
                      />
                    </div>
                  )}
                </Field>

                <Field label="About you" optional error={fieldError('message')}>
                  {(p) => (
                    <div
                      className={cx(
                        'flex flex-col overflow-hidden rounded-control border bg-inset transition-[border-color,box-shadow] duration-150',
                        'focus-within:border-accent-text focus-within:shadow-[0_0_0_3px_var(--fc-accent-soft)]',
                        fieldError('message')
                          ? 'border-danger'
                          : 'border-line-strong hover:border-text-3',
                      )}
                    >
                      <textarea
                        {...p}
                        ref={messageRef}
                        name="message"
                        rows={3}
                        value={page.message}
                        placeholder="Say what tips go towards"
                        className="min-h-[84px] w-full resize-y bg-transparent px-3 pt-2.5 pb-1 text-[15.5px] leading-relaxed text-text outline-none"
                        onChange={(e) => edit({ message: e.target.value })}
                      />
                      <div className="flex justify-end px-3 pb-2">
                        <span className="font-mono text-[12px] text-text-3 tabular-nums">
                          {tipTextLength(page.message)}/{TIP_LIMITS.messageMax}
                        </span>
                      </div>
                    </div>
                  )}
                </Field>

                {pageError && !serverField && <ErrorNote problem={pageError} />}

                {/* Said once when the link starts to change, not on every key typed into it. */}
                <span role="status" className="sr-only">
                  {live && handle !== saved.handle && !problems.handle
                    ? 'The link will change when you save.'
                    : ''}
                </span>
                {live && handle !== saved.handle && !problems.handle && (
                  <p className="rounded-control border border-warn/40 bg-warn-soft px-3 py-2 text-[14px] leading-snug text-text-2">
                    New link: {linkBase}
                    {handle}. The old link stops working, and your goal page and OBS goal link
                    change too.
                  </p>
                )}

                <div className="flex justify-end pt-1">
                  <span className="relative inline-flex">
                    {savedPageFlash && !dirty && !reduce && (
                      <span
                        aria-hidden="true"
                        className="fc-tip-save-pulse pointer-events-none absolute -inset-[3px] rounded-control border-2 border-[var(--fc-btn-primary)]"
                      />
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      busy={savingPage}
                      disabled={!dirty}
                      className="min-h-[44px]"
                      icon={
                        savedPageFlash && !dirty ? (
                          <Check size={16} weight="bold" aria-hidden="true" />
                        ) : undefined
                      }
                    >
                      {live
                        ? savedPageFlash && !dirty
                          ? 'Saved'
                          : 'Save changes'
                        : 'Create tip page'}
                    </Button>
                  </span>
                </div>
              </form>

              {live && saved.page_url && !cloud && (
                <div className="flex flex-col gap-2 border-t border-line pt-4">
                  <span className="text-[13.5px] font-semibold text-text-2">Chat command</span>
                  <div className="flex flex-wrap items-center gap-3 text-[14.5px] text-text-2">
                    <TipCommand url={saved.page_url} name={saved.display_name} />
                    <a
                      href={href({ name: 'alerts' })}
                      className="inline-flex min-h-[44px] items-center font-semibold text-accent-text hover:underline sm:min-h-8"
                    >
                      Style your tip alerts
                    </a>
                  </div>
                </div>
              )}

              {live && (
                <div className="border-t border-line pt-4">
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    className="-ml-3 min-h-[44px]"
                    onClick={() => setTakingDown(true)}
                  >
                    Take the tip page down
                  </Button>
                </div>
              )}
            </section>

            {/* Ways to pay panel */}
            <section
              id="tip-providers"
              aria-label="Ways to pay"
              className={cx(
                activePanel === 'pay' ? 'fc-tip-panel-active flex flex-col gap-4' : 'hidden',
              )}
            >
              {!live && <p className="text-[14.5px] text-text-2">Create your tip page first.</p>}
              {live && providersOn.length === 0 && (
                <p role="status" className="text-[14.5px] leading-snug text-text-2">
                  No way to pay is on yet. Turn one on to show the pay button.
                </p>
              )}
              <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface-1">
                {TIP_PROVIDER_KEYS.map((key) => (
                  <ProviderRow
                    key={key}
                    k={key}
                    saved={saved}
                    live={live}
                    open={open === key}
                    draft={drafts[key]}
                    onDraft={(d) => setDrafts((all) => ({ ...all, [key]: d }))}
                    onClearDraft={(sent) =>
                      setDrafts((all) => {
                        // Only what was sent: a newer draft typed during the save stays.
                        const now = all[key]
                        if (now && !sameDraft(now, sent)) return all
                        const { [key]: _gone, ...rest } = all
                        return rest
                      })
                    }
                    onToggle={() => setOpen(open === key ? null : key)}
                    onSaved={(r) => {
                      res.set(r)
                      setOpen(null)
                    }}
                  />
                ))}
              </ul>
              <Safety />
            </section>

            {/* Goal panel (Pro, !cloud only) */}
            {!cloud && brandState !== 'hidden' && (
              <section
                id="tip-goal"
                aria-label="Goal"
                className={cx(
                  activePanel === 'goal' ? 'fc-tip-panel-active flex flex-col gap-4' : 'hidden',
                )}
              >
                {brandState === 'locked' ? (
                  <p className="text-sm text-text-2" data-testid="pro-line">
                    {PRO_LINE}{' '}
                    <a
                      href={href({ name: 'settings', section: 'pro' })}
                      className="inline-flex min-h-[44px] items-center font-semibold text-accent-text underline-offset-2 hover:underline sm:min-h-0"
                    >
                      Settings › Pro
                    </a>
                  </p>
                ) : goalError ? (
                  <LoadError error={goalError} onRetry={() => setBrandTry((n) => n + 1)} />
                ) : goalLoaded && (settings.data || settings.error) ? (
                  <GoalPage
                    goal={goal}
                    hasPage={live}
                    defaultCurrency={settings.data?.currency || 'INR'}
                    onSaved={setGoal}
                  />
                ) : (
                  <Skeleton className="h-44" />
                )}
              </section>
            )}

            {/* Address panel (Pro, !cloud only) */}
            {!cloud && domainState !== 'hidden' && (
              <section
                id="tip-domain"
                aria-label="Your own address"
                className={cx(
                  activePanel === 'address' ? 'fc-tip-panel-active flex flex-col gap-4' : 'hidden',
                )}
              >
                {domainState === 'locked' ? (
                  <p className="text-sm text-text-2" data-testid="pro-line">
                    {PRO_LINE}{' '}
                    <a
                      href={href({ name: 'settings', section: 'pro' })}
                      className="inline-flex min-h-[44px] items-center font-semibold text-accent-text underline-offset-2 hover:underline sm:min-h-0"
                    >
                      Settings › Pro
                    </a>
                  </p>
                ) : domainError ? (
                  <LoadError error={domainError} onRetry={() => setDomainTry((n) => n + 1)} />
                ) : domainLoaded ? (
                  <OwnAddress domain={domain} hasPage={live} onChange={setDomain} />
                ) : (
                  <Skeleton className="h-44" />
                )}
              </section>
            )}

            {/* Menu panel (Pro `tip_menu`, !cloud only) */}
            {!cloud && !isMod && menuState !== 'hidden' && (
              <section
                id="tip-menu"
                aria-label="Menu"
                className={cx(
                  activePanel === 'menu' ? 'fc-tip-panel-active flex flex-col gap-4' : 'hidden',
                )}
              >
                {menuState === 'locked' ? (
                  <p className="text-sm text-text-2" data-testid="pro-line">
                    {PRO_LINE}{' '}
                    <a
                      href={href({ name: 'settings', section: 'pro' })}
                      className="inline-flex min-h-[44px] items-center font-semibold text-accent-text underline-offset-2 hover:underline sm:min-h-0"
                    >
                      Settings › Pro
                    </a>
                  </p>
                ) : (
                  <MenuPage
                    menu={menu}
                    loadVersion={menuLoadVersion}
                    loaded={menuLoaded}
                    error={menuError}
                    hasPage={live}
                    tips={saved}
                    defaultCurrency={settings.data?.currency ?? 'INR'}
                    readOnly={menuReadOnly}
                    onRetry={() => setMenuTry((n) => n + 1)}
                    onMenuChange={(next) => {
                      setMenu(next)
                      setPreviewMenu(next)
                    }}
                    onPreviewChange={setPreviewMenu}
                    onProRequired={() => {
                      setMenuProLocked(true)
                      setMenuLoaded(false)
                      setMenu(null)
                      setPreviewMenu(null)
                      setMenuError(null)
                      reloadPro()
                    }}
                  />
                )}
              </section>
            )}

            {/* Viewer Requests panel (works without Pro; !cloud & !mod & !limited only) */}
            {!cloud && !isMod && !limited && (requestsVisited || activePanel === 'requests') && (
              <section
                id="tip-requests"
                aria-label="Requests"
                className={cx(
                  activePanel === 'requests' ? 'fc-tip-panel-active flex flex-col gap-4' : 'hidden',
                )}
              >
                <RequestsPage
                  onHasAny={(any) => {
                    if (any) setHasAnyRequest(true)
                  }}
                />
              </section>
            )}

            {/* Creator Page panel (Pro `creator_page`, PC-only) */}
            {!cloud && remote === null && creatorState !== 'hidden' && (
              <section
                id="tip-creator"
                aria-label="Creator page"
                className={cx(
                  activePanel === 'creator' ? 'fc-tip-panel-active flex flex-col gap-4' : 'hidden',
                )}
              >
                {creatorState === 'locked' ? (
                  <p className="text-sm text-text-2" data-testid="pro-line">
                    {PRO_LINE}{' '}
                    <a
                      href={href({ name: 'settings', section: 'pro' })}
                      className="inline-flex min-h-[44px] items-center font-semibold text-accent-text underline-offset-2 hover:underline sm:min-h-0"
                    >
                      Settings › Pro
                    </a>
                  </p>
                ) : (
                  <CreatorPageEditor
                    page={creator}
                    loadVersion={creatorLoadVersion}
                    loaded={creatorLoaded}
                    error={creatorError}
                    hasPage={live}
                    onRetry={() => setCreatorTry((n) => n + 1)}
                    onChange={(next) => {
                      setCreator(next)
                      setPreviewCreator(next)
                    }}
                    onPreviewChange={setPreviewCreator}
                    onProRequired={() => {
                      setCreatorProLocked(true)
                      setCreatorLoaded(false)
                      setCreator(null)
                      setPreviewCreator(null)
                      setCreatorError(null)
                      reloadPro()
                    }}
                  />
                )}
              </section>
            )}
          </div>
        </aside>
      </div>

      <Dialog
        open={takingDown}
        onClose={() => setTakingDown(false)}
        size="sm"
        title="Take your tip page down?"
        description={`${saved.handle} stays yours for ${TIP_LIMITS.holdDays} days, so you can put the page back.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTakingDown(false)}>
              Cancel
            </Button>
            <Button variant="danger" busy={busyDown} onClick={() => void takeDown()}>
              Take it down
            </Button>
          </>
        }
      >
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14.5px] leading-snug text-text-2">
          <li>Your tip page link stops working.</li>
          <li>Your goal page and its OBS goal link stop too.</li>
          <li>
            {providersOn.length > 0
              ? `Delete the ${providersOn.join(' and ')} webhook yourself. It keeps sending payments to Ferrocast, which now refuses them.`
              : 'Your provider pages aren’t touched.'}
          </li>
        </ul>
      </Dialog>
    </div>
  )
}

function ErrorNote({ problem }: { problem: Problem }) {
  return (
    <div
      role="alert"
      className="flex gap-2.5 rounded-control border border-danger/30 bg-danger-soft px-3 py-2.5"
    >
      <Warning size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
      <div className="min-w-0 text-[14.5px] leading-snug">
        <p className="font-semibold text-text">{problem.message}</p>
        {problem.hint && <p className="mt-0.5 text-text-2">{problem.hint}</p>}
      </div>
    </div>
  )
}

function CopyButton({ text, label, what }: { text: string; label: string; what: string }) {
  const [copied, flash] = useFlash()
  const reduce = useReducedMotion()
  return (
    <Button
      size="sm"
      className="min-h-[44px] sm:min-h-8"
      aria-label={copied ? `${what} copied` : label}
      icon={
        <IconSwap
          swapped={copied}
          reduce={reduce}
          a={<CopySimple size={15} />}
          b={<Check size={15} weight="bold" />}
        />
      }
      onClick={() =>
        void copyText(text).then((ok) =>
          ok
            ? flash()
            : toast({
                tone: 'error',
                message: `Couldn’t copy the ${what.toLowerCase()}.`,
                hint: 'Select it and copy it by hand.',
              }),
        )
      }
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  )
}

const linkButton =
  'fc-press inline-flex min-h-[44px] sm:min-h-8 sm:h-8 shrink-0 items-center gap-1.5 rounded-control border border-line-strong bg-surface-3 px-3 text-[14px] font-semibold whitespace-nowrap text-text transition-[border-color,transform] duration-150 hover:border-text-3 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none'

/** What the `!tip` command says. */
export function tipCommandReply(name: string, url: string): string {
  const who = name.trim()
  return who ? `Tip ${who} here: ${url}` : `Tip here: ${url}`
}

/** One click to a `!tip` chat command with the tip link (the Bot's own commands). */
function TipCommand({ url, name }: { url: string; name: string }) {
  const client = useClient()
  const cmds = useResource((c) => c.commands())
  const [busy, setBusy] = useState(false)
  const adding = useRef(false)
  // Not known yet, or the list would not load: no blind Add (it could hit a second !tip).
  if (!cmds.data) return null
  // Command names are not case-sensitive in chat.
  const existing = cmds.data.find((c) =>
    [c.name, ...c.aliases].some((a) => a.toLowerCase() === '!tip'),
  )
  if (existing?.enabled)
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold text-text">
        <Check size={14} weight="bold" className="text-ok" aria-hidden="true" />
        !tip command is on
      </span>
    )
  if (existing)
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-text">
        !tip command is off.
        <a
          href={href({ name: 'bot' })}
          className="inline-flex min-h-[44px] items-center text-accent-text hover:underline sm:min-h-8"
        >
          Turn it on in Bot
        </a>
      </span>
    )
  const add = async () => {
    if (adding.current) return
    adding.current = true
    setBusy(true)
    try {
      const made = await client.createCommand({
        name: '!tip',
        aliases: [],
        response: tipCommandReply(name, url),
        roles: 'everyone',
        cooldown_s: 30,
        user_cooldown_s: 0,
        platforms: [],
        enabled: true,
      })
      cmds.set((p) => [...(p ?? []), made])
      toast({
        tone: 'ok',
        message: '!tip is on. Chat gets your tip link.',
        hint: 'Change the reply in Bot.',
      })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      adding.current = false
      setBusy(false)
    }
  }
  return (
    <Button size="sm" className="min-h-[44px] sm:min-h-8" busy={busy} onClick={() => void add()}>
      Add !tip command
    </Button>
  )
}

function ProviderRow({
  k,
  saved,
  live,
  open,
  draft,
  onDraft,
  onClearDraft,
  onToggle,
  onSaved,
}: {
  k: TipProviderKey
  saved: TipSettings
  live: boolean
  open: boolean
  draft: ProviderDraft | undefined
  onDraft: (d: ProviderDraft | undefined) => void
  onClearDraft: (sent: ProviderDraft) => void
  onToggle: () => void
  onSaved: (t: TipSettings) => void
}) {
  const g = GUIDES[k]
  const name = TIP_PROVIDER_NAMES[k]
  const state = saved[k]
  const reduce = useReducedMotion()
  const bodyId = useId()
  const rowRef = useRef<HTMLLIElement>(null)
  const on = state !== null
  useEffect(() => {
    // Bring a newly opened setup into view when it opens low on the screen.
    const el = rowRef.current
    if (!open || !el || el.getBoundingClientRect().top < window.innerHeight * 0.6) return
    el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  }, [open, reduce])
  const head = (
    <>
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-surface-2 text-text">
        <BrandIcon name={k} size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
          {name}
          {on && <span className="text-[13px] font-medium text-ok">On</span>}
          {state?.test_mode && <Badge tone="warn">Test mode</Badge>}
        </span>
        <span className="mt-0.5 block text-[13.5px] leading-snug text-text-2">{g.blurb}</span>
      </span>
    </>
  )
  return (
    <li
      ref={rowRef}
      className={cx(
        'scroll-mt-20 transition-colors duration-200',
        open && 'bg-surface-2',
        !live && 'opacity-60',
      )}
    >
      {live ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
        >
          {head}
          <span
            className={cx(
              'inline-flex shrink-0 items-center gap-1 text-[14.5px] font-semibold',
              on && !open ? 'text-text-2' : 'text-accent-text',
            )}
          >
            <span className="hidden sm:inline">{open ? 'Close' : on ? 'Edit' : 'Set up'}</span>
            <span className="sr-only sm:hidden">{open ? 'Close' : on ? 'Edit' : 'Set up'}</span>
            <CaretDown
              size={16}
              aria-hidden="true"
              className={cx(
                'transition-transform duration-200 ease-[var(--fc-ease-out)]',
                open && 'rotate-180',
              )}
            />
          </span>
        </button>
      ) : (
        <div className="flex items-center gap-3 px-4 py-3">{head}</div>
      )}
      <AnimatePresence initial={false}>
        {open && saved.webhooks && (
          <motion.div
            key="body"
            id={bodyId}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            // Closing removes the steps at once: a fade-out would leave an
            // empty gap for a moment and then snap the rows below up.
            exit={{ opacity: 0, transition: { duration: 0 } }}
            transition={{ duration: reduce ? 0 : 0.24, ease: EASE }}
          >
            <ProviderSetup
              k={k}
              saved={saved}
              webhook={saved.webhooks[k]}
              draft={draft}
              onDraft={onDraft}
              onClearDraft={onClearDraft}
              onSaved={onSaved}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

function Step({
  n,
  done,
  title,
  children,
  last,
}: {
  n: number
  done: boolean
  title: string
  children: ReactNode
  last?: boolean
}) {
  return (
    <li className="relative flex gap-3">
      {!last && (
        <span aria-hidden="true" className="absolute top-8 bottom-0 left-[13px] w-px bg-line" />
      )}
      <span
        aria-hidden="true"
        className={cx(
          'relative z-[1] inline-flex size-7 shrink-0 items-center justify-center rounded-full border text-[13.5px] font-bold transition-colors duration-200',
          done ? 'border-ok/50 bg-ok-soft text-ok' : 'border-line-strong bg-surface-1 text-text-2',
        )}
      >
        {done ? <Check size={13} weight="bold" /> : n}
      </span>
      <div className={cx('min-w-0 flex-1', !last && 'pb-5')}>
        <h3 className="pt-0.5 text-sm font-semibold text-text">
          {title}
          {done && <span className="sr-only"> (done)</span>}
        </h3>
        <div className="mt-2">{children}</div>
      </div>
    </li>
  )
}

function ProviderSetup({
  k,
  saved,
  webhook,
  draft,
  onDraft,
  onClearDraft,
  onSaved,
}: {
  k: TipProviderKey
  saved: TipSettings
  webhook: string
  draft: ProviderDraft | undefined
  onDraft: (d: ProviderDraft | undefined) => void
  onClearDraft: (sent: ProviderDraft) => void
  onSaved: (t: TipSettings) => void
}) {
  const client = useClient()
  const g = GUIDES[k]
  const name = TIP_PROVIDER_NAMES[k]
  const state = saved[k]
  const hasSecret = state?.has_secret ?? false
  const d = draft ?? providerDraftOf(saved, k)
  const [tried, setTried] = useState(false)
  const [error, setError] = useState<Problem | null>(null)
  const [busy, setBusy] = useState<'save' | 'off' | null>(null)
  const [confirmOff, setConfirmOff] = useState(false)
  const urlRef = useRef<HTMLInputElement>(null)
  const secretRef = useRef<HTMLInputElement>(null)
  const idRef = useRef<HTMLInputElement>(null)
  const advancedRef = useRef<HTMLDetailsElement>(null)
  const refs = { page_url: urlRef, secret: secretRef, page_id: idRef }

  const problems = providerProblems(k, d, hasSecret)
  const serverField = error ? providerFieldOf(error.message) : null
  const fieldError = (f: ProviderField) =>
    (tried ? problems[f] : undefined) ?? (error && serverField === f ? joined(error) : null)
  const showSecretInput = !hasSecret || d.replacing
  const linkOk = checkedTipPage(k, d.page_url) !== null
  const secretOk = showSecretInput ? d.secret.trim() !== '' && !problems.secret : hasSecret
  const supportsId = TIP_PAGE_ID_PROVIDERS.includes(k)
  const lastWayToPay = !!state && TIP_PROVIDER_KEYS.filter((x) => saved[x]).length === 1
  const dirty =
    !state ||
    d.page_url.trim() !== state.page_url ||
    d.page_id.trim() !== (state.page_id ?? '') ||
    d.test_mode !== state.test_mode ||
    (d.replacing && d.secret.trim() !== '')

  const set = (patch: Partial<ProviderDraft>) => {
    onDraft({ ...d, ...patch })
    setError(null)
  }
  const focus = (f: ProviderField) => {
    if (f === 'page_id' && advancedRef.current) advancedRef.current.open = true
    requestAnimationFrame(() => refs[f].current?.focus())
  }

  const save = async () => {
    setTried(true)
    setError(null)
    const first = (['page_url', 'secret', 'page_id'] as const).find((f) => problems[f])
    if (first) return focus(first)
    setBusy('save')
    try {
      const value: TipProviderInput = {
        page_url: d.page_url.trim(),
        page_id: supportsId && d.page_id.trim() ? d.page_id.trim() : null,
        test_mode: d.test_mode,
        secret: showSecretInput ? d.secret.trim() : '',
      }
      const r = await client.saveTips(body(saved, pageDraftOf(saved), { key: k, value }))
      toast({
        tone: 'ok',
        message: state ? `${name} saved.` : `${name} is on. Its button is on your tip page.`,
        hint: d.test_mode ? 'Test payments will alert like real tips.' : null,
      })
      onClearDraft(d)
      onSaved(r)
    } catch (e) {
      const p = describeError(e)
      setError(p)
      const f = providerFieldOf(p.message)
      if (f) focus(f)
    } finally {
      setBusy(null)
    }
  }

  const turnOff = async () => {
    setBusy('off')
    try {
      const r = await client.saveTips(body(saved, pageDraftOf(saved), { key: k, value: null }))
      setConfirmOff(false)
      toast({
        tone: 'ok',
        message: `${name} is off.`,
        hint: `You can also delete the webhook in ${name} now.`,
      })
      onClearDraft(d)
      onSaved(r)
    } catch (e) {
      const p = describeError(e)
      setConfirmOff(false)
      setError(p)
    } finally {
      setBusy(null)
    }
  }

  return (
    <form
      noValidate
      aria-label={`${name} setup`}
      className="border-t border-line px-3.5 pt-4 pb-3.5"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <ol className="flex flex-col">
        <Step n={1} done={linkOk} title="Paste your page link">
          <Field label={g.pageLabel} hint={g.pageHint} error={fieldError('page_url')}>
            {(p) => (
              <Input
                {...p}
                ref={urlRef}
                name="page_url"
                type="url"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={g.pagePlaceholder}
                value={d.page_url}
                onChange={(e) => set({ page_url: e.target.value })}
              />
            )}
          </Field>
          <a
            {...externalLink(g.createUrl)}
            className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-[14.5px] font-semibold text-accent-text hover:underline sm:min-h-0"
          >
            No page yet? {g.createLabel} <ArrowSquareOut size={13} aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          {g.fields && (
            <p className="mt-2.5 flex items-start gap-1.5 text-[14.5px] leading-snug text-text-2">
              <span>{g.fields}</span>
              <InfoTip label={`About the ${name} name and message fields`}>{g.fieldsTip}</InfoTip>
            </p>
          )}
        </Step>
        <Step n={2} done={hasSecret || secretOk} title={`Add this webhook in ${name}`}>
          <p className="text-[14.5px] leading-relaxed text-text-2">{g.webhookHow}</p>
          {g.events.length > 0 && (
            <ul aria-label="Events to tick" className="mt-2 flex flex-wrap gap-1.5">
              {g.events.map((e) => (
                <li
                  key={e}
                  translate="no"
                  className="max-w-full rounded-full border border-line bg-inset px-2 py-0.5 font-mono text-[13.5px] break-all text-text-2"
                >
                  {e}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-col gap-2.5 rounded-control border border-line-strong bg-inset p-3">
            <code
              translate="no"
              className="font-mono text-[14.5px] leading-relaxed break-all text-text"
            >
              {webhook}
            </code>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={webhook} label={`Copy ${name} webhook address`} what="Address" />
              <a {...externalLink(g.webhookUrl)} className={linkButton}>
                {g.webhookLabel} <ArrowSquareOut size={14} aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </div>
          </div>
        </Step>
        <Step n={3} done={secretOk} title={`Paste the ${g.secretLabel.toLowerCase()}`} last>
          {showSecretInput ? (
            <Field label={g.secretLabel} hint={g.secretHint} error={fieldError('secret')}>
              {(p) => (
                <div className="flex gap-2">
                  <Input
                    {...p}
                    ref={secretRef}
                    name="secret"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={g.secretPlaceholder}
                    value={d.secret}
                    onChange={(e) => set({ secret: e.target.value })}
                  />
                  {hasSecret && (
                    <Button variant="ghost" onClick={() => set({ replacing: false, secret: '' })}>
                      Keep saved
                    </Button>
                  )}
                </div>
              )}
            </Field>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-inset py-1.5 pr-1.5 pl-3">
                <span className="inline-flex items-center gap-2 text-[14.5px] font-semibold text-text">
                  <Lock size={14} aria-hidden="true" className="text-ok" />
                  {g.secretLabel} saved
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-h-[44px] sm:min-h-8"
                  onClick={() => {
                    set({ replacing: true })
                    requestAnimationFrame(() => secretRef.current?.focus())
                  }}
                >
                  Replace
                </Button>
              </div>
              {fieldError('secret') && (
                <p role="alert" className="text-[14px] font-medium text-danger">
                  {fieldError('secret')}
                </p>
              )}
            </div>
          )}
        </Step>
      </ol>

      <div className="mt-4 flex flex-col gap-2.5">
        <Switch
          checked={d.test_mode}
          onChange={(test_mode) => set({ test_mode })}
          label="Accept test payments"
          description={g.testHint}
        />
        {d.test_mode && (
          <p
            role="status"
            className="rounded-control border border-warn/50 bg-warn-soft px-3 py-2 text-[14.5px] leading-snug text-text-2"
          >
            Test mode is on. {name}’s test payments alert like real tips. Turn it off before you go
            live.
          </p>
        )}
      </div>

      {supportsId && (
        <details ref={advancedRef} className="group mt-4 rounded-control border border-line">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-control px-3 py-2.5 text-[14.5px] font-semibold text-text-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            More options
            <CaretDown
              size={14}
              aria-hidden="true"
              className="transition-transform duration-200 group-open:rotate-180"
            />
          </summary>
          <div className="flex flex-col gap-4 border-t border-line px-3 pt-3 pb-3.5">
            <Field
              label="Only payments from this link"
              optional
              error={fieldError('page_id')}
              hint={`Starts with plink_. Only payments through this ${name} link alert, not merch.`}
            >
              {(p) => (
                <Input
                  {...p}
                  ref={idRef}
                  name="page_id"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="plink_…"
                  value={d.page_id}
                  onChange={(e) => set({ page_id: e.target.value })}
                />
              )}
            </Field>
          </div>
        </details>
      )}

      {error && !serverField && (
        <div className="mt-4">
          <ErrorNote problem={error} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {state ? (
          <Button
            variant="danger-ghost"
            size="sm"
            className="min-h-[44px] sm:min-h-8"
            onClick={() => setConfirmOff(true)}
          >
            Turn off {name}
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="submit"
          variant="primary"
          busy={busy === 'save'}
          disabled={!dirty}
          className="min-h-[44px] sm:min-h-10"
        >
          {state ? 'Save changes' : `Turn on ${name}`}
        </Button>
      </div>

      <Dialog
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        size="sm"
        title={`Turn off ${name} tips?`}
        description={`The ${name} button leaves your page and its secret is deleted. Your ${name} page isn’t touched.${lastWayToPay ? ' It is your last way to pay, so your tip page will have no pay button.' : ''}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOff(false)}>
              Cancel
            </Button>
            <Button variant="danger" busy={busy === 'off'} onClick={() => void turnOff()}>
              Turn off
            </Button>
          </>
        }
      />
    </form>
  )
}

function previewCaption(brand: TipBrand | null, unsavedColours: boolean): string {
  const saved = brand?.applied === true
  const hasColours = saved && !!(brand.accent || brand.background || brand.text)
  const hasImages = saved && !!(brand.avatar_url || brand.banner_url)
  if (unsavedColours) return 'Preview with colours not saved yet. Save them to use them.'
  if (hasColours && hasImages) return 'Your public page, in your colours and images.'
  if (hasColours) return 'Your public page, in your colours.'
  if (hasImages) return 'Your public page, with your images.'
  return 'Your public page. No ads, trackers or branding.'
}

function wideAtStart(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(min-width: 901px)').matches
}

function Safety() {
  const items = [
    [EyeSlash, 'Your legal name stays off the page.'],
    [Lock, 'Ferrocast never sees card or bank details.'],
    [ShieldCheck, 'Every payment is checked before it shows.'],
  ] as const
  return (
    <ul className="mt-1 flex flex-col gap-2 px-1">
      {items.map(([Icon, text]) => (
        <li key={text} className="flex items-center gap-2 text-[13px] text-text-2">
          <Icon size={15} aria-hidden="true" className="shrink-0 text-icon" />
          {text}
        </li>
      ))}
    </ul>
  )
}
