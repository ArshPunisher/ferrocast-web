// Settings › Account and Pro, Platforms: the plan card (Pro or Upgrade), the platform sign-ins
// and the account's own sign-in. Real data only: this PC's Pro status, the account's plan, the
// connectors' live state. The owner's mock of 6 Dec is the look.

import { useState } from 'react'
import { Check, Crown, EnvelopeSimple, SignOut } from '@phosphor-icons/react'
import {
  PLATFORM_LABEL,
  accountIsPro,
  type AccountPlatform,
  type AccountView,
  type ProView,
} from '@ferrocast/api'
import { Badge, BrandIcon, Button, Dialog, Skeleton, cx, toast } from '@ferrocast/ui'
import { done, useAction, useClient } from '../lib/hooks'
import { useLive } from '../lib/store'
import { useAccount, useAccountLoadFailed } from '../lib/account-status'
import { isTestGrant, useProStatus } from '../lib/pro-status'
import { Group, Row } from './settings-kit'
import { useConnect } from './accounts'
import { stateCopy } from './StatusStrip'
import { futureDay, isForever, pickFutureEnd, canBuyPro, proSummary } from './pro'
import { cancelSignIn, reopenSignIn, signOut, startSignIn } from './account/parts'
import { href } from '../lib/router'

const BLURB: Record<AccountPlatform, string> = {
  facebook: 'Comments on your Page’s live videos show up in chat, and you can reply.',
  twitch: 'Chat, follows, subs, Bits, raids and channel points.',
  youtube: 'Chat, Super Chats and memberships while you’re live.',
  kick: 'Chat, follows, subs and KICKs, through the Ferrocast relay.',
}

const PLATFORMS = ['twitch', 'youtube', 'kick', 'facebook'] as const

/** The brand fills of the mock (6 Dec): a white mark on each, 3:1 or better (Kick's green is
 *  kept dark enough for that: 3.4:1). Fixed, not themed: the tile is the brand's, in any theme. */
const TILE_FILL: Record<AccountPlatform, string> = {
  twitch: '#9146ff',
  youtube: '#ff0000',
  kick: '#23a100',
  facebook: '#1877f2',
}

function PlatformTile({ platform }: { platform: AccountPlatform }) {
  return (
    <span
      role="img"
      aria-label={PLATFORM_LABEL[platform]}
      data-testid={`tile-${platform}`}
      style={{ backgroundColor: TILE_FILL[platform] }}
      className="inline-grid size-7 shrink-0 place-items-center rounded-[8px] text-white"
    >
      <BrandIcon name={platform} size={16} />
    </span>
  )
}

/** How many of the platforms are connected right now (the menu's badge). */
export function useConnectedCount(): number {
  return useLive((s) => PLATFORMS.filter((p) => s.connectors?.[p]?.state === 'connected').length)
}

function PlatformRow({
  platform,
  busy,
  onConnect,
  onDisconnect,
}: {
  platform: AccountPlatform
  busy: boolean
  onConnect: () => void
  onDisconnect: () => void
}) {
  const c = useLive((s) => s.connectors?.[platform])
  if (!c) return null
  const { label, tone } = stateCopy(c)
  const on = c.state === 'connected'
  const needs = c.state === 'sign_in_needed' || c.state === 'scopes_missing'
  return (
    <li
      className={cx(
        'flex min-h-[68px] flex-col gap-3 bg-surface-1 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5',
        needs && 'shadow-[inset_3px_0_0_var(--fc-warn)]',
      )}
    >
      <PlatformTile platform={platform} />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-text">{PLATFORM_LABEL[platform]}</p>
        <p className="mt-0.5 text-[13px] text-text-3">
          {c.detail && !on ? c.detail : BLURB[platform]}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {on ? (
          <Badge tone="ok">
            <Check size={12} weight="bold" aria-hidden="true" />
            {c.account?.name ?? 'Connected'}
          </Badge>
        ) : (
          <Badge tone={tone === 'off' ? 'neutral' : tone === 'ok' ? 'ok' : tone}>{label}</Badge>
        )}
        {on ? (
          <Button size="sm" variant="outline" onClick={onDisconnect}>
            Disconnect
          </Button>
        ) : (
          <Button size="sm" variant="primary" busy={busy} onClick={onConnect}>
            {needs ? 'Reconnect' : 'Connect'}
          </Button>
        )}
      </div>
    </li>
  )
}

/** The four platforms, each with its state and Connect or Disconnect. */
/** `title`: the group's heading (the Platforms page has the page's own title instead). */
export function PlatformList({ title = 'Platforms' }: { title?: string | null }) {
  const client = useClient()
  const { connect, busy, dialog } = useConnect()
  const { run, busy: acting } = useAction()
  const [leaving, setLeaving] = useState<AccountPlatform | null>(null)
  const name = leaving ? PLATFORM_LABEL[leaving] : ''
  return (
    <Group title={title ?? undefined} plain>
      <ul
        aria-label="Platforms"
        className="m-0 flex list-none flex-col divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface-1 p-0 shadow-1"
      >
        {PLATFORMS.map((p) => (
          <PlatformRow
            key={p}
            platform={p}
            busy={busy === p}
            onConnect={() => void connect(p)}
            onDisconnect={() => setLeaving(p)}
          />
        ))}
      </ul>
      {dialog}
      <Dialog
        open={leaving !== null}
        // While a disconnect is running, the dialog stays: closing it now would let the
        // finish close a later one.
        onClose={() => acting !== 'dc' && setLeaving(null)}
        size="sm"
        title={`Disconnect ${name}?`}
        description={`${name} chat and alerts stop. Your overlays and settings stay.`}
        footer={
          <>
            <Button variant="ghost" disabled={acting === 'dc'} onClick={() => setLeaving(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={acting === 'dc'}
              onClick={() => {
                const p = leaving
                if (!p) return
                void run('dc', () => done(client.disconnect(p)), {
                  success: `${PLATFORM_LABEL[p]} disconnected.`,
                }).then((ok) => ok && setLeaving(null))
              }}
            >
              Disconnect {name}
            </Button>
          </>
        }
      />
    </Group>
  )
}

/** When the plan renews or ends, in a few words ('' when nothing is known). */
export function renewalLine(p: ProView): string {
  if (isTestGrant(p)) {
    if (!p.active) return ''
    const now = Date.now()
    const end = pickFutureEnd(now, p.access_until, p.current_end)
    if (isForever(end)) return 'Given to you, never ends.'
    const until = futureDay(end, now)
    return until ? `Test Pro until ${until}.` : ''
  }
  return accountPlanLine(p)
}

const FEATURES = 'Cloud bot, AI replies, recaps and voices.'

const PRO_STATUSES: ReadonlySet<string> = new Set<ProView['status']>([
  'none',
  'created',
  'authenticated',
  'active',
  'pending',
  'halted',
  'past_due',
  'paused',
  'cancelled',
  'completed',
  'expired',
])

function toProStatus(s: string | null | undefined, fallback: ProView['status']): ProView['status'] {
  return s && PRO_STATUSES.has(s) ? (s as ProView['status']) : fallback
}

function resolvePlanCardPro(pro: ProView | null, account: AccountView | null) {
  const accountPro = account?.state === 'signed_in' ? (account.pro ?? null) : null
  const sameSub = !!pro?.subscription_id && pro.subscription_id === accountPro?.subscription_id
  const isPro = sameSub ? !!accountPro?.active : !!pro?.active || accountIsPro(account)
  return { isPro, sameSub, accountPro }
}

/** Whether this PC is Pro (its own plan, or the signed-in account's). */
export function useIsPro(): boolean {
  const pro = useProStatus()
  const account = useAccount()
  return resolvePlanCardPro(pro, account).isPro
}

function toPlan() {
  const el = document.getElementById('settings-pro')
  if (!el) return
  el.scrollIntoView({ block: 'start' })
  el.querySelector<HTMLElement>('a[href],button,input')?.focus({ preventScroll: true })
}

export interface PlanDateLike {
  status?: string | null
  source?: string | null
  renews?: boolean
  cancel_at_period_end: boolean
  access_until: number | null
  current_end: number | null
}

/** When an account's plan renews or ends ('' when no date is known: never "Ends ."). */
export function accountPlanLine(p: PlanDateLike): string {
  const now = Date.now()
  const end = pickFutureEnd(now, p.access_until, p.current_end)
  if (isForever(end)) return 'Never ends.'
  if (p.status === 'paused') return 'Pro is paused.'
  if (p.cancel_at_period_end) {
    const until = futureDay(end, now)
    return until ? `Ends ${until}.` : ''
  }
  if (p.status === 'past_due') {
    const until = futureDay(end, now)
    return until
      ? `Renewal payment didn’t go through. On until ${until}.`
      : 'Renewal payment didn’t go through.'
  }
  if (p.status === 'pending') {
    const until = futureDay(end, now)
    return until ? `Renewal is being retried. On until ${until}.` : ''
  }
  if (p.renews === false || p.source === 'grant') {
    const until = futureDay(end, now)
    return until ? `Ends ${until}.` : ''
  }
  const renews = futureDay(pickFutureEnd(now, p.current_end, p.access_until), now)
  return renews ? `Renews ${renews}.` : ''
}

/** The card at the top of Account and Pro: Pro for Pro users, an Upgrade card for the rest. */
export function PlanCard() {
  const pro = useProStatus()
  const account = useAccount()
  const { isPro, sameSub, accountPro } = resolvePlanCardPro(pro, account)
  if (!pro && !accountPro)
    return <Skeleton className="h-[102px] rounded-panel" data-testid="plan-card-loading" />
  if (isPro) {
    const line =
      sameSub && accountPro
        ? accountPlanLine(accountPro)
        : pro?.active
          ? renewalLine(pro)
          : accountPro
            ? accountPlanLine(accountPro)
            : ''
    return (
      <section
        data-testid="plan-card"
        data-pro="true"
        aria-label="Your plan"
        className="fc-pro-banner flex flex-col gap-4 rounded-panel p-[22px] sm:flex-row sm:items-center sm:gap-[18px]"
      >
        <span className="grid size-14 shrink-0 place-items-center rounded-[11px] bg-white/15 text-white">
          <Crown size={28} weight="fill" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[18px] leading-tight font-extrabold">Ferrocast Pro</h3>
          <p className="fc-pro-banner-sub mt-0.5 text-[15px]">
            {FEATURES} {line}
          </p>
        </div>
        <Button
          variant="outline"
          className="shrink-0 !border-white !bg-white !text-[#14171d] hover:!bg-white/90"
          onClick={toPlan}
        >
          Manage plan
        </Button>
      </section>
    )
  }
  // When both hold the same subscription id, project the fresher account status so an active
  // local cache doesn't misreport "Pro is active" or hide Upgrade after ending on another device.
  const displayPro: ProView | null =
    pro && sameSub && accountPro
      ? {
          ...pro,
          active: accountPro.active,
          pro: accountPro.active,
          status: toProStatus(accountPro.status, pro.status),
          plan: accountPro.plan === 'comp' ? null : (accountPro.plan ?? pro.plan),
          current_end: accountPro.current_end,
          access_until: accountPro.access_until,
          cancel_at_period_end: accountPro.cancel_at_period_end,
          refunded: accountPro.active ? false : pro.refunded,
          ...((accountPro.gateway ?? pro.gateway) !== undefined
            ? { gateway: accountPro.gateway ?? pro.gateway ?? null }
            : {}),
        }
      : pro
  const sale = displayPro ? canBuyPro(displayPro) : false
  return (
    <section
      data-testid="upgrade-card"
      aria-label="Upgrade to Pro"
      className="flex flex-col gap-4 rounded-panel border border-line bg-surface-1 p-[22px] shadow-1 sm:flex-row sm:items-center sm:gap-[18px]"
    >
      <span className="grid size-14 shrink-0 place-items-center rounded-[11px] bg-[var(--fc-accent-soft)] text-accent-text">
        <Crown size={28} weight="fill" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[18px] leading-tight font-extrabold text-text">Ferrocast Pro</h3>
        <p className="mt-0.5 text-[15px] text-text-2">
          {displayPro && !sale
            ? proSummary(displayPro).text
            : `${FEATURES} Everything free stays free.`}
        </p>
      </div>
      {sale && (
        <Button variant="primary" className="shrink-0" onClick={toPlan}>
          Upgrade
        </Button>
      )}
    </section>
  )
}

/** The account's own sign-in: its email and signing out of this PC (or signing in). */
export function SignInGroup() {
  const account = useAccount()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [signing, setSigning] = useState(false)
  const failed = useAccountLoadFailed()
  // The account could not be read: the Account page says so, and offers a retry.
  if (!account && failed) return null
  if (!account) return <Skeleton className="h-24 rounded-panel" />
  if (account.state === 'off') return null
  const tile = (children: React.ReactNode, cls: string) => (
    <span className={cx('grid size-10 shrink-0 place-items-center rounded-[11px]', cls)}>
      {children}
    </span>
  )
  return (
    <Group title="Sign-in">
      {account.state === 'signed_in' ? (
        <>
          <Row
            icon={tile(
              <EnvelopeSimple size={21} aria-hidden="true" />,
              'bg-[var(--fc-accent-soft)] text-accent-text',
            )}
            label="Email"
            description="Used for receipts and sign-in."
            control={
              <span
                className="max-w-[260px] truncate text-[15px] font-semibold text-text"
                title={account.account?.email}
              >
                {account.account?.email}
              </span>
            }
          />
          <Row
            icon={tile(<SignOut size={21} aria-hidden="true" />, 'bg-danger/10 text-danger')}
            label="Sign out on this PC"
            description="Your scenes and settings stay here."
            control={
              <Button variant="outline" onClick={() => setAsking(true)}>
                Sign out
              </Button>
            }
          />
          <Row
            label="Sessions and other PCs"
            description="See where you are signed in."
            control={
              <a
                href={href({ name: 'account' })}
                className="text-[14.5px] font-semibold text-accent-text underline-offset-2 hover:underline"
              >
                Open Account
              </a>
            }
          />
        </>
      ) : account.state === 'pending' ? (
        <Row
          label="Finish signing in in your browser"
          description="This page updates by itself once you’re done."
          control={
            <>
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
            </>
          }
        />
      ) : account.state === 'disabled' ? (
        <Row
          label="This account is turned off"
          description={
            [account.error?.message, account.error?.hint].filter(Boolean).join(' ') ||
            'Write to support@clearcraftlabs.com and we’ll sort it out.'
          }
        />
      ) : (
        <Row
          label="Your Ferrocast account"
          description={
            account.error
              ? `${account.error.message} ${account.error.hint ?? ''}`.trim()
              : 'Optional. Keeps Pro on every PC and opens your dashboard on the web.'
          }
          control={
            <Button
              variant="primary"
              busy={signing}
              onClick={() => {
                setSigning(true)
                void startSignIn().finally(() => setSigning(false))
              }}
            >
              Sign in
            </Button>
          }
        />
      )}
      <Dialog
        open={asking}
        onClose={() => !busy && setAsking(false)}
        size="sm"
        title="Sign out of this device?"
        description="Everything free keeps working. Pro from this account stops on this PC until you sign in again."
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={() => {
                setBusy(true)
                void signOut()
                  .then((ok) => ok && setAsking(false))
                  .finally(() => setBusy(false))
              }}
            >
              Sign out
            </Button>
          </>
        }
      />
    </Group>
  )
}
