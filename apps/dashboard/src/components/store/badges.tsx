// The small labels a Store pack wears: how it measured on this PC, and what it is allowed to do.

import { Cpu, Gauge, LockKey, ShieldCheck } from '@phosphor-icons/react'
import type { StoreCategory, StoreItem } from '@ferrocast/api'
import { Badge, cx } from '@ferrocast/ui'
import type { LocalPerfReport } from '../../lib/store-perf'

export const KIND_LABEL: Record<StoreCategory, string> = {
  theme: 'Theme bundle',
  alert: 'Alert',
  widget: 'Widget',
  overlay: 'Overlay scene',
  plugin: 'Plugin / Shader',
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function PerfPill({ perf }: { perf: LocalPerfReport }) {
  const tone =
    perf.tier === 'light'
      ? 'bg-ok-soft text-ok border-transparent'
      : perf.tier === 'balanced'
        ? 'bg-accent-soft text-accent-text border-accent-line'
        : 'bg-warn-soft text-warn border-transparent'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums',
        tone,
      )}
      title={`Local benchmark on this PC: ${perf.summary}`}
    >
      <Gauge size={12} aria-hidden="true" />
      <span>
        {perf.score}/100 · {perf.label}
      </span>
    </span>
  )
}

export function SafetyBadge({ item }: { item: StoreItem }) {
  if (item.package.format === 'ferrodesign') {
    return (
      <Badge tone="neutral">
        <ShieldCheck size={12} aria-hidden="true" />
        <span>Pure data</span>
      </Badge>
    )
  }
  if (item.package.format === 'ferroalert') {
    return (
      <Badge tone="accent">
        <LockKey size={12} aria-hidden="true" />
        <span>Sandboxed</span>
      </Badge>
    )
  }
  return (
    <Badge tone="accent">
      <Cpu size={12} aria-hidden="true" />
      <span>{item.plugin_kind === 'effect' ? 'Shader (sandboxed)' : 'Plugin (sandboxed)'}</span>
    </Badge>
  )
}
