// The Ferrocast account, in the app and on the web dashboard (design board
// 2026-10-21-accounts: option C's page in one column, without its section menu). A header
// plate (metal for Pro), Plan and billing, receipts, devices with sign-out, a code, sign out.

import { useCallback, useEffect, useState } from 'react'
import {
  Browser,
  CreditCard,
  Desktop,
  DeviceMobile,
  EnvelopeSimple,
  GoogleLogo,
  Receipt,
  SignIn,
  SignOut,
  Sparkle,
  SpinnerGap,
  ArrowSquareOut,
} from '@phosphor-icons/react'
import {
  ApiError,
  accountIsPro,
  accountName,
  describeError,
  proApi,
  relativeTime,
  type AccountSession,
  type AccountView,
  type ProGateway,
  type ProManageLink,
} from '@ferrocast/api'
import { Button, Dialog, LogoMark, Skeleton, toast } from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import { useClient } from '../lib/hooks'
import {
  accountApi,
  refreshAccount,
  reloadAccount,
  useAccount,
  useAccountAt,
  useAccountLoadFailed,
  webApi,
} from '../lib/account-status'
import { isTestGrant, publishPro, useProLiveAt, useProStatus } from '../lib/pro-status'
import { effectivePro, isEffectivePro, isSameSubscription } from '../lib/effective-pro'
import { href } from '../lib/router'
import { externalLink } from '../lib/external'
import { internationalOn } from '../lib/international'
import { BillingError, openBillingPage } from '../components/billing'
import { day, isForever, pickFutureEnd } from '../components/pro'
import { CodeInline } from '../components/account/CodeInline'
import { YoutubeCloud } from '../components/account/youtube-cloud'
import {
  AccountAvatar,
  ProChrome,
  cancelSignIn,
  reopenSignIn,
  signOut,
  startSignIn,
} from '../components/account/parts'

export function Account() {
  const account = useAccount()
  const failed = useAccountLoadFailed()
  if (!account && failed)
    return (
      <div className="mx-auto max-w-[760px]">
        <LoadError
          error={new Error('Couldn’t read your account.')}
          onRetry={() => void reloadAccount(true)}
        />
      </div>
    )
  if (!account) return <Skeleton className="mx-auto h-40 max-w-[760px]" />
  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-[26px]" data-testid="account-page">
      {account.state === 'signed_in' ? <SignedIn view={account} /> : <NotSignedIn view={account} />}
    </div>
  )
}

function NotSignedIn({ view }: { view: AccountView }) {
  const [busy, setBusy] = useState(false)
  if (view.state === 'pending')
    return (
      <section className="flex flex-col items-start gap-3 rounded-[16px] border border-line bg-surface-1 p-5">
        <div role="status" className="flex flex-col items-start gap-3">
          <SpinnerGap size={24} className="text-accent-text motion-safe:animate-spin" aria-hidden />
          <h1 className="font-display text-[24px] leading-tight font-extrabold tracking-[-0.02em] text-text">
            Finish signing in in your browser
          </h1>
          <p className="text-[15.5px] text-text-2">This page updates by itself once you’re done.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              if (!reopenSignIn())
                toast({
                  tone: 'warn',
                  message: 'That sign-in page has expired.',
                  hint: 'Press Cancel, then Sign in again.',
                })
            }}
          >
            Open the sign-in page again
          </Button>
          <Button variant="ghost" onClick={() => void cancelSignIn()}>
            Cancel
          </Button>
        </div>
      </section>
    )
  return (
    <section className="flex flex-col items-start gap-3 rounded-[16px] border border-line bg-surface-1 p-5">
      <LogoMark size={40} />
      <h1 className="font-display text-[24px] leading-tight font-extrabold tracking-[-0.02em] text-text">
        {view.state === 'disabled' ? 'This account is turned off' : 'Your Ferrocast account'}
      </h1>
      <p className="max-w-[58ch] text-[15.5px] text-text-2">
        {view.state === 'disabled'
          ? [view.error?.message, view.error?.hint].filter(Boolean).join(' ') ||
            'Write to hello@clearcraftlabs.com and we’ll sort it out.'
          : 'Optional. Keeps Pro on every PC and opens your dashboard on the web.'}
      </p>
      {view.error && view.state !== 'disabled' && (
        <p role="alert" className="text-[14.5px] text-danger">
          {view.error.message} {view.error.hint}
        </p>
      )}
      {view.state !== 'disabled' && (
        <Button
          variant="primary"
          busy={busy}
          icon={<SignIn size={17} aria-hidden />}
          onClick={() => {
            setBusy(true)
            void startSignIn().finally(() => setBusy(false))
          }}
        >
          Sign in
        </Button>
      )}
    </section>
  )
}

function accountPlanIsComp(p: NonNullable<AccountView['pro']>): boolean {
  return (
    p.source === 'grant' ||
    p.gateway === 'comp' ||
    p.plan === 'comp' ||
    !!p.subscription_id?.startsWith('comp_')
  )
}

const ENDED_STATUSES = new Set(['cancelled', 'completed', 'expired', 'halted'])

function SignedIn({ view }: { view: AccountView }) {
  const rawProView = useProStatus()
  const proLiveAt = useProLiveAt()
  const accountAt = useAccountAt()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutBusy, setSignOutBusy] = useState(false)
  const web = !!webApi()
  const proView = web ? null : effectivePro(rawProView, view.pro ?? null, { proLiveAt, accountAt })
  const sameSub = !web && isSameSubscription(rawProView, view.pro ?? null)
  const liveWins = sameSub && proLiveAt > accountAt
  // The account's Pro; in the app this PC's own Pro counts too (for matching subscription ids,
  // effectivePro/isEffectivePro resolves between live PC refresh and fresher account snapshot).
  const pro = web ? accountIsPro(view) : isEffectivePro(rawProView, view, { proLiveAt, accountAt })
  // An account sub takes priority over an expired PC sub or comp_ grant; an ended account sub
  // for a different subscription must not shadow a paused or past-due subscription on this PC.
  const pcHasRecoverableSub =
    !!proView?.subscription_id &&
    !isTestGrant(proView) &&
    (proView.active || proView.status === 'paused' || proView.status === 'past_due')
  const accountHasSub = !!(
    view.pro?.active ||
    (view.pro?.subscription_id &&
      !accountPlanIsComp(view.pro) &&
      (!ENDED_STATUSES.has(view.pro.status ?? '') || !pcHasRecoverableSub))
  )
  const accountHasLivePaidOrCompSub = !!(
    view.pro?.active ||
    (view.pro?.subscription_id &&
      !accountPlanIsComp(view.pro) &&
      (view.pro.status === 'past_due' ||
        view.pro.status === 'paused' ||
        view.pro.status === 'pending'))
  )
  // In the app the buttons below act on this PC's subscription, so only claim PC ownership when
  // the billing card displays this PC's own subscription (for matching ids, prefer view.pro
  // unless an explicit live Pro call is newer than the latest account snapshot).
  const pcOwnsPlan =
    !web &&
    !!proView?.subscription_id &&
    (liveWins ||
      (!sameSub &&
        ((proView.active && (!isTestGrant(proView) || !accountHasLivePaidOrCompSub)) ||
          !accountHasSub)))
  const plan = !pcOwnsPlan && (view.pro?.active || view.pro?.subscription_id) ? view.pro : null
  const planCode = plan ? plan.plan : !web ? proView?.plan : null
  const planName = planCode === 'yearly' ? 'Yearly' : planCode === 'monthly' ? 'Monthly' : 'Pro'
  const status = plan ? plan.status : !web ? (proView?.status ?? null) : null
  const pastDue = status === 'past_due'
  const pending = status === 'pending'
  const paused = status === 'paused'
  const unpaid = status === 'created' || status === 'authenticated'
  const stopped = plan ? plan.cancel_at_period_end : !web ? !!proView?.cancel_at_period_end : false
  const subActive = plan ? !!plan.active : !web && !!proView?.active
  const ended = ENDED_STATUSES.has(status ?? '') || (pastDue && !subActive)
  const endSource = plan ?? (!web ? proView : null)
  const now = Date.now()
  const ends = ended
    ? (endSource?.access_until ?? endSource?.current_end ?? null)
    : pastDue || stopped || pending
      ? pickFutureEnd(now, endSource?.access_until, endSource?.current_end)
      : pickFutureEnd(now, endSource?.current_end, endSource?.access_until)
  const renews =
    subActive &&
    !pastDue &&
    !pending &&
    !paused &&
    !ended &&
    !stopped &&
    !unpaid &&
    (plan ? plan.renews && !accountPlanIsComp(plan) : !web && !!proView && !isTestGrant(proView))
  const canCancel =
    subActive &&
    !stopped &&
    !paused &&
    !ended &&
    !unpaid &&
    (plan
      ? (plan.renews || pastDue) && !accountPlanIsComp(plan)
      : !web && !!proView && !isTestGrant(proView))
  const futureEnd = ends && ends > now ? ends : null
  const when = isForever(ends)
    ? 'never ends'
    : pastDue
      ? futureEnd
        ? `payment due, ends ${day(futureEnd)}`
        : 'payment due'
      : futureEnd
        ? `${renews ? 'renews' : 'ends'} ${day(futureEnd)}`
        : ''
  const name = accountName(view.account)
  // The subscription behind the displayed plan: on the web `view.pro`; in the app only `proView`
  // can be managed directly (other PC/account plans stay read-only unless it's this PC's own sub).
  const sub: Sub | null = web
    ? plan
      ? {
          id: plan.subscription_id,
          canManage: true,
          gateway: plan.gateway ?? null,
          status: plan.status,
          comp: accountPlanIsComp(plan),
        }
      : null
    : pcOwnsPlan && proView?.subscription_id
      ? {
          id: proView.subscription_id,
          canManage: true,
          gateway: proView.gateway ?? null,
          status: proView.status,
          comp: isTestGrant(proView),
        }
      : plan
        ? {
            id: plan.subscription_id,
            canManage: sameSub,
            gateway: plan.gateway ?? (sameSub ? proView?.gateway : null) ?? null,
            status: plan.status,
            comp: accountPlanIsComp(plan),
          }
        : null
  const showBilling =
    pro || (!!sub?.id && !sub.comp && (!web || internationalOn() || !!sub.gateway))
  return (
    <>
      <header
        className={`relative grid grid-cols-[auto_1fr] items-center gap-4 overflow-hidden rounded-[16px] border p-5 sm:grid-cols-[auto_1fr_auto] ${
          pro ? 'fc-plate shadow-[0_12px_32px_-12px_rgb(2_4_10/0.6)]' : 'border-line bg-surface-1'
        }`}
        data-pro={pro || undefined}
      >
        {pro && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 -bottom-10 opacity-[0.08]"
          >
            <LogoMark size={170} className="text-[var(--fc-plate-text)]!" />
          </span>
        )}
        <AccountAvatar
          view={view}
          pro={pro}
          size={pro ? 68 : 64}
          gap={pro ? 'var(--fc-plate-gap)' : undefined}
        />
        <div className="relative min-w-0">
          <h1
            title={name}
            className="truncate font-display text-[24px] leading-tight font-extrabold tracking-[-0.02em]"
          >
            {name}
          </h1>
          <p
            className={`mt-1 truncate text-[14.5px] ${pro ? 'text-[var(--fc-plate-text-2)]' : 'text-text-2'}`}
            title={view.account?.email}
          >
            {view.account?.email}
          </p>
        </div>
        <div className="relative col-span-2 flex flex-col items-start gap-1.5 sm:col-span-1 sm:items-end sm:text-right">
          {pro ? (
            <>
              <ProChrome />
              <small className="text-[13.5px] text-[var(--fc-plate-text-2)]">
                {planName}
                {when && `, ${when}`}
              </small>
            </>
          ) : (
            <>
              <small className="text-[13.5px] text-text-2">Free plan</small>
              <a
                href={href({ name: 'plans' })}
                className="fc-press inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-surface-3 px-3 text-[14.5px] font-semibold text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
              >
                <Sparkle size={15} aria-hidden />
                See Pro plans
              </a>
            </>
          )}
        </div>
      </header>

      {showBilling && (
        <Billing
          planName={planName}
          active={subActive}
          pastDue={pastDue}
          paused={paused}
          ends={ends}
          renews={renews}
          canCancel={canCancel}
          stopped={stopped}
          ended={ended}
          pcs={view.pcs ?? null}
          web={web}
          sub={sub}
        />
      )}

      <Devices />

      <YoutubeCloud />

      {!web && (
        <section aria-label="Redeem a code" className="max-w-[520px]">
          <CodeInline />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <span className="inline-flex items-center gap-1.5 text-[13.5px] text-text-3">
          {view.account?.providers?.includes('google') ? (
            <>
              <GoogleLogo size={14} aria-hidden /> Signed in with Google
            </>
          ) : (
            <>
              <EnvelopeSimple size={14} aria-hidden /> Signed in with an email link
            </>
          )}
        </span>
        <Button
          variant="danger-ghost"
          icon={<SignOut size={17} aria-hidden />}
          onClick={() => setSigningOut(true)}
        >
          Sign out of this device
        </Button>
        <Dialog
          open={signingOut}
          onClose={() => !signOutBusy && setSigningOut(false)}
          size="sm"
          title="Sign out of this device?"
          description="Everything free keeps working. Pro from this account stops on this PC until you sign in again."
          footer={
            <>
              <Button variant="ghost" disabled={signOutBusy} onClick={() => setSigningOut(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                busy={signOutBusy}
                onClick={() => {
                  setSignOutBusy(true)
                  void signOut()
                    .then((ok) => ok && setSigningOut(false))
                    .finally(() => setSignOutBusy(false))
                }}
              >
                Sign out
              </Button>
            </>
          }
        />
      </div>
    </>
  )
}

/** The subscription behind an account's plan, as far as this screen needs it. */
interface Sub {
  id: string | null
  /** True when this screen can manage or cancel the subscription directly. */
  canManage: boolean
  /** Who bills it; null from an older engine or relay (then the copy names no gateway). */
  gateway: ProGateway | null
  status: string | null
  /** A test grant or a gift: Pro with nothing to pay or manage. */
  comp: boolean
}

/** Where a gateway's invoices are and who sends them, without naming one we don't know. */
function receiptsLine(g: ProGateway | null): string {
  if (g === 'dodo')
    return 'Dodo Payments emails each receipt. Update your card or cancel in the billing portal.'
  if (g === 'paddle')
    return 'Paddle emails each invoice. Update your card or download invoices in the billing portal.'
  if (g === 'razorpay') return 'Razorpay emails each one. All of them are on the billing page.'
  return 'Each receipt is emailed to you. All of them are on the billing page.'
}

function isMissingWebRoute(web: boolean, e: unknown): boolean {
  return (
    web &&
    e instanceof ApiError &&
    e.status === 404 &&
    (e.code === 'not_found' || e.code === 'http_404')
  )
}

function Billing({
  planName,
  active,
  pastDue,
  paused,
  ends,
  renews,
  canCancel,
  stopped,
  ended,
  pcs,
  web,
  sub,
}: {
  planName: string
  active: boolean
  pastDue: boolean
  paused: boolean
  ends: number | null
  renews: boolean
  canCancel: boolean
  stopped: boolean
  ended: boolean
  pcs: number | null
  web: boolean
  sub: Sub | null
}) {
  const client = useClient()
  const [busy, setBusy] = useState<'manage' | 'cancel' | 'refresh' | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [opened, setOpened] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [cancelError, setCancelError] = useState<unknown>(null)
  const [webUnavailable, setWebUnavailable] = useState(false)
  const legacyWebOnly = web && !internationalOn() && !sub?.gateway
  const manageable = !!sub?.canManage && !!sub?.id && !sub.comp && !legacyWebOnly && !webUnavailable
  const status = sub?.status ?? null
  const unpaid = status === 'created' || status === 'authenticated'
  const pendingOff = status === 'pending' && !active
  // The web talks to the relay with the account's session, the app to this PC's engine.
  const api = () => webApi() ?? proApi(client)
  const manage = async (want: 'overview' | 'update') => {
    if (busy) return
    setBusy('manage')
    setError(null)
    try {
      const r: ProManageLink = await api().manage()
      if (r.emailed) {
        const sent = 'We emailed a billing link to the address you paid with.'
        setNotice(sent)
        toast({ tone: 'ok', message: sent })
        return
      }
      // Dodo/Paddle: its portal (the card page for a late payment); Razorpay: the relay's page.
      const target =
        want === 'update' ? (r.urls?.update_payment_method ?? r.url) : (r.urls?.overview ?? r.url)
      const url = openBillingPage(target)
      if (url) setOpened(url)
      else setError(new ApiError(502, 'unsafe_billing_link', 'Unsafe billing page.'))
    } catch (e) {
      if (isMissingWebRoute(web, e)) setWebUnavailable(true)
      else setError(e)
    } finally {
      setBusy(null)
    }
  }
  const refresh = async () => {
    if (busy) return
    setBusy('refresh')
    setError(null)
    setNotice('')
    try {
      if (web) await refreshAccount(true, true)
      else {
        publishPro(await proApi(client).refresh(), { live: true })
        await refreshAccount(true, true)
      }
      setNotice('Status refreshed.')
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }
  const stop = async () => {
    if (busy) return
    setBusy('cancel')
    setCancelError(null)
    try {
      try {
        const v = await api().cancel()
        if (!web) publishPro(v, { live: true })
      } catch (e) {
        // Already stopped (another tab, another PC): not an error, just look again.
        if (!(e instanceof ApiError && e.code === 'already_cancelled')) throw e
        if (!web) publishPro(await proApi(client).refresh(), { live: true })
      }
      await reloadAccount(true, true)
      setConfirm(false)
      setNotice('')
      const until =
        ends && ends > Date.now() && !isForever(ends) ? ` Pro stays on until ${day(ends)}.` : ''
      setNotice(`Renewal stopped.${until}`)
      toast({ tone: 'ok', message: `Renewal stopped.${until}` })
    } catch (e) {
      if (isMissingWebRoute(web, e)) {
        setConfirm(false)
        setWebUnavailable(true)
      } else {
        // A failed call keeps the question open: say why, inside it.
        setCancelError(e)
      }
    } finally {
      setBusy(null)
    }
  }
  return (
    <section aria-labelledby="acct-billing" className="flex flex-col gap-3">
      <h2 id="acct-billing" className="text-[16px] font-bold text-text">
        Plan and billing
      </h2>
      <p role="status" className="sr-only">
        {notice}
      </p>
      {error != null && <BillingError error={error} />}
      {pastDue && (
        <div
          role="status"
          data-testid="past-due"
          className="flex flex-col gap-2.5 rounded-[14px] border border-warn bg-warn-soft px-3.5 py-3"
        >
          <p className="text-[14.5px] font-semibold text-text">
            Your renewal payment didn’t go through.
          </p>
          <p className="text-[14px] text-text-2">
            {active
              ? ends && ends > Date.now() && !isForever(ends)
                ? `Pro keeps working until ${day(ends)}. Update your payment method to keep it.`
                : 'Update your payment method to keep Pro.'
              : 'Your grace period has ended, so Pro features are off. Update your payment method to get Pro back.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {manageable && (
              <Button
                size="sm"
                variant="primary"
                busy={busy === 'manage'}
                onClick={() => void manage('update')}
              >
                Update payment method
              </Button>
            )}
            <Button size="sm" busy={busy === 'refresh'} onClick={() => void refresh()}>
              Refresh status
            </Button>
          </div>
        </div>
      )}
      {paused && (
        <div
          role="status"
          data-testid="paused-plan"
          className="flex flex-col gap-1 rounded-[14px] border border-warn bg-warn-soft px-3.5 py-3"
        >
          <p className="text-[14.5px] font-semibold text-text">Pro is paused.</p>
          <p className="text-[14px] text-text-2">
            {manageable
              ? 'Pro features are off until you resume it. Open Manage billing to resume.'
              : 'Pro features are off until you resume it.'}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-3.5 rounded-[14px] border border-line bg-surface-1 p-4">
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-3.5">
          <div>
            <dt className="text-[13.5px] text-text-3">Plan</dt>
            <dd className="text-[15.5px] font-semibold text-text">
              {sub?.comp
                ? 'Complimentary Pro'
                : planName === 'Pro'
                  ? 'Pro'
                  : `Pro, ${planName.toLowerCase()}`}
            </dd>
          </div>
          <div>
            <dt className="text-[13.5px] text-text-3">
              {paused || unpaid || pendingOff
                ? 'Status'
                : renews
                  ? 'Renews'
                  : ended
                    ? 'Ended'
                    : 'Ends'}
            </dt>
            <dd className="text-[15.5px] font-semibold text-text">
              {paused
                ? 'Paused'
                : status === 'created'
                  ? 'Not paid yet'
                  : status === 'authenticated'
                    ? 'Starting'
                    : pendingOff
                      ? 'Pending'
                      : isForever(ends)
                        ? 'Never'
                        : ends && (ended || ends > Date.now())
                          ? day(ends)
                          : 'Not set'}
            </dd>
          </div>
          {pcs !== null && (
            <div>
              <dt className="text-[13.5px] text-text-3">PCs signed in</dt>
              <dd className="text-[15.5px] font-semibold text-text">{pcs}</dd>
            </div>
          )}
        </dl>
        {active &&
          stopped &&
          manageable &&
          !paused &&
          !ended &&
          ends &&
          ends > Date.now() &&
          !isForever(ends) && (
            <p className="text-[14px] text-text-2" data-testid="renewal-stopped">
              Renewal stopped. Pro stays on until {day(ends)}.
            </p>
          )}
        {manageable ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              busy={busy === 'manage'}
              icon={<CreditCard size={16} aria-hidden />}
              onClick={() => void manage('overview')}
            >
              Manage billing
              <ArrowSquareOut size={15} aria-hidden />
            </Button>
            {canCancel && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCancelError(null)
                  setConfirm(true)
                }}
              >
                Cancel renewal
              </Button>
            )}
          </div>
        ) : (
          <p className="text-[14px] text-text-3">
            {sub?.comp
              ? 'Complimentary Pro has no billing to manage.'
              : web
                ? 'Manage billing from the Ferrocast app on your PC.'
                : 'Billing is managed on the PC that bought Pro.'}
          </p>
        )}
        {opened && (
          <p className="text-[14px] text-text-2" data-testid="billing-opened">
            Nothing opened?{' '}
            <a
              {...externalLink(opened)}
              className="font-semibold text-accent-text underline underline-offset-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
            >
              Open the billing page
            </a>
            .
          </p>
        )}
      </div>
      {manageable && (
        <div className="flex items-center gap-3 rounded-[14px] border border-line bg-surface-1 px-3.5 py-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
            <Receipt size={18} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[15px] font-semibold text-text">Receipts</b>
            <small className="block text-[13.5px] text-text-3">
              {receiptsLine(sub?.gateway ?? null)}
            </small>
          </span>
          <Button
            size="sm"
            variant="ghost"
            busy={busy === 'manage'}
            onClick={() => void manage('overview')}
            aria-label="Open receipts on the billing page"
          >
            <ArrowSquareOut size={16} aria-hidden />
          </Button>
        </div>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Stop renewing Pro?"
        description={
          ends && ends > Date.now() && !isForever(ends)
            ? `You’ll keep Pro until ${day(ends)}. You won’t be charged again, and all Studio features stay free.`
            : 'You won’t be charged again, and all Studio features stay free.'
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Keep Pro
            </Button>
            <Button variant="danger" busy={busy === 'cancel'} onClick={() => void stop()}>
              Stop renewing
            </Button>
          </>
        }
      >
        {cancelError != null && <BillingError error={cancelError} />}
      </Dialog>
    </section>
  )
}

/** What a device is called: its own name, else what kind it is. */
export function deviceName(s: AccountSession): string {
  return s.label || (s.kind === 'app' ? 'Ferrocast app' : 'Web browser')
}

function deviceIcon(s: AccountSession) {
  if (s.kind === 'app') return Desktop
  return /iphone|android|ipad|mobile/i.test(s.label) ? DeviceMobile : Browser
}

function Devices() {
  const [list, setList] = useState<AccountSession[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const load = useCallback(() => {
    const a = accountApi()
    if (!a) {
      setErr('Devices can’t be listed from here. Open Ferrocast on your PC to see them.')
      return
    }
    a.sessions()
      .then((s) => {
        setList(s)
        setErr(null)
      })
      .catch((e: unknown) => {
        const d = describeError(e)
        setErr(d.hint ? `${d.message} ${d.hint}` : d.message)
      })
  }, [])
  useEffect(load, [load])

  const revoke = async (ids: string[], all = false) => {
    const a = accountApi()
    if (!a) return
    setBusy(all ? 'all' : (ids[0] ?? null))
    const results = await Promise.allSettled(ids.map((id) => a.revoke(id)))
    const failed = results.filter((r) => r.status === 'rejected').length
    // The ones that did sign out leave the list now, so a retry before it is read again
    // does not try them a second time (a 404 each).
    const gone = new Set(ids.filter((_, i) => results[i]?.status === 'fulfilled'))
    setList((cur) => cur && cur.filter((s) => !gone.has(s.id)))
    setBusy(null)
    // Some left? The question stays open so "Sign them out" can be pressed again.
    if (!failed) setConfirm(false)
    if (failed)
      toast({
        tone: 'error',
        message:
          failed === ids.length
            ? ids.length === 1
              ? 'That device didn’t sign out.'
              : 'Those devices didn’t sign out.'
            : `${failed} of ${ids.length} devices didn’t sign out.`,
        hint: 'Try again in a moment.',
      })
    else
      toast({
        tone: 'ok',
        message: all ? 'Signed out everywhere else.' : 'That device is signed out.',
      })
    load()
  }
  const others = (list ?? []).filter((s) => !s.current)

  return (
    <section aria-labelledby="acct-devices" className="flex flex-col gap-3">
      <h2 id="acct-devices" className="text-[16px] font-bold text-text">
        Devices
      </h2>
      {err ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-[14px] border border-danger/30 bg-danger-soft p-4 text-[14.5px] text-text"
        >
          {err}
          <Button size="sm" onClick={load}>
            Try again
          </Button>
        </div>
      ) : !list ? (
        <Skeleton className="h-40" />
      ) : list.length === 0 ? (
        <p className="rounded-[14px] border border-line bg-surface-1 p-4 text-[14.5px] text-text-2">
          No devices are signed in yet.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-[14px] border border-line bg-surface-1">
          {list.map((s) => {
            const Icon = deviceIcon(s)
            return (
              <li key={s.id} className="flex items-center gap-3 px-3.5 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-text-2">
                  <Icon size={18} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <b
                    className="block truncate text-[15px] font-semibold text-text"
                    title={deviceName(s)}
                  >
                    {deviceName(s)}
                  </b>
                  <small className="block text-[13.5px] text-text-3">
                    {s.kind === 'app' ? 'Ferrocast app' : 'Web dashboard'}
                    {!s.current && `, last used ${usedAgo(s.last_used_at)}`}
                  </small>
                </span>
                {s.current ? (
                  <span className="shrink-0 rounded-full bg-ok-soft px-[7px] py-1 font-mono text-[12px] leading-none font-semibold whitespace-nowrap text-ok">
                    This device
                  </span>
                ) : (
                  <Button
                    size="sm"
                    busy={busy === s.id}
                    onClick={() => void revoke([s.id])}
                    aria-label={`Sign out ${deviceName(s)}`}
                  >
                    Sign out
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {others.length > 0 && (
        <Button
          size="sm"
          variant="ghost"
          className="self-start"
          icon={<SignOut size={16} aria-hidden />}
          onClick={() => setConfirm(true)}
        >
          Sign out everywhere else
        </Button>
      )}
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Sign out everywhere else?"
        description={`${others.length} other ${others.length === 1 ? 'device signs' : 'devices sign'} out now. A PC signed out this way loses this account’s Pro until it signs in again.`}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Keep them
            </Button>
            <Button
              variant="danger"
              busy={busy === 'all'}
              onClick={() =>
                void revoke(
                  others.map((s) => s.id),
                  true,
                )
              }
            >
              Sign them out
            </Button>
          </>
        }
      />
    </section>
  )
}

/** "3 hours ago", "yesterday", "just now". */
export function usedAgo(at: number, now = Date.now()): string {
  const r = relativeTime(at, now)
  if (r === 'now' || r.endsWith('s')) return 'just now'
  const n = parseInt(r, 10)
  const unit = r.slice(-1)
  if (unit === 'm') return `${n} ${n === 1 ? 'minute' : 'minutes'} ago`
  if (unit === 'h') return `${n} ${n === 1 ? 'hour' : 'hours'} ago`
  if (n === 1) return 'yesterday'
  return n < 30 ? `${n} days ago` : day(at)
}
