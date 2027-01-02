// One-click Studio macros launcher in the Studio tools bar.
// Loads automations when opened, highlights manual macros first, and lets the streamer trigger
// any enabled rule without leaving the Studio desk.

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowSquareOut, Lightning, Play } from '@phosphor-icons/react'
import { automationsApi, describeError, type Rule } from '@ferrocast/api'
import { Button, Skeleton, cx, toast } from '@ferrocast/ui'
import { useClient } from '../../../lib/hooks'
import { href } from '../../../lib/router'
import { stepWords } from '../../automations-settings'

export function MacrosPopover({ className }: { className: string }) {
  const client = useClient()
  const api = useMemo(() => automationsApi(client), [client])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [rules, setRules] = useState<Rule[]>([])
  const [error, setError] = useState<string | null>(null)
  const [runningId, setRunningId] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const genRef = useRef(0)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const gen = ++genRef.current
    setLoading(true)
    setError(null)
    api
      .list()
      .then((list) => {
        if (gen !== genRef.current) return
        setRules(list)
        setLoading(false)
      })
      .catch((e: unknown) => {
        if (gen !== genRef.current) return
        setError(describeError(e).message)
        setLoading(false)
      })
  }, [api, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  const runRule = async (r: Rule) => {
    setRunningId(r.id)
    try {
      await api.run(r.id)
      toast({ tone: 'ok', message: `${r.name} ran.` })
    } catch (e: unknown) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setRunningId((cur) => (cur === r.id ? null : cur))
    }
  }

  const enabled = rules.filter((r) => r.on)
  const quickMacros = enabled.filter((r) => r.when.type === 'manual')
  const otherRules = enabled.filter((r) => r.when.type !== 'manual')
  const manageHref = href({ name: 'settings', section: 'automations' })

  const renderRow = (r: Rule) => (
    <li
      key={r.id}
      className="flex items-center gap-2 rounded-control border border-line bg-surface-2 px-2.5 py-2"
    >
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate text-[13.5px] font-semibold text-text">{r.name}</p>
        <p className="m-0 truncate text-[12px] text-text-3">{r.then.map(stepWords).join(' · ')}</p>
      </div>
      <Button
        variant="secondary"
        size="xs"
        busy={runningId === r.id}
        disabled={runningId !== null && runningId !== r.id}
        icon={<Play size={12} weight="fill" />}
        aria-label={`Run ${r.name}`}
        onClick={() => void runRule(r)}
      >
        Run
      </Button>
    </li>
  )

  return (
    <div ref={wrapRef} className="relative flex">
      <button
        type="button"
        aria-label="Studio macros"
        title="Studio macros"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        className={cx(className, open && 'text-accent-text')}
        onClick={() => setOpen((v) => !v)}
      >
        <Lightning size={16} weight={open ? 'fill' : 'regular'} />
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Studio macros"
          className="absolute right-0 top-[calc(100%+6px)] z-50 w-72 max-w-[calc(100vw-24px)] rounded-card border border-line bg-surface-1 p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="m-0 text-[13.5px] font-bold text-text">Studio macros</h3>
            <a
              href={manageHref}
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent-text hover:underline"
            >
              Manage
              <ArrowSquareOut size={12} aria-hidden />
            </a>
          </div>
          {loading ? (
            <Skeleton className="h-20" />
          ) : error ? (
            <p role="alert" className="m-0 text-[13px] text-danger">
              {error}
            </p>
          ) : enabled.length === 0 ? (
            <div className="flex flex-col gap-2 py-2">
              <p className="m-0 text-[13px] text-text-2">
                No macros yet. Chain scene switches, mutes, replays, and markers into one click.
              </p>
              <a
                href={manageHref}
                onClick={() => setOpen(false)}
                className="text-[13px] font-semibold text-accent-text hover:underline"
              >
                Create a macro
              </a>
            </div>
          ) : (
            <div className="flex max-h-72 flex-col gap-3 overflow-y-auto">
              {quickMacros.length > 0 && (
                <section aria-label="Quick macros" className="flex flex-col gap-1.5">
                  <h4 className="m-0 text-[11.5px] font-bold uppercase tracking-wide text-text-3">
                    Quick macros
                  </h4>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {quickMacros.map(renderRow)}
                  </ul>
                </section>
              )}
              {otherRules.length > 0 && (
                <section aria-label="Other rules" className="flex flex-col gap-1.5">
                  <h4 className="m-0 text-[11.5px] font-bold uppercase tracking-wide text-text-3">
                    Other rules
                  </h4>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {otherRules.map(renderRow)}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
