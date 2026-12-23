// Ferrocast Pro's plans inside the app (design board 2026-10-21-accounts, option B): what
// Pro adds on the left, a sticky "Choose a plan" panel on the right. Paying happens in the
// browser (₹ through Razorpay, US$ through Dodo Payments or Paddle, picked by the relay and
// switchable in one line); signed out, Continue signs in first so Pro belongs to the account.

import { useEffect, useRef, useState } from 'react'
import { ArrowSquareOut, Browser, CheckCircle } from '@phosphor-icons/react'
import {
  ApiError,
  accountIsPro,
  formatProPrice,
  proApi,
  type CheckoutGateway,
  type ProPlan,
  type ProPricesResponse,
  type ProView,
} from '@ferrocast/api'
import { Button, LogoMark, Skeleton } from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import { useClient } from '../lib/hooks'
import { publishPro, useProLiveAt, useProStatus, useProStatusFailure } from '../lib/pro-status'
import {
  refreshAccount,
  reloadAccount,
  useAccount,
  useAccountAt,
  useAccountLoadFailed,
  webApi,
} from '../lib/account-status'
import { accountProOf, effectivePro, isEffectivePro } from '../lib/effective-pro'
import { href } from '../lib/router'
import {
  BillingError,
  GatewaySwitch,
  WaitingForPayment,
  billedLine,
  openBillingPage,
} from '../components/billing'
import {
  FEATURES,
  canBuyPro,
  offer,
  planCopy,
  proSummary,
  useGatewayChoice,
  type Discount,
  type Offer,
} from '../components/pro'
import { clearPending, loadPending, savePending } from '../lib/pay-prefs'
import { CodeInline } from '../components/account/CodeInline'
import { startSignIn } from '../components/account/parts'

export function Plans() {
  const account = useAccount()
  const accountAt = useAccountAt()
  const accountFailed = useAccountLoadFailed()
  const proView = useProStatus()
  const proLiveAt = useProLiveAt()
  const proFailure = useProStatusFailure()
  const web = webApi()
  const [webPrices, setWebPrices] = useState<ProPricesResponse | null>(null)
  const [webErr, setWebErr] = useState<unknown>(null)
  const [webTry, setWebTry] = useState(0)
  useEffect(() => {
    if (!web) return
    // A slow answer to an earlier try must not overwrite the one that replaced it.
    let current = true
    setWebErr(null)
    web
      .prices()
      .then((p) => current && setWebPrices(p))
      .catch((e: unknown) => current && setWebErr(e ?? new Error('Prices did not load')))
    return () => {
      current = false
    }
  }, [web, webTry])

  const eff = web ? null : effectivePro(proView, accountProOf(account), { proLiveAt, accountAt })
  const pro = web
    ? accountIsPro(account)
    : isEffectivePro(proView, account, { proLiveAt, accountAt })
  useEffect(() => {
    if (pro) clearPending()
  }, [pro])
  return (
    <div className="mx-auto grid max-w-[1100px] items-start gap-7 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-[22px]">
        <div className="fc-seam-card grid grid-cols-[auto_1fr] items-center gap-4 rounded-[16px] border border-line p-[22px]">
          <LogoMark size={56} />
          <div>
            <h1 className="font-display text-[30px] leading-[1.05] font-extrabold tracking-[-0.03em] text-text">
              Ferrocast Pro
            </h1>
            <p className="mt-1.5 text-[15.5px] text-pretty text-text-2">
              Pro pays for the parts that run on our servers. Everything free stays free, for good.
            </p>
          </div>
        </div>
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {FEATURES.map(({ icon: I, title, text }) => (
            <li
              key={title}
              className="grid grid-cols-[auto_1fr] content-start gap-x-3 gap-y-0.5 rounded-[12px] border border-line bg-surface-1 p-3.5"
            >
              <I size={20} className="row-span-2 mt-px text-accent-text" aria-hidden />
              <b className="text-[15px] font-semibold text-text">{title}</b>
              <span className="text-[14px] text-text-2">{text}</span>
            </li>
          ))}
        </ul>
      </div>
      <p role="status" className="sr-only">
        {pro ? 'Ferrocast Pro is active.' : ''}
      </p>
      <aside
        aria-labelledby="plans-choose"
        className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface-1 p-[18px] lg:sticky lg:top-[calc(var(--fc-top,56px)+16px)]"
      >
        {pro ? (
          <HavePro />
        ) : web ? (
          webErr ? (
            <LoadError
              error={webErr}
              onRetry={() => {
                setWebTry((n) => n + 1)
                if (accountFailed) void reloadAccount(true)
              }}
            />
          ) : !account && accountFailed ? (
            <LoadError
              error={new Error('Couldn’t read your account.')}
              onRetry={() => void reloadAccount(true)}
            />
          ) : webPrices && account ? (
            <WebChoose p={webPrices} />
          ) : (
            <Skeleton className="h-72" />
          )
        ) : eff ? (
          <AppChoose p={eff} />
        ) : proFailure.error ? (
          <LoadError error={proFailure.error} onRetry={proFailure.retry} />
        ) : (
          <Skeleton className="h-72" />
        )}
      </aside>
    </div>
  )
}

function HavePro() {
  return (
    <div className="flex flex-col gap-3">
      <p id="plans-choose" className="flex items-center gap-2 text-[16px] font-semibold text-text">
        <CheckCircle size={20} weight="fill" className="text-ok" aria-hidden />
        You have Pro
      </p>
      <p className="text-[14.5px] text-text-2">
        Your plan, renewal and receipts are on your Account page.
      </p>
      <a
        href={href({ name: 'account' })}
        className="fc-press inline-flex h-10 items-center justify-center rounded-control border border-line-strong bg-surface-3 px-4 text-sm font-semibold text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      >
        Open Account
      </a>
    </div>
  )
}

function Closed({ note, children }: { note: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <p id="plans-choose" className="text-[16px] font-semibold text-text">
        Choose a plan
      </p>
      <p className="text-[14.5px] text-text-2">{note}</p>
      {children}
    </div>
  )
}

const CLOSED = 'Pro launches after version 1. All Studio features are already free.'

function WebChoose({ p }: { p: ProPricesResponse }) {
  const [selected, setSelected] = useGatewayChoice()
  if (p.sales_open === false) return <Closed note={CLOSED} />
  const o = offer(p, null, selected)
  if (o.prices.monthly <= 0)
    return <Closed note="Pro can’t be bought right now. Everything free keeps working." />
  return <Choose o={o} web onSwitch={setSelected} />
}

function AppChoose({ p }: { p: ProView }) {
  const [discount, setDiscount] = useState<Discount | null>(null)
  const [selected, setSelected] = useGatewayChoice()
  const buy = canBuyPro(p)
  if (!buy)
    return (
      <Closed
        note={
          p.sales_open
            ? proSummary(p).text
            : p.launch_note || 'Pro isn’t on sale right now. Everything free keeps working.'
        }
      >
        <hr className="my-1 border-line" />
        <CodeInline canBuy={false} source={p} />
      </Closed>
    )
  const o = offer(p, discount, selected)
  return (
    <Choose o={o} onSwitch={setSelected}>
      {o.gateway !== 'dodo' && (
        <>
          <hr className="my-1 border-line" />
          <CodeInline onDiscount={setDiscount} source={p} />
        </>
      )}
    </Choose>
  )
}

function Choose({
  o,
  web = false,
  onSwitch,
  children,
}: {
  o: Offer
  web?: boolean
  onSwitch: (to: CheckoutGateway) => void
  children?: React.ReactNode
}) {
  const { prices, was, note, code, currency, gateway, alternate } = o
  const client = useClient()
  const account = useAccount()
  const [plan, setPlan] = useState<ProPlan>('yearly')
  const [busy, setBusy] = useState(false)
  // A checkout opened before and not paid yet (a reload, a closed tab) comes back as waiting.
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(
    () => loadPending()?.checkout_url ?? null,
  )
  const [payError, setPayError] = useState<unknown>(null)
  const [afterSignIn, setAfterSignIn] = useState(false)
  const signedIn = account?.state === 'signed_in'

  // One checkout at a time: a second call (a double click, the effect below running twice) is ignored.
  const paying = useRef(false)
  const waitHeading = useRef<HTMLHeadingElement>(null)
  const chooseHeading = useRef<HTMLParagraphElement>(null)
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current) return
    if (checkoutUrl) waitHeading.current?.focus()
    else chooseHeading.current?.focus()
  }, [checkoutUrl])
  const pay = async () => {
    if (paying.current) return
    paying.current = true
    setBusy(true)
    setPayError(null)
    try {
      const w = webApi()
      // `gateway` is left out for an older relay, which then uses Razorpay as it always did.
      const g = gateway ?? undefined
      const r = w
        ? await w.checkout(plan, code ?? undefined, g)
        : await proApi(client).checkout(plan, account?.account?.email ?? '', code ?? undefined, g)
      // Only a secure page is opened. The link below it is there for a blocked pop-up.
      const url = openBillingPage(r.checkout_url)
      if (!url) throw new ApiError(502, 'unsafe_billing_link', 'Unsafe billing page.')
      moved.current = true
      setCheckoutUrl(url)
      savePending({ checkout_url: url, plan, gateway: r.gateway ?? gateway })
    } catch (e) {
      setPayError(e)
      // Already Pro (another tab, another PC): show it.
      if (e instanceof ApiError && e.code === 'already_pro')
        void refreshPro()
          .then((paid) => {
            if (!paid && !webApi()) void reloadAccount(true, true)
          })
          .catch(() => undefined)
    } finally {
      paying.current = false
      setBusy(false)
    }
  }

  // Signed out: sign in first, then checkout opens by itself once the account is back.
  // The account stays "signed_out" until the engine has started the sign-in, so a cancel is
  // only a signed_out that comes after we saw it waiting ("pending").
  const sawPending = useRef(false)
  const go = () => {
    if (signedIn || web) {
      void pay()
      return
    }
    sawPending.current = false
    setAfterSignIn(true)
    void startSignIn().then((started) => {
      if (!started) setAfterSignIn(false)
    })
  }
  const payRef = useRef(pay)
  payRef.current = pay
  useEffect(() => {
    if (!afterSignIn) return
    if (signedIn) {
      setAfterSignIn(false)
      void payRef.current()
    } else if (account?.state === 'pending') sawPending.current = true
    // Any other end to a sign-in we saw waiting (cancelled, or the account turned off or
    // failed to read) means no checkout is coming: stop waiting.
    else if (sawPending.current && account?.state) setAfterSignIn(false)
  }, [afterSignIn, signedIn, account?.state])

  // Paid? The app asks the engine (Razorpay shows a started subscription before Pro is
  // active; Dodo and Paddle make none until it is paid). The web asks the account.
  const refreshPro = async (): Promise<boolean> => {
    if (webApi()) {
      const paid = accountIsPro(await refreshAccount())
      if (paid) clearPending()
      return paid
    }
    const v = await proApi(client).refresh()
    const paid = v.active || ['authenticated', 'active', 'pending'].includes(v.status)
    if (paid) {
      clearPending()
      publishPro(v, { live: true })
      void reloadAccount(true, true)
    }
    return paid
  }

  const label = checkoutUrl ? 'Your plan' : 'Choose a plan'
  return (
    <>
      <p
        id="plans-choose"
        ref={chooseHeading}
        tabIndex={-1}
        className="text-[16px] font-semibold text-text outline-none"
      >
        {label}
      </p>
      {checkoutUrl ? (
        <WaitingForPayment
          checkoutUrl={checkoutUrl}
          heading={waitHeading}
          check={refreshPro}
          onBack={() => {
            moved.current = true
            clearPending()
            setCheckoutUrl(null)
          }}
          level="h2"
        />
      ) : (
        <>
          <div role="radiogroup" aria-labelledby="plans-choose" className="flex flex-col gap-3">
            {(['monthly', 'yearly'] as const).map((k) => {
              const c = planCopy(prices, k)
              const on = plan === k
              return (
                <label
                  key={k}
                  className={`relative grid cursor-pointer gap-0.5 rounded-[14px] border bg-surface-1 p-4 ${
                    on
                      ? 'border-accent-line shadow-[0_0_0_3px_var(--fc-accent-soft)]'
                      : 'border-line-strong'
                  } has-[:focus-visible]:shadow-[var(--fc-focus)]`}
                >
                  <input
                    type="radio"
                    name="plan"
                    value={k}
                    checked={on}
                    onChange={() => setPlan(k)}
                    className="sr-only"
                  />
                  <span className="flex items-center justify-between gap-2 text-[14.5px] font-semibold text-text-2">
                    <span className="flex items-center gap-2">
                      {c.name}
                      {c.save && (
                        <span className="rounded-full bg-ok-soft px-[7px] py-1 font-mono text-[12px] leading-none font-semibold text-ok">
                          {c.save}
                        </span>
                      )}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`grid size-5 place-items-center rounded-full border-[1.5px] ${
                        on ? 'border-arc bg-arc' : 'border-line-strong'
                      }`}
                    >
                      {on && <span className="size-[7px] rounded-full bg-bg" />}
                    </span>
                  </span>
                  <span className="font-display text-[30px] leading-[1.1] font-bold tracking-[-0.02em] text-text">
                    {was[k] !== undefined && (
                      <s className="mr-2 text-[18px] font-semibold text-text-3">
                        <span className="sr-only">was </span>
                        {formatProPrice(was[k], currency)}
                      </s>
                    )}
                    {c.price}
                    <small className="ml-1 font-sans text-[15px] font-medium tracking-normal text-text-3">
                      {c.per}
                    </small>
                  </span>
                  <span className="text-[14px] text-text-3">{c.sub}</span>
                </label>
              )
            })}
          </div>
          <GatewaySwitch alternate={alternate} onSwitch={onSwitch} />
          {note && <p className="text-[14px] text-ok">{note}</p>}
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
          <Button
            variant="primary"
            size="lg"
            busy={busy || afterSignIn}
            onClick={go}
            data-testid="plans-continue"
          >
            Continue in browser
            <ArrowSquareOut size={16} aria-hidden />
          </Button>
          <p data-testid="plans-terms" className="text-[14px] text-text-2">
            Renews each {plan === 'yearly' ? 'year' : 'month'} at {planCopy(prices, plan).price}.
            Cancel anytime.
          </p>
          {/* An older relay (or US$ switched off) has no gateway to name: the page reads as before. */}
          {gateway && (
            <p data-testid="plans-billed" className="text-[14px] text-text-3">
              {billedLine(gateway)}
            </p>
          )}
          <p className="flex items-start gap-2 text-[14px] text-text-3">
            <Browser size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              Payment opens in your browser. Pro turns on here by itself once it’s done.
              {!signedIn && !web && ' You’ll sign in first, so Pro stays with your account.'}
            </span>
          </p>
        </>
      )}
      {children}
    </>
  )
}
