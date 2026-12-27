// Home's welcome strip once Pro is on: three things worth setting up, one click each.
// Dismissable (remembered per subscription); arrives once with the unlock, still after that.

import { useContext, useEffect, useState } from 'react'
import { MotionConfigContext, motion, useReducedMotion } from 'motion/react'
import { CaretRight, CloudArrowUp, DiscordLogo, Robot, X, type Icon } from '@phosphor-icons/react'
import type { ProView } from '@ferrocast/api'
import { SparkMark } from '@ferrocast/ui'
import { href, type Route } from '../../lib/router'
import { useAccount, useAccountAt } from '../../lib/account-status'
import { accountProOf, effectivePro } from '../../lib/effective-pro'
import {
  PRO_UNLOCKED_EVENT,
  dismissWelcome,
  useProLiveAt,
  useProStatus,
  welcomeDismissed,
} from '../../lib/pro-status'

const STEPS: { icon: Icon; label: string; route: Route; feature: keyof ProView['features'] }[] = [
  { icon: Robot, label: 'Cloud bot', route: { name: 'bot' }, feature: 'cloud_bot' },
  {
    icon: DiscordLogo,
    label: 'Discord roles',
    route: { name: 'settings', section: 'discord' },
    feature: 'discord',
  },
  {
    icon: CloudArrowUp,
    label: 'Backups',
    route: { name: 'settings', section: 'data' },
    feature: 'backups',
  },
]

export function ProWelcome() {
  const rawPro = useProStatus()
  const proLiveAt = useProLiveAt()
  const account = useAccount()
  const accountAt = useAccountAt()
  const pro = effectivePro(rawPro, accountProOf(account), { proLiveAt, accountAt })
  const osReduce = useReducedMotion()
  const motionConfig = useContext(MotionConfigContext)
  const reduce = motionConfig.reducedMotion === 'always' || Boolean(osReduce)
  const [hidden, setHidden] = useState(false)
  const [arrive, setArrive] = useState(false)
  useEffect(() => {
    const on = () => setArrive(true)
    window.addEventListener(PRO_UNLOCKED_EVENT, on)
    return () => window.removeEventListener(PRO_UNLOCKED_EVENT, on)
  }, [])
  if (!pro?.active || hidden || welcomeDismissed(pro)) return null
  // Only what this relay has (a step that leads nowhere is worse than none).
  const steps = STEPS.filter((s) => pro.features[s.feature])
  if (steps.length === 0) return null
  return (
    <motion.section
      key={arrive ? 'arrive' : 'still'}
      aria-labelledby="pro-welcome"
      data-testid="pro-welcome"
      initial={arrive ? (reduce ? { opacity: 0 } : { opacity: 0, y: -6 }) : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduce ? 0 : 0.32,
        delay: reduce ? 0 : 0.16,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center overflow-hidden rounded-panel border border-line bg-surface-1 shadow-1 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-3.5 md:overflow-visible md:bg-transparent md:bg-[linear-gradient(90deg,color-mix(in_srgb,var(--fc-brand-molten)_12%,transparent),var(--fc-accent-soft))] md:py-3.5 md:pr-2 md:pl-4 md:shadow-none"
    >
      <SparkMark size={34} className="max-md:hidden md:col-start-1 md:row-span-2 md:self-center" />
      <h2
        id="pro-welcome"
        className="min-w-0 py-3 pl-4 text-[14.5px] font-semibold text-text md:col-start-2 md:row-start-1 md:self-end md:p-0 md:text-[15.5px]"
      >
        Pro is on. {steps.length === 3 ? 'Three things' : 'A few things'} worth setting up
        <span className="max-md:hidden">:</span>
      </h2>
      <button
        type="button"
        aria-label="Hide this"
        onClick={() => {
          dismissWelcome(pro)
          setHidden(true)
        }}
        className="fc-press mr-1 inline-flex size-11 items-center justify-center rounded-control text-icon hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none md:col-start-3 md:row-span-2 md:mr-0 md:size-9 md:self-start md:focus-visible:shadow-[var(--fc-focus)]"
      >
        <X size={16} />
      </button>
      <ul className="col-span-full flex flex-col divide-y divide-line border-t border-line md:col-span-1 md:col-start-2 md:row-start-2 md:mt-1 md:flex-row md:flex-wrap md:gap-x-4 md:gap-y-1.5 md:divide-y-0 md:border-t-0">
        {steps.map((s) => (
          <li key={s.label} className="min-w-0">
            <a
              href={href(s.route)}
              className="flex min-h-[44px] w-full items-center gap-3 px-4 py-2.5 text-[15px] font-medium text-text hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none md:inline-flex md:min-h-0 md:w-auto md:gap-1.5 md:rounded-[6px] md:px-0 md:py-0 md:text-[14.5px] md:text-text-2 md:hover:bg-transparent md:hover:text-text md:focus-visible:shadow-[var(--fc-focus)]"
            >
              <s.icon
                size={18}
                className="shrink-0 text-text-2 md:size-4 md:text-accent-text"
                aria-hidden
              />
              <span className="min-w-0 flex-1">{s.label}</span>
              <CaretRight size={16} className="shrink-0 text-text-3 md:hidden" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </motion.section>
  )
}
