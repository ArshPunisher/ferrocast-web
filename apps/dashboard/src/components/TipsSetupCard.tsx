// Home's nudge for streamers with no tip page yet: one line, one click to Tips, hide for good.
// Only on a PC (a phone or the cloud has no tip page to set up here).

import { useState } from 'react'
import { HandCoins, X } from '@phosphor-icons/react'
import { useResource } from '../lib/hooks'
import { isCloud } from '../lib/boot'
import { href } from '../lib/router'
import { useLive } from '../lib/store'

const KEY = 'fc-tips-card-hidden'

const hiddenForGood = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function TipsSetupCard() {
  const remote = useLive((s) => s.remote)
  const cloud = isCloud(useLive((s) => s.conn))
  const [hidden, setHidden] = useState(hiddenForGood)
  const off = hidden || !!remote || cloud
  const tips = useResource((c) => c.tips(), [], { enabled: !off })
  // A failed or loading check shows nothing: a nudge is never worth an error.
  if (off || !tips.data || tips.data.page_url !== null) return null
  return (
    <section
      aria-labelledby="tips-card-title"
      data-testid="tips-setup-card"
      className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3.5 rounded-panel border border-line bg-surface-1 py-3.5 pr-2 pl-4"
    >
      <HandCoins size={28} className="text-accent-text max-md:text-text-2" aria-hidden="true" />
      <div className="min-w-0">
        <h2 id="tips-card-title" className="text-[15.5px] font-semibold text-text">
          Let viewers tip you
        </h2>
        <p className="mt-0.5 text-[14.5px] text-text-2">
          Make a tip page. Money goes straight to your own Razorpay, Ko-fi or Stripe.{' '}
          <a
            href={href({ name: 'tips' })}
            className="inline-flex min-h-8 items-center rounded-[6px] font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none max-md:min-h-11 max-md:text-molten-text"
          >
            Set up tips
          </a>
        </p>
      </div>
      <button
        type="button"
        aria-label="Hide this"
        onClick={() => {
          try {
            localStorage.setItem(KEY, '1')
          } catch {
            // Private mode: it hides for this visit only.
          }
          setHidden(true)
        }}
        className="fc-press grid size-11 place-items-center rounded-control text-text-3 hover:bg-surface-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </section>
  )
}
