// The Alerts page: ONE alert editor. It opens the design that plays your alerts in the same
// editor as Designs > Open (events on the left with their on/off switches, the stage in the
// middle, the inspector on the right), plus what the page always had: Test, Send to stream and
// Clear queue. `#/alerts/<rule>` opens it on that rule's event.

import { useMemo, useState } from 'react'
import { DEFAULT_ALERT_ID } from '@ferrocast/designs'
import type { Design } from '@ferrocast/api'
import { Skeleton, toast } from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import { useClient, useResource } from '../lib/hooks'
import { eventForRule } from '../lib/event-switch'
import { AlertDesigner } from './Designer'

export function AlertsEditor({ ruleId }: { ruleId?: string | undefined }) {
  const client = useClient()
  const active = useResource((c) => c.activeAlertDesign(), [])
  // No design plays the alerts yet: the default built-in is the starting point.
  const id = active.data ? (active.data.design_id ?? DEFAULT_ALERT_ID) : null
  const res = useResource((c) => (id ? c.design(id) : Promise.resolve(null)), [id], {
    enabled: id !== null,
  })
  const rules = useResource((c) => c.alertRules(), [])
  // Bumped by Reload so the editor starts again from the latest copy (a plain save keeps it).
  const [epoch, setEpoch] = useState(0)
  const event = useMemo(() => {
    const rule = ruleId ? rules.data?.find((r) => r.id === ruleId) : undefined
    return rule ? (eventForRule(rule) ?? undefined) : undefined
  }, [rules.data, ruleId])

  const error = active.error ?? res.error ?? rules.error
  if (error)
    return (
      <LoadError
        error={error}
        onRetry={() => {
          active.reload()
          res.reload()
        }}
      />
    )
  const d = res.data
  if (!d || active.data === null || rules.data === null)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="aspect-video w-full" />
      </div>
    )
  if (d.kind !== 'alert')
    return <LoadError error={new Error('This is not an alert design.')} onRetry={res.reload} />

  const reloadLatest = async () => {
    res.set(await client.design(d.id))
    setEpoch((n) => n + 1)
  }
  // A built-in's copy starts playing your alerts, and the page opens on it.
  const adopt = async (copy: Design) => {
    try {
      await client.useDesign(copy.id)
    } catch {
      toast({
        tone: 'error',
        message: `Saved ${copy.name}, but your alerts still use the old design.`,
        hint: 'Open Designs and press Use on it.',
      })
    }
    active.set({ design_id: copy.id })
    res.set(copy)
  }
  return (
    <AlertDesigner
      key={`${d.id}:${epoch}`}
      design={d}
      onSaved={(x) => res.set(x)}
      onReload={reloadLatest}
      alerts={{ event, noActive: active.data.design_id === null, adopt, rules: rules.data }}
    />
  )
}
