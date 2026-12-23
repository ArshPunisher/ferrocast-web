// The small shared parts of paying for Pro, used by Settings › Pro, the Plans page and the
// Account page: the one calm switch between ₹ and US$, the gateway's footer line, an inline
// error with what to do, and the "Waiting for payment" screen. They name Razorpay, Dodo Payments
// or Paddle only for the way that is in use, never more than one.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowSquareOut, Warning } from '@phosphor-icons/react'
import { describeProError, sanitizeBillingUrl, type CheckoutGateway } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { relayOrigin } from '../lib/account-status'
import { externalLink, openExternal } from '../lib/external'

/** Opens a billing page when it is a safe https address. Returns that address, else null. */
export function openBillingPage(
  raw: string | null | undefined,
  relayBase: string | undefined = relayOrigin(),
): string | null {
  const url = sanitizeBillingUrl(raw, relayBase)
  if (!url) return null
  return openExternal(url) ? url : null
}

export const GATEWAY_NAME: Record<CheckoutGateway, string> = {
  razorpay: 'Razorpay',
  paddle: 'Paddle',
  dodo: 'Dodo Payments',
}

/**
 * The one line that switches between paying in ₹ and in US$. Only shown when both are on.
 * It names no gateway, and tells screen readers what changed.
 */
export function GatewaySwitch({
  alternate,
  onSwitch,
}: {
  /** The way to pay it would switch to (null: nothing to switch to, nothing shown). */
  alternate: CheckoutGateway | null
  onSwitch: (to: CheckoutGateway) => void
}) {
  const [said, setSaid] = useState('')
  if (!alternate) return null
  return (
    <div>
      <button
        type="button"
        data-testid="gateway-switch"
        onClick={() => {
          setSaid(
            alternate === 'razorpay'
              ? 'Prices are now in Indian rupees.'
              : 'Prices are now in US dollars.',
          )
          onSwitch(alternate)
        }}
        className="inline-flex min-h-10 items-center rounded-[6px] text-left text-[14px] font-medium text-accent-text underline underline-offset-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      >
        {alternate === 'razorpay'
          ? 'In India? Pay in ₹ (UPI & cards)'
          : alternate === 'dodo'
            ? 'Outside India? Pay in US$ (cards & wallets)'
            : 'Outside India? Pay in US$ (cards & PayPal)'}
      </button>
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  )
}

/** Where the money goes and who adds tax, in the words of the gateway in use. */
export function billedNote(gateway: CheckoutGateway | null): string {
  return gateway === 'dodo' || gateway === 'paddle'
    ? `Billed in US$ through ${GATEWAY_NAME[gateway]}, which adds any tax at checkout. Your price stays the same for at least 12 months. Cancel any time and keep Pro until the period ends.`
    : 'Billed in INR through Razorpay. Your price stays the same for at least 12 months. Cancel any time and keep Pro until the period ends.'
}

/** The short form of the same, for the Plans page. */
export function billedLine(gateway: CheckoutGateway | null): string {
  return gateway === 'dodo' || gateway === 'paddle'
    ? `Billed in US$ through ${GATEWAY_NAME[gateway]}, which adds any tax at checkout.`
    : 'Billed in INR through Razorpay.'
}

/** A billing failure, inline: what went wrong and what to do, with a way out when there is one. */
export function BillingError({
  error,
  alternate,
  onRetry,
  onSwitch,
}: {
  error: unknown
  alternate?: CheckoutGateway | null
  onRetry?: () => void
  onSwitch?: (to: CheckoutGateway) => void
}) {
  const d = describeProError(error, { alternate: alternate ?? null })
  const code = (error as { code?: string } | null)?.code
  const down =
    code === 'dodo_unavailable' || code === 'paddle_unavailable' || code === 'razorpay_unavailable'
  return (
    <div
      role="alert"
      data-testid="billing-error"
      className="flex flex-col gap-2 rounded-[12px] border border-danger bg-danger-soft px-3.5 py-3"
    >
      <p className="flex items-start gap-2 text-[14.5px] font-semibold text-text">
        <Warning size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden />
        {d.message}
      </p>
      <p className="text-[14px] text-text-2">{d.hint}</p>
      {(onRetry || (down && alternate && onSwitch)) && (
        <div className="flex flex-wrap gap-2">
          {onRetry && (
            <Button size="sm" onClick={onRetry}>
              Try again
            </Button>
          )}
          {down && alternate && onSwitch && (
            <Button size="sm" onClick={() => onSwitch(alternate)}>
              {alternate === 'razorpay' ? 'Pay in ₹ instead' : 'Pay in US$ instead'}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/** How often the waiting screen asks again by itself, for how long, and the shortest gap. */
const POLL_MS = 6_000
const POLL_FOR_MS = 15 * 60_000
const MIN_GAP_MS = 3_000

/**
 * After Pay: the gateway's page is open in the browser. Ask again every few seconds and when
 * this window comes back, so Pro turns on here without a click. `check` says whether it is
 * paid (and does whatever the screen needs when it is). It does not read the subscription's
 * status: Dodo and Paddle make no subscription until the payment is made.
 */
export function WaitingForPayment({
  checkoutUrl,
  check,
  onBack,
  heading,
  backLabel = 'Choose a different plan',
  level = 'h4',
}: {
  checkoutUrl: string
  check: () => Promise<boolean>
  onBack: () => void
  heading?: RefObject<HTMLHeadingElement | null>
  backLabel?: string
  /** The heading's level: `h4` inside Settings, `h2` on the Plans page. */
  level?: 'h2' | 'h4'
}) {
  const Heading = level
  const [note, setNote] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const checkRef = useRef(check)
  checkRef.current = check
  const last = useRef(0)
  const pending = useRef<Promise<boolean> | null>(null)
  const checking = useRef(false)

  useEffect(() => {
    const until = Date.now() + POLL_FOR_MS
    let alive = true
    const ask = () => {
      if (!alive || pending.current || Date.now() > until) return
      if (document.visibilityState === 'hidden' || Date.now() - last.current < MIN_GAP_MS) return
      // Quiet: a failed look just waits for the next one (and never counts against MIN_GAP_MS).
      const p = checkRef.current()
      pending.current = p
      p.then(
        () => {
          last.current = Date.now()
        },
        () => undefined,
      ).finally(() => {
        if (pending.current === p) pending.current = null
      })
    }
    const t = setInterval(ask, POLL_MS)
    window.addEventListener('focus', ask)
    document.addEventListener('visibilitychange', ask)
    return () => {
      alive = false
      clearInterval(t)
      window.removeEventListener('focus', ask)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [])

  const press = async (retry = false) => {
    if (busy || checking.current) return
    const existing = pending.current
    if (!retry && error == null && !existing && Date.now() - last.current < MIN_GAP_MS) {
      setNote('Just checked. If you finished paying, try again in a few seconds.')
      return
    }
    checking.current = true
    setBusy(true)
    setError(null)
    setNote('Checking…')
    const p = existing ?? checkRef.current()
    if (!existing) pending.current = p
    try {
      const paid = await p
      last.current = Date.now()
      setNote(
        paid
          ? 'Ferrocast Pro is active.'
          : 'Payment hasn’t come through yet. If you just paid, wait a moment and check again.',
      )
    } catch (e) {
      setNote('')
      setError(e)
    } finally {
      if (pending.current === p) pending.current = null
      checking.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <Heading
        ref={heading}
        tabIndex={-1}
        className="font-display text-[22px] leading-tight font-bold tracking-tight text-text outline-none"
      >
        Waiting for payment
      </Heading>
      <div className="flex flex-col gap-3 rounded-[12px] border border-accent-line bg-accent-soft px-4 py-3.5">
        <p className="text-[15.5px] text-text-2">
          <span
            aria-hidden="true"
            className="fc-pro-pulse mr-2 inline-block size-2 rounded-full bg-arc align-middle"
          />
          Finish paying in the browser window we opened. Pro turns on here by itself once it’s done.
        </p>
        <p role="status" data-testid="waiting-note" className="min-h-5 text-[14px] text-text-2">
          {note}
        </p>
        {error != null && <BillingError error={error} onRetry={() => void press(true)} />}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button size="sm" busy={busy} onClick={() => void press()}>
            Check payment status
          </Button>
          <a
            {...externalLink(checkoutUrl)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-[6px] text-[14.5px] font-semibold text-accent-text underline-offset-2 hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          >
            Open checkout again <ArrowSquareOut size={14} aria-hidden />
          </a>
          <Button size="sm" variant="ghost" className="sm:ml-auto" onClick={onBack}>
            {backLabel}
          </Button>
        </div>
      </div>
    </>
  )
}
