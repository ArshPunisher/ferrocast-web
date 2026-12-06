// The bot in cloud mode (ferrocast docs/CLOUD.md §6): one switch. It speaks as your own
// channel account in the channels connected on the Cloud page, with the commands and timers
// on this page; Ferrocast's servers run it, so no PC needs to be on. The cloud bot is Pro
// only: without Pro the whole Bot page is the locked state below (the saved settings are kept
// on the servers and come back with Pro).

import { useState } from 'react'
import { Lock, Robot, Sparkle } from '@phosphor-icons/react'
import { cloudBotApi, describeError, type CloudBotView } from '@ferrocast/api'
import { Badge, ProBadge, Skeleton, Switch, toast } from '@ferrocast/ui'
import { LoadError, PageHeader, Panel } from '../Panel'
import { useClient, useResource } from '../../lib/hooks'
import { href } from '../../lib/router'

export function CloudModeBotPanel({ className }: { className?: string }) {
  const client = useClient()
  const view = useResource((c) => cloudBotApi(c).get())
  const [busy, setBusy] = useState(false)
  const toggle = async (on: boolean) => {
    setBusy(true)
    try {
      view.set(await cloudBotApi(client).setEnabled(on))
      toast({ tone: 'ok', message: on ? 'The bot is on in the cloud.' : 'The bot is off.' })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusy(false)
    }
  }
  const v: CloudBotView | null = view.data
  // YouTube (Pro) is bound to the account's subscription; its bot follows this page only
  // when no PC is linked (CLOUD.md §11).
  const yt = v?.youtube
  const ready = [
    ...(v?.channels.filter((c) => c.state === 'ready') ?? []).map((c) => ({
      key: c.platform,
      name: c.channel?.login ?? c.platform,
    })),
    ...(yt?.channel && yt.follows_this_page ? [{ key: 'youtube', name: yt.channel.title }] : []),
  ]
  return (
    <Panel
      {...(className ? { className } : {})}
      title="Run the bot in the cloud"
      description="It answers commands and posts timers as your own channel account, with your PC off."
    >
      {view.error ? (
        <LoadError error={view.error} onRetry={view.reload} />
      ) : !v ? (
        <Skeleton className="h-16" />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Robot
              size={22}
              weight="duotone"
              className="shrink-0 text-accent-text"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1 text-[15px] text-text-2">
              {ready.length === 0 ? (
                <>
                  Connect a channel on the{' '}
                  <a
                    className="font-semibold text-accent-text underline-offset-2 hover:underline"
                    href={href({ name: 'cloud' })}
                  >
                    Cloud page
                  </a>{' '}
                  first.
                </>
              ) : (
                <>
                  In{' '}
                  {ready.map((c, i) => (
                    <span key={c.key}>
                      {i > 0 ? ' and ' : ''}
                      <span className="font-semibold text-text">{c.name}</span>
                    </span>
                  ))}
                  ’s chat.
                </>
              )}
            </p>
            {v.enabled && <Badge tone="ok">On</Badge>}
            <Switch
              checked={v.enabled}
              disabled={busy || (ready.length === 0 && !v.enabled)}
              label="Bot on"
              hideLabel
              onChange={(on) => void toggle(on)}
            />
          </div>
          {yt?.channel && !yt.follows_this_page && (
            <p className="text-[14px] text-text-2" data-testid="cloud-bot-youtube-pc">
              On YouTube the bot uses the commands from the Ferrocast app on your PC. Change them
              there.
            </p>
          )}
          <p className="text-[13.5px] text-text-3">
            If the Ferrocast app on your PC is signed in to this account with its bot on, the cloud
            waits, so the two never answer twice.
          </p>
        </div>
      )}
    </Panel>
  )
}

/**
 * The Bot page of a cloud account without Pro: what Pro adds, where to get it, and that
 * nothing saved is lost. The PC's own bot is free and not on this page.
 */
export function CloudBotLocked() {
  return (
    <div>
      <PageHeader
        title="Bot"
        description="Commands and timers that answer chat for you, from Ferrocast’s servers."
      />
      <Panel id="cloud-bot-locked" title="The cloud bot is part of Pro" actions={<ProBadge />}>
        <div className="flex flex-col items-start gap-3" data-testid="cloud-bot-locked">
          <div className="flex items-start gap-3">
            <Lock
              size={22}
              weight="duotone"
              className="mt-0.5 shrink-0 text-accent-text"
              aria-hidden="true"
            />
            <p className="min-w-0 text-[15px] text-text-2">
              With Pro the bot answers your commands and posts your timers on Twitch and Kick with
              your PC off. Anything you saved is kept and comes back when you have Pro. The free
              Ferrocast app on your PC keeps its own bot.
            </p>
          </div>
          <a
            href={href({ name: 'plans' })}
            className="fc-press inline-flex h-9 items-center gap-1.5 rounded-control border border-line-strong bg-surface-3 px-3.5 text-[14.5px] font-semibold text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none max-sm:min-h-11"
          >
            <Sparkle size={15} aria-hidden="true" />
            See Pro plans
          </a>
        </div>
      </Panel>
    </div>
  )
}
