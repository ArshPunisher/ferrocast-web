// Settings › Pro: what this install's Ferrocast Pro is, and the few things to do about it.
// The engine asks the relay; Razorpay (₹), Dodo Payments (US$) or Paddle (US$) takes payment
// on its own page, opened in the browser. Pro is marked calmly (never an upsell). Buying is
// three short steps (plan, where receipts go, a receipt to check) and then the app waits for
// the payment by itself. The way to pay follows the relay's advice and can be switched in one line.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  ArrowLeft,
  ArrowSquareOut,
  CaretDown,
  ChartLineUp,
  CheckCircle,
  CloudArrowUp,
  DeviceMobile,
  ChatCircleText,
  DiscordLogo,
  Robot,
  ShieldCheck,
  Waveform,
  YoutubeLogo,
  type Icon,
} from '@phosphor-icons/react'
import {
  ApiError,
  describeError,
  describeProError,
  formatProPrice,
  isSubscriptionId,
  proApi,
  resolveGatewayOffer,
  type CheckoutGateway,
  type ProCheckout,
  type ProCurrency,
  type ProManageLink,
  type ProPlan,
  type ProPricesResponse,
  type ProPricingSource,
  type ProPrices,
  type ProRedeem,
  type ProView,
} from '@ferrocast/api'
import { Badge, Button, Field, Input, Skeleton, cx, toast } from '@ferrocast/ui'
import { LoadError } from './Panel'
import {
  BillingError,
  GatewaySwitch,
  WaitingForPayment,
  billedNote,
  openBillingPage,
  GATEWAY_NAME,
} from './billing'
import { useAction, useClient, useResource } from '../lib/hooks'
import { externalLink } from '../lib/external'
import { href } from '../lib/router'
import { isTestGrant, publishPro, useProLiveAt } from '../lib/pro-status'
import { reloadAccount, useAccount, useAccountAt } from '../lib/account-status'
import { accountProOf, effectivePro } from '../lib/effective-pro'
import { internationalOn } from '../lib/international'
import { clearPending, loadGateway, loadPending, saveGateway, savePending } from '../lib/pay-prefs'

export function day(ms: number | null): string {
  if (!ms) return ''
  return new Date(ms).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** Pro given forever (Control Center): the relay sets its end to the last moment of 9999. */
export function isForever(end: number | null | undefined): boolean {
  return !!end && new Date(end).getUTCFullYear() >= 9999
}

export function pickFutureEnd(now: number, ...dates: (number | null | undefined)[]): number | null {
  for (const ms of dates) {
    if (ms && (ms > now || isForever(ms))) return ms
  }
  return null
}

export function futureDay(ms: number | null | undefined, now = Date.now()): string {
  if (!ms || ms <= now || isForever(ms)) return ''
  return day(ms)
}

/** The status in one plain sentence, plus a badge. */
export function proSummary(p: ProView): {
  badge: string
  tone: 'ok' | 'warn' | 'neutral'
  text: string
} {
  const plan = p.plan === 'yearly' ? 'yearly' : 'monthly'
  if (p.refunded) return { badge: 'Ended', tone: 'neutral', text: 'Refunded. Pro has ended.' }
  if (isTestGrant(p)) {
    if (!p.active) return { badge: 'Ended', tone: 'neutral', text: 'Your test Pro has ended.' }
    const end = p.access_until ?? p.current_end
    if (isForever(end))
      return {
        badge: 'Active',
        tone: 'ok',
        text: 'Test Pro is on and never ends. There’s nothing to pay or manage.',
      }
    const until = futureDay(end)
    return {
      badge: 'Active',
      tone: 'ok',
      text: until
        ? `Test Pro is on until ${until}. There’s nothing to pay or manage.`
        : 'Test Pro is on. There’s nothing to pay or manage.',
    }
  }
  if (p.status === 'past_due') {
    if (!p.active)
      return {
        badge: 'Payment due',
        tone: 'warn',
        text: 'Your renewal payment didn’t go through. Your grace period has ended, so Pro features are off. Update your payment method to get Pro back.',
      }
    const until = futureDay(p.access_until) || futureDay(p.current_end)
    return {
      badge: 'Payment due',
      tone: 'warn',
      text: until
        ? `Your renewal payment didn’t go through. Pro keeps working until ${until}. Update your payment method to keep it.`
        : 'Your renewal payment didn’t go through. Update your payment method to keep Pro.',
    }
  }
  if (p.active && p.cancel_at_period_end) {
    const until = futureDay(p.access_until) || futureDay(p.current_end)
    return {
      badge: 'Active',
      tone: 'ok',
      text: until
        ? `Pro (${plan}) is on until ${until}. It won’t renew.`
        : `Pro (${plan}) is on. It won’t renew.`,
    }
  }
  if (p.active && p.status === 'pending') {
    const until = futureDay(p.access_until) || futureDay(p.current_end)
    return {
      badge: 'Active',
      tone: 'warn',
      text: until
        ? `Your renewal payment is being retried. Pro stays on until ${until}.`
        : 'Your renewal payment is being retried.',
    }
  }
  if (p.active) {
    const renews = futureDay(p.current_end) || futureDay(p.access_until)
    return {
      badge: 'Active',
      tone: 'ok',
      text: renews ? `Pro (${plan}) is active. Renews on ${renews}.` : `Pro (${plan}) is active.`,
    }
  }
  switch (p.status) {
    case 'created':
      return { badge: 'Not paid yet', tone: 'neutral', text: 'Checkout isn’t finished yet.' }
    case 'authenticated':
      return {
        badge: 'Starting',
        tone: 'neutral',
        text: 'Payment set up. Pro starts with the first charge.',
      }
    case 'pending':
      return {
        badge: 'Pending',
        tone: 'warn',
        text: 'A renewal payment is still pending.',
      }
    case 'halted':
      return {
        badge: 'Paused',
        tone: 'warn',
        text: 'Every renewal attempt failed, so Pro is paused. Subscribe again to get it back.',
      }
    case 'paused':
      return {
        badge: 'Paused',
        tone: 'warn',
        text: 'Pro is paused, so its features are off until you resume it. Open Manage to resume.',
      }
    case 'cancelled':
    case 'completed':
    case 'expired':
      return { badge: 'Ended', tone: 'neutral', text: 'Your Pro subscription has ended.' }
    default:
      return p.sales_open
        ? {
            badge: 'Free',
            tone: 'neutral',
            text: 'You’re on the free app. Every feature you use today stays free.',
          }
        : { badge: 'Free', tone: 'neutral', text: p.launch_note }
  }
}

/**
 * Which way to pay and which prices to show. With selling in US$ switched off (see
 * `lib/international`) this is the ₹ price at the top of the answer and nothing else: no
 * switch, no gateway sent, the words from before Paddle.
 */
function resolve(src: ProPricingSource, selected?: CheckoutGateway | null) {
  if (internationalOn()) return resolveGatewayOffer(src, selected)
  return resolveGatewayOffer({ ...src, gateways: null, recommended_gateway: null }, null)
}

/** Whether this status can buy Pro now (on sale, and nothing running or starting). */
export function canBuyPro(p: ProView): boolean {
  return (
    p.sales_open &&
    !!resolve(p).prices &&
    !p.active &&
    !['authenticated', 'active', 'pending', 'past_due', 'paused'].includes(p.status)
  )
}

/** Manage opens the gateway's billing page for a subscription; a test grant has none. */
export function canManagePro(p: ProView): boolean {
  return !!p.subscription_id && !isTestGrant(p)
}

/** Restore is offered until a real subscription is on this install. */
function canRestore(p: ProView): boolean {
  return !p.active && (!p.subscription_id || isTestGrant(p))
}

/** Prices in words for the plan cards and the receipt (paise or cents in, ₹ or US$ out). */
export function planCopy(prices: ProPrices, plan: ProPlan) {
  const cur = prices.currency
  if (plan === 'monthly')
    return {
      name: 'Monthly',
      price: formatProPrice(prices.monthly, cur),
      per: 'a month',
      sub: 'Cancel any time',
      save: null as string | null,
    }
  const saved = prices.monthly * 12 - prices.yearly
  // ₹: whole rupees ("About ₹333 a month", ₹3,999 / 12 = ₹333.25). US$: to the cent.
  const perMonth =
    cur === 'INR' ? Math.round(prices.yearly / 12 / 100) * 100 : Math.round(prices.yearly / 12)
  return {
    name: 'Yearly',
    price: formatProPrice(prices.yearly, cur),
    per: 'a year',
    sub: `About ${formatProPrice(perMonth, cur)} a month`,
    save: saved > 0 ? `Save ${formatProPrice(saved, cur)}` : null,
  }
}

/** When a plan bought today renews. */
export function renewsOn(plan: ProPlan, from = new Date()): string {
  // From the 1st, so 31 Jan doesn't spill into March; then the same day, or the month's last.
  const d = new Date(from)
  const dom = d.getDate()
  d.setDate(1)
  if (plan === 'yearly') d.setFullYear(d.getFullYear() + 1)
  else d.setMonth(d.getMonth() + 1)
  d.setDate(Math.min(dom, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  return day(d.getTime())
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
/** The email step's own check, before anything is sent. */
export function emailProblem(v: string): string | null {
  if (!v.trim()) return 'Add an email so we can send your receipt.'
  return EMAIL.test(v.trim())
    ? null
    : 'That email looks incomplete. Check the @ and the part after it.'
}

/** What Pro adds, newest first (1.4: YouTube from the cloud, smart features, a year of insights). */
export const FEATURES: { icon: Icon; title: string; text: string }[] = [
  {
    icon: YoutubeLogo,
    title: 'YouTube from the cloud',
    text: 'Chat and your bot keep running on YouTube with your PC off, or with no PC.',
  },
  {
    icon: ShieldCheck,
    title: 'Smart moderation',
    text: 'A second look at doubtful chat, Hinglish too. You decide, with one-click undo.',
  },
  {
    icon: ChatCircleText,
    title: 'Smart replies and a written recap',
    text: 'Answers questions from facts you approve, and sums up each stream.',
  },
  {
    icon: ChartLineUp,
    title: 'A year of insights',
    text: 'Charts per stream, best times, top supporters, CSV. Free accounts keep 30 days.',
  },
  { icon: Robot, title: '24/7 cloud bot', text: 'Commands and timers answer when your PC is off.' },
  {
    icon: DeviceMobile,
    title: 'Dashboard from anywhere',
    text: 'Your phone, and invites for your mods.',
  },
  {
    icon: Waveform,
    title: 'Ferrocast voices',
    text: 'Natural Hindi and English TTS, 20,000 characters a month.',
  },
  {
    icon: CloudArrowUp,
    title: 'Cloud backups',
    text: 'Locked on your PC before upload. We can’t read them.',
  },
  { icon: DiscordLogo, title: 'Discord bot', text: 'Go-live posts and roles for supporters.' },
  {
    icon: ChartLineUp,
    title: 'Weekly email and tip page extras',
    text: 'Your week in one email, tip branding, a goal and your own address.',
  },
]

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      {...externalLink(href)}
      className="fc-press inline-flex h-10 items-center gap-1.5 self-start rounded-control border border-line-strong bg-surface-3 px-3.5 text-[14.5px] font-semibold text-text"
    >
      {children} <ArrowSquareOut size={15} aria-hidden />
    </a>
  )
}

/** The unpaid checkout kept from an earlier visit, as the screen holds it. */
export function resumedCheckout(): ProCheckout | null {
  const p = loadPending()
  if (!p) return null
  return {
    checkout_url: p.checkout_url,
    subscription_id: null,
    plan: p.plan,
    amount: 0,
    currency: p.gateway === 'dodo' || p.gateway === 'paddle' ? 'USD' : 'INR',
    ...(p.gateway ? { gateway: p.gateway } : {}),
  }
}

/** The way to pay the streamer picked (kept for next time), and how to pick one. */
export function useGatewayChoice(): [CheckoutGateway | null, (to: CheckoutGateway) => void] {
  const [selected, setSelected] = useState<CheckoutGateway | null>(() => loadGateway())
  return [
    selected,
    (to) => {
      saveGateway(to)
      setSelected(to)
    },
  ]
}

export function ProSettings() {
  const client = useClient()
  const pro = proApi(client)
  const res = useResource(() => pro.status())
  const proLiveAt = useProLiveAt()
  const account = useAccount()
  const accountAt = useAccountAt()
  const [email, setEmail] = useState('')
  const [discount, setDiscount] = useState<Discount | null>(null)
  // The streamer's own pick between ₹ and US$ (kept for next time); until then the relay's advice.
  const [selected, pickGateway] = useGatewayChoice()
  const [waiting, setWaiting] = useState(false)

  // Every fresh answer reaches the rest of the app (the sidebar, Home, the unlock).
  useEffect(() => {
    if (res.data) publishPro(res.data)
  }, [res.data])

  const p = effectivePro(res.data ?? null, accountProOf(account), { proLiveAt, accountAt })

  // Paid (here or elsewhere): there is nothing left to wait for.
  useEffect(() => {
    if (p?.active) clearPending()
  }, [p?.active])

  if (res.error) return <LoadError error={res.error} onRetry={res.reload} />
  if (!p) return <Skeleton className="h-28" />
  const applyLive = (v: ProView) => {
    publishPro(v, { live: true })
    res.set(v)
    void reloadAccount(true, true)
  }
  const buy = canBuyPro(p)
  const o = offer(p, discount, selected)

  return (
    <div className="flex flex-col gap-5" data-testid="pro-card">
      {/* Shown even on the free app, so Check again can pick up Pro granted or bought
          elsewhere; only the checkout's own waiting screen (with its Check again) hides it. */}
      {!(waiting && p.status === 'none' && !p.stale && !p.warning) && (
        <StatusCard p={p} onView={applyLive} email={email} />
      )}
      {buy && o.prices.monthly > 0 && (
        <Checkout
          {...o}
          onSwitch={pickGateway}
          email={email}
          setEmail={setEmail}
          onView={applyLive}
          onWaiting={setWaiting}
        />
      )}
      {!p.active && !(buy && o.gateway === 'dodo') && (
        <CodeField
          discount={discount}
          onDiscount={setDiscount}
          onView={applyLive}
          canBuy={buy}
          source={p}
        />
      )}
      {canRestore(p) && <Restore onView={applyLive} />}
    </div>
  )
}

/** Where Pro stands, with Check again and Manage. Pro on reads as a small finish line. */
function StatusCard({
  p,
  onView,
  email,
}: {
  p: ProView
  onView: (v: ProView) => void
  email: string
}) {
  const pro = proApi(useClient())
  const { run, busy } = useAction()
  const [link, setLink] = useState<ProManageLink | null>(null)
  const s = proSummary(p)
  const pastDue = p.status === 'past_due'
  // Update payment method opens the card page when Paddle gave one, else the portal.
  const open = (l: ProManageLink, want: 'update' | 'overview') => {
    const target = want === 'update' ? (l.urls?.update_payment_method ?? l.url) : l.url
    return openBillingPage(target)
  }
  const manage = (want: 'update' | 'overview') =>
    void run('manage', () => pro.manage(), { describe: describeProError }).then((r) => {
      if (!r) return
      if (r.emailed)
        return toast({
          tone: 'ok',
          message: 'We emailed a billing link to the address you paid with.',
        })
      const url = open(r, want)
      if (!url)
        return toast({
          tone: 'error',
          message: 'Couldn’t open a secure billing page.',
          hint: 'Press Check again and try once more. If it keeps happening, tell support.',
        })
      setLink({ ...r, url })
    })
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface-2 p-3.5 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {p.active && (
            <h3 className="flex items-center gap-2 font-display text-[19px] font-extrabold tracking-tight text-text">
              <CheckCircle size={22} weight="fill" className="text-ok" aria-hidden />
              Pro is on
            </h3>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={s.tone}>{s.badge}</Badge>
          </div>
          <p
            className="text-sm text-text-2"
            data-testid="pro-summary"
            role={pastDue ? 'status' : undefined}
          >
            {s.text}
            {p.active && email.trim() && (
              <>
                {' '}
                Receipts go to <b className="font-semibold text-text">{email.trim()}</b>.
              </>
            )}
          </p>
          {p.stale && (
            <p role="status" className="text-[14.5px] font-medium text-warn">
              {p.checked_at
                ? `Couldn’t reach the relay. Last check: ${day(p.checked_at)}. Pro works offline for ${p.offline_grace_days} days.`
                : 'Couldn’t reach the relay to check Pro. Everything else works.'}
            </p>
          )}
          {!p.stale && p.warning && <p className="text-[14.5px] text-text-2">{p.warning}</p>}
          {p.active && p.features.cloud_bot && (
            <a
              href={href({ name: 'bot' })}
              className="fc-press mt-1.5 inline-flex h-8 items-center self-start rounded-control border border-line-strong bg-surface-3 px-3 text-[14.5px] font-semibold text-text hover:border-text-3"
            >
              Set up the cloud bot
            </a>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {pastDue && canManagePro(p) && (
            <Button
              size="sm"
              variant="primary"
              busy={busy === 'manage'}
              onClick={() => manage('update')}
            >
              Update payment method
            </Button>
          )}
          <Button
            size="sm"
            busy={busy === 'refresh'}
            onClick={() =>
              void run('refresh', () => pro.refresh(), { describe: describeProError }).then(
                (v) => v && onView(v),
              )
            }
          >
            Check again
          </Button>
          {canManagePro(p) && (
            <Button size="sm" busy={busy === 'manage'} onClick={() => manage('overview')}>
              Manage
            </Button>
          )}
        </div>
      </div>
      {link && (
        <div className="flex flex-col gap-2">
          <ExternalLink href={link.url}>Open the manage page</ExternalLink>
          <p className="text-[14.5px] text-text-2" data-testid="manage-note">
            {link.gateway === 'dodo' || link.gateway === 'paddle'
              ? 'Update your card or download invoices in the billing portal.'
              : link.expires_at
                ? 'See your plan or stop renewing. The link works for 30 minutes.'
                : 'See your plan, update your card or stop renewing.'}
          </p>
        </div>
      )}
    </div>
  )
}

const STEPS = ['Plan', 'Receipts', 'Review'] as const

function Checkout({
  prices,
  was,
  note,
  code,
  currency,
  gateway,
  alternate,
  onSwitch,
  email,
  setEmail,
  onView,
  onWaiting,
}: Offer & {
  onSwitch: (to: CheckoutGateway) => void
  email: string
  setEmail: (v: string) => void
  onView: (v: ProView) => void
  /** Whether the "Finish paying in your browser" screen is up. */
  onWaiting: (waiting: boolean) => void
}) {
  const pro = proApi(useClient())
  const reduce = useReducedMotion()
  const [step, setStep] = useState(0)
  const [plan, setPlan] = useState<ProPlan>('yearly')
  const [emailErr, setEmailErr] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  const payingRef = useRef(false)
  // A checkout opened before and not paid yet (a reload, a closed tab) comes back as waiting.
  const [checkout, setCheckout] = useState<ProCheckout | null>(() => resumedCheckout())
  const [payError, setPayError] = useState<unknown>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)

  useEffect(() => {
    onWaiting(!!checkout)
    return () => onWaiting(false)
  }, [checkout, onWaiting])

  // Focus lands on each new step's heading (not on first load).
  useEffect(() => {
    if (moved.current) heading.current?.focus()
  }, [step, checkout])
  const go = (n: number) => {
    moved.current = true
    setStep(n)
  }

  const pay = async () => {
    if (payingRef.current) return
    payingRef.current = true
    setPaying(true)
    setPayError(null)
    try {
      // `gateway` is left out for an older relay, which then uses Razorpay as it always did.
      const r = await pro.checkout(plan, email.trim(), code ?? undefined, gateway ?? undefined)
      // Only a secure page is opened; anything else never leaves the receipt.
      const url = openBillingPage(r.checkout_url)
      if (!url) throw new ApiError(502, 'unsafe_billing_link', 'Unsafe billing page.')
      setCheckout({ ...r, checkout_url: url })
      savePending({ checkout_url: url, plan, gateway: r.gateway ?? gateway })
      moved.current = true
    } catch (e) {
      if (e instanceof ApiError && e.code === 'invalid_email') {
        const d = describeError(e)
        setEmailErr(d.hint ? `${d.message} ${d.hint}` : d.message)
        go(1)
      } else setPayError(e)
      // Already Pro (another tab, another PC): show it.
      if (e instanceof ApiError && e.code === 'already_pro')
        void pro
          .refresh()
          .then(onView)
          .catch(() => undefined)
    } finally {
      payingRef.current = false
      setPaying(false)
    }
  }

  // Paid? Razorpay shows a started subscription (authenticated, pending) before Pro is
  // active; Dodo and Paddle make none until it is paid. Both end as `active`.
  const check = async () => {
    const v = await pro.refresh()
    const paid = v.active || ['authenticated', 'active', 'pending'].includes(v.status)
    if (paid) {
      clearPending()
      onView(v)
    }
    return paid
  }

  const c = planCopy(prices, plan)
  const enter = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
    : { initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 } }
  const progress = checkout ? 3 : step + 1

  return (
    <section aria-labelledby="pro-get" className="flex max-w-[640px] flex-col">
      <div className="flex items-center justify-between gap-3">
        <h3
          id="pro-get"
          className="font-display text-[18px] font-extrabold tracking-tight text-text"
        >
          Get Pro
        </h3>
        <span className="font-mono text-[13.5px] text-text-3" aria-live="polite">
          {checkout ? 'Waiting for payment' : `Step ${step + 1} of 3`}
        </span>
      </div>
      <div className="mt-3.5 grid grid-cols-3 gap-1.5" aria-hidden="true">
        {STEPS.map((s, i) => (
          <i key={s} className="relative h-[3px] overflow-hidden rounded-full bg-line">
            <span
              className="absolute inset-0 origin-left bg-accent transition-transform duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{ transform: `scaleX(${i < progress ? 1 : 0})` }}
            />
          </i>
        ))}
      </div>
      <div
        className="mt-1.5 grid grid-cols-3 gap-1.5 font-mono text-[12.5px] text-text-3"
        aria-hidden="true"
      >
        {STEPS.map((s, i) => (
          <span key={s} className={i < progress ? 'text-text' : ''}>
            {s}
          </span>
        ))}
      </div>

      <motion.div
        key={checkout ? 'wait' : step}
        {...enter}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="mt-5 flex min-h-[220px] flex-col gap-4"
      >
        {checkout ? (
          <WaitingForPayment
            checkoutUrl={checkout.checkout_url}
            heading={heading}
            check={check}
            onBack={() => {
              clearPending()
              setCheckout(null)
              go(0)
            }}
          />
        ) : step === 0 ? (
          <>
            <div>
              <h4
                ref={heading}
                tabIndex={-1}
                className="flex flex-wrap items-center gap-2.5 font-display text-[20px] leading-tight font-bold tracking-tight text-text outline-none"
              >
                Pro adds the always-on parts <Badge>Free plan</Badge>
              </h4>
              <p className="mt-1 max-w-[52ch] text-[15.5px] text-text-2">
                Everything you use today stays free. Pro adds YouTube from the cloud, smart
                moderation and replies, and a year of insights.
              </p>
            </div>
            {note && (
              <p className="text-[15px] font-semibold text-molten-text" data-testid="pro-offer">
                {note}
              </p>
            )}
            <PlanCards prices={prices} was={was} plan={plan} setPlan={setPlan} />
            <GatewaySwitch alternate={alternate} onSwitch={onSwitch} />
            <ul className="grid grid-cols-1 gap-x-5 gap-y-2.5 border-y border-line py-4 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <li key={f.title} className="grid grid-cols-[20px_1fr] items-start gap-2.5">
                  <f.icon size={18} className="mt-0.5 text-accent-text" aria-hidden />
                  <span className="text-[15.5px] text-text-2">
                    <b className="block font-semibold text-text">{f.title}</b>
                    {f.text}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end">
              <Button variant="primary" className="max-[480px]:flex-1" onClick={() => go(1)}>
                Continue
              </Button>
            </div>
          </>
        ) : step === 1 ? (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              const m = emailProblem(email)
              setEmailErr(m)
              if (!m) go(2)
            }}
          >
            <h4
              ref={heading}
              tabIndex={-1}
              className="font-display text-[22px] leading-tight font-bold tracking-tight text-text outline-none"
            >
              Where should receipts go?
            </h4>
            <Field
              label="Email"
              hint="We send receipts here. You also use it to move Pro to another PC."
              error={emailErr}
            >
              {(f) => (
                <Input
                  {...f}
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (emailErr) setEmailErr(emailProblem(e.target.value))
                  }}
                />
              )}
            </Field>
            <StepNav onBack={() => go(0)}>
              <Button type="submit" variant="primary" className="max-[480px]:flex-1">
                Review
              </Button>
            </StepNav>
          </form>
        ) : (
          <>
            <h4
              ref={heading}
              tabIndex={-1}
              className="font-display text-[22px] leading-tight font-bold tracking-tight text-text outline-none"
            >
              Check and pay
            </h4>
            <dl
              className="grid gap-2 rounded-[12px] border border-dashed border-line-strong px-4 py-3.5 text-[15.5px]"
              data-testid="pro-receipt"
            >
              <Row
                k={`Ferrocast Pro, ${plan}`}
                v={
                  <span className="font-mono">
                    {was[plan] && (
                      <s className="mr-2 text-text-3">
                        <span className="sr-only">was </span>
                        {formatProPrice(was[plan], currency)}
                      </s>
                    )}
                    {c.price}
                  </span>
                }
              />
              <Row k="Renews" v={renewsOn(plan)} />
              <Row
                k="Receipts to"
                v={<span className="text-right [overflow-wrap:anywhere]">{email.trim()}</span>}
              />
              <div className="flex justify-between gap-3 border-t border-line pt-2 font-bold text-text">
                <dt>Today</dt>
                <dd className="font-mono">{c.price}</dd>
              </div>
            </dl>
            <p className="text-[14px] text-text-3" data-testid="pro-billed">
              {billedNote(gateway)}
            </p>
            <GatewaySwitch alternate={alternate} onSwitch={onSwitch} />
            {payError != null && (
              <BillingError
                error={payError}
                alternate={alternate}
                onRetry={() => void pay()}
                onSwitch={(to) => {
                  setPayError(null)
                  onSwitch(to)
                }}
              />
            )}
            <StepNav onBack={() => go(1)}>
              <Button
                variant="primary"
                size="lg"
                busy={paying}
                className="max-[480px]:flex-1"
                onClick={() => void pay()}
              >
                {paying
                  ? `Opening ${GATEWAY_NAME[gateway ?? 'razorpay']}…`
                  : `Pay ${c.price} on ${GATEWAY_NAME[gateway ?? 'razorpay']}`}
                {!paying && <ArrowSquareOut size={17} aria-hidden />}
              </Button>
            </StepNav>
          </>
        )}
      </motion.div>
    </section>
  )
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-2">{k}</dt>
      <dd className="text-text">{v}</dd>
    </div>
  )
}

function StepNav({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <Button variant="ghost" icon={<ArrowLeft size={16} aria-hidden />} onClick={onBack}>
        Back
      </Button>
      {children}
    </div>
  )
}

/** Two plan cards as one radio group: arrow keys move, the price never hides. */
function PlanCards({
  prices,
  was,
  plan,
  setPlan,
}: {
  prices: ProPrices
  was: Partial<Record<ProPlan, number>>
  plan: ProPlan
  setPlan: (p: ProPlan) => void
}) {
  const refs = useRef<Record<ProPlan, HTMLButtonElement | null>>({ monthly: null, yearly: null })
  const onKey = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const next: ProPlan = plan === 'yearly' ? 'monthly' : 'yearly'
    setPlan(next)
    refs.current[next]?.focus()
  }
  return (
    <div
      role="radiogroup"
      aria-label="Pro plan"
      onKeyDown={onKey}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
    >
      {(['monthly', 'yearly'] as const).map((k) => {
        const c = planCopy(prices, k)
        const on = plan === k
        return (
          <button
            key={k}
            ref={(el) => {
              refs.current[k] = el
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => setPlan(k)}
            className={cx(
              'fc-press grid gap-0.5 rounded-[12px] border px-4 py-3.5 text-left',
              'transition-[border-color,background-color,box-shadow] duration-150',
              'focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
              on
                ? 'border-accent-text bg-accent-soft shadow-[inset_0_0_0_1px_var(--fc-accent-text)]'
                : 'border-line-strong bg-surface-2 hover:border-text-3',
            )}
          >
            <span className="flex items-center justify-between gap-2 text-[14.5px] font-semibold text-text-2">
              {c.name}
              {c.save ? (
                <Badge className="border-line-strong text-molten-text">{c.save}</Badge>
              ) : (
                <span
                  aria-hidden="true"
                  className={cx(
                    'grid size-[18px] place-items-center rounded-full border-[1.5px]',
                    on ? 'border-accent-text' : 'border-line-strong',
                  )}
                >
                  {on && <span className="size-2 rounded-full bg-accent-text" />}
                </span>
              )}
            </span>
            <span className="font-display text-[24px] leading-tight font-bold tracking-tight text-text">
              {was[k] && (
                <s className="mr-1.5 font-sans text-[17px] font-medium tracking-normal text-text-3">
                  <span className="sr-only">was </span>
                  {formatProPrice(was[k], prices.currency)}
                </s>
              )}
              {c.price}{' '}
              <small className="font-sans text-[15px] font-medium tracking-normal text-text-3">
                {c.per}
              </small>
            </span>
            <span className="text-[14px] text-text-3">{c.sub}</span>
          </button>
        )
      })}
    </div>
  )
}

/** A discount code the relay accepted, waiting for checkout. */
export type Discount = Extract<ProRedeem, { kind: 'discount' }>

/** What the plan cards show: today's prices, the old ones struck through, and why. */
export interface Offer {
  prices: ProPrices
  was: Partial<Record<ProPlan, number>>
  note: string | null
  /** The discount code to send: only one that really lowers a price in this currency. */
  code: string | null
  currency: ProCurrency
  /** What to send as `gateway`; null for an older relay (then the checkout is Razorpay). */
  gateway: CheckoutGateway | null
  /** The other way to pay, when both are on (the one calm switch). */
  alternate: CheckoutGateway | null
}

/**
 * Prices with the live sale, or a discount code when that's lower, in the currency of the
 * way to pay that is picked (`selected`, else the relay's advice). A code that has no price
 * in that currency is not applied, and the note says so.
 */
export function offer(
  src: ProPricingSource | ProPricesResponse,
  d: Discount | null,
  selected?: CheckoutGateway | null,
): Offer {
  const r = resolve(src, selected)
  const prices: ProPrices = r.prices ?? { currency: r.currency, monthly: 0, yearly: 0 }
  const sale = r.sale
  const until = sale?.ends_at ? ` Ends ${day(sale.ends_at)}.` : ''
  const base: Offer = {
    prices,
    was: sale?.was ?? {},
    note: sale ? `${sale.headline}.${until}` : null,
    code: null,
    currency: r.currency,
    gateway: r.gateway,
    alternate: r.alternate,
  }
  if (!d || r.gateway === 'dodo') return base
  // The relay's per-currency prices; INR is also the top level of the answer.
  const codePrices =
    d.by_currency?.[r.currency]?.prices ?? (r.currency === 'INR' ? d.prices : undefined)
  if (!codePrices)
    return {
      ...base,
      note: `Code ${d.code} doesn’t work for ${r.currency === 'USD' ? 'US$' : '₹'} prices.`,
    }
  const out: Offer = { ...base, prices: { ...prices }, was: { ...base.was }, code: d.code }
  let better = false
  for (const k of ['monthly', 'yearly'] as const) {
    const q = codePrices[k]
    if (q?.code_applies && q.amount < out.prices[k]) {
      out.prices[k] = q.amount
      out.was[k] = q.list
      better = true
    }
  }
  if (better) out.note = `Code ${d.code}: ${d.percent_off}% off.`
  else out.code = null
  return out
}

function selectableCurrencies(src: ProPricingSource): ProCurrency[] {
  if (!internationalOn() || !src.gateways) return src.prices ? ['INR'] : []
  const out: ProCurrency[] = []
  for (const gw of ['razorpay', 'paddle'] as const) {
    const g = src.gateways[gw]
    if (g?.available && g.prices) out.push(g.currency)
  }
  return out
}

/** True when `d` lowers at least one plan price in a currency the streamer can pick here. */
export function discountApplies(d: Discount, src: ProPricingSource): boolean {
  return selectableCurrencies(src).some((cur) => {
    const prices = d.by_currency?.[cur]?.prices ?? (cur === 'INR' ? d.prices : undefined)
    return !!prices && Object.values(prices).some((q) => q.code_applies)
  })
}

/** "Have a code?": a free-Pro code turns Pro on; a discount code lowers the prices above. */
function CodeField({
  discount,
  onDiscount,
  onView,
  canBuy,
  source,
}: {
  discount: Discount | null
  onDiscount: (d: Discount | null) => void
  onView: (v: ProView) => void
  canBuy: boolean
  source: ProPricingSource
}) {
  const pro = proApi(useClient())
  const [code, setCode] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const c = code.trim()
    if (!c) {
      setErr('Type the code first.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const r = await pro.redeem(c)
      if (r.kind === 'grant') {
        onView(r.status)
        setCode('')
        toast({ tone: 'ok', message: `Pro is on until ${day(r.redeemed.until)}.` })
      } else if (!canBuy) {
        setErr('That code is a discount. It works once Pro is on sale.')
      } else if (!discountApplies(r, source)) {
        setErr('Today’s price is already lower than this code, so you don’t need it.')
      } else {
        onDiscount(r)
        setCode('')
        toast({ tone: 'ok', message: `Code ${r.code} applied to the prices above.` })
      }
    } catch (e) {
      const d = describeError(e)
      setErr(d.hint ? `${d.message} ${d.hint}` : d.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="group max-w-[640px] border-t border-line pt-4" open={!!discount}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-text [&::-webkit-details-marker]:hidden">
        Have a code?
        <CaretDown
          size={14}
          aria-hidden
          className="text-text-3 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      {discount ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-text-2">
          <span>
            <b className="font-mono text-text">{discount.code}</b> is applied:{' '}
            {discount.percent_off}% off
            {discount.applies_period ? ` the ${discount.applies_period} plan` : ''}.
          </span>
          <Button variant="ghost" onClick={() => onDiscount(null)}>
            Remove
          </Button>
        </div>
      ) : (
        <form
          noValidate
          className="mt-3 flex max-w-md flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Field label="Code" hint="Free Pro or a discount, from Ferrocast." error={err}>
            {(f) => (
              <Input
                {...f}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="characters"
                maxLength={32}
                className="font-mono uppercase"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                  if (err) setErr(null)
                }}
              />
            )}
          </Field>
          <Button type="submit" className="self-start" busy={busy}>
            Apply code
          </Button>
        </form>
      )}
    </details>
  )
}

function Restore({ onView }: { onView: (v: ProView) => void }) {
  const pro = proApi(useClient())
  const { run, busy } = useAction()
  const [restoreId, setRestoreId] = useState('')
  const [restoreEmail, setRestoreEmail] = useState('')
  const [idErr, setIdErr] = useState<string | null>(null)
  return (
    <details className="group max-w-[640px] border-t border-line pt-4">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-text [&::-webkit-details-marker]:hidden">
        Already have Pro? Move it to this PC
        <CaretDown
          size={14}
          aria-hidden
          className="text-text-3 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <form
        className="mt-3 flex max-w-md flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!isSubscriptionId(restoreId)) {
            setIdErr(
              'That doesn’t look like a subscription id. Paste the whole id that starts with sub_.',
            )
            return
          }
          setIdErr(null)
          void run('restore', () => pro.restore(restoreId.trim(), restoreEmail.trim()), {
            success: (v) =>
              v.active ? 'Pro is on for this PC.' : 'Found it, but it isn’t active right now.',
            describe: (err) => describeProError(err, { restore: true }),
          }).then((v) => v && onView(v))
        }}
      >
        <p className="text-sm text-text-2">
          Pro follows your subscription, not your PC. Enter the subscription id (starts with sub_)
          and email from your receipt.
        </p>
        <Field
          label="Subscription id"
          hint="Starts with sub_. It’s in the payment emails about Pro."
          error={idErr}
        >
          {(f) => (
            <Input
              {...f}
              required
              spellCheck={false}
              autoComplete="off"
              className="font-mono"
              placeholder="sub_"
              value={restoreId}
              onChange={(e) => {
                setRestoreId(e.target.value)
                if (idErr) setIdErr(null)
              }}
            />
          )}
        </Field>
        <Field label="Email you used at checkout">
          {(f) => (
            <Input
              {...f}
              type="email"
              autoComplete="email"
              required
              value={restoreEmail}
              onChange={(e) => setRestoreEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" className="self-start" busy={busy === 'restore'}>
          Move Pro here
        </Button>
      </form>
    </details>
  )
}
