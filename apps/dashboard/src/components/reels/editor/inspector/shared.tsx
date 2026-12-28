import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { MagnifyingGlass } from '@phosphor-icons/react'
import type {
  Colour,
  Ease,
  FontRef,
  ImportedMedia,
  PackView,
  ReelDoc,
  ReelsApi,
} from '@ferrocast/api'
import { Input, Segmented, Switch, cx } from '@ferrocast/ui'
import type { PushHistoryOptions } from '../../core/history'
import type { EditResult } from '../../core/ops'
import type { CopiedOverlayLook, CopiedTextLook } from '../panel-ops'

export type ApplyFn = (fn: (doc: ReelDoc) => EditResult, opts?: PushHistoryOptions) => EditResult

export const DEFAULT_COLOUR: Colour = {
  look: null,
  amount: 70,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
}

export const EASE_OPTIONS: { value: Ease; label: string }[] = [
  { value: 'in_out', label: 'Smooth' },
  { value: 'out', label: 'Out' },
  { value: 'linear', label: 'Linear' },
  { value: 'hold', label: 'Hold' },
]

/* -------------------------------------------------------------------------- */
/* Clipboard for copying item look                                            */
/* -------------------------------------------------------------------------- */

let copiedLook: CopiedOverlayLook | CopiedTextLook | null = null
const clipboardListeners = new Set<() => void>()

export function setCopiedItemLook(next: CopiedOverlayLook | CopiedTextLook | null): void {
  copiedLook = next
  for (const fn of clipboardListeners) fn()
}

export function useCopiedItemLook(): CopiedOverlayLook | CopiedTextLook | null {
  const [val, setVal] = useState(copiedLook)
  useEffect(() => {
    const fn = () => setVal(copiedLook)
    clipboardListeners.add(fn)
    return () => {
      clipboardListeners.delete(fn)
    }
  }, [])
  return val
}

/* -------------------------------------------------------------------------- */
/* Shared two-column control wrappers                                         */
/* -------------------------------------------------------------------------- */

export function SwitchRow({
  label,
  ariaLabel,
  checked,
  disabled,
  onChange,
}: {
  label: string
  ariaLabel?: string | undefined
  checked: boolean
  disabled?: boolean | undefined
  onChange: (next: boolean) => void
}) {
  return (
    <div className="re-ins-row">
      <span className="re-scrub-label">{label}</span>
      <div className="re-scrub-ctrl" style={{ justifyContent: 'flex-end' }}>
        <Switch
          checked={checked}
          hideLabel
          label={ariaLabel ?? label}
          {...(disabled !== undefined ? { disabled } : {})}
          onChange={onChange}
        />
      </div>
    </div>
  )
}

export function SegmentedRow<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: ReactNode }[]
  disabled?: boolean | undefined
  onChange: (next: T) => void
}) {
  return (
    <div className="re-ins-row">
      <span className="re-scrub-label">{label}</span>
      <Segmented
        label={label}
        size="sm"
        even
        value={value}
        options={options}
        {...(disabled !== undefined ? { disabled } : {})}
        onChange={onChange}
      />
    </div>
  )
}

export function formatMsShort(ms: number): string {
  const s = ms / 1000
  return s >= 10 ? `${s.toFixed(1)}s` : `${s.toFixed(2)}s`
}

/* -------------------------------------------------------------------------- */
/* Fonts catalog & live FontFace preview loader                               */
/* -------------------------------------------------------------------------- */

export interface FontChoice {
  key: string
  label: string
  ref: FontRef
  previewFamily: string
}

/** True when `now` has another value than `reset` for anything the reset would set. */
export function differs(now: object, reset: object): boolean {
  return Object.entries(reset).some(([key, value]) => {
    const cur = (now as Record<string, unknown>)[key]
    if (value && typeof value === 'object') return !cur || differs(cur, value)
    return (cur ?? null) !== (value ?? null)
  })
}

const loadedPreviewFaces = new Map<string, string>()

function ensurePreviewFont(api: ReelsApi | undefined, key: string, ref: FontRef): string {
  if (ref.kind === 'builtin') {
    if (ref.ref === 'Anton') return 'ReAnton, var(--fc-font-display), sans-serif'
    if (ref.ref === 'Mukta') return 'ReMukta, var(--fc-font-sans), sans-serif'
    return `${ref.ref}, sans-serif`
  }
  const existing = loadedPreviewFaces.get(key)
  if (existing) return existing
  const safeName = `fc-prev-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`
  if (!api) return `${safeName}, sans-serif`
  loadedPreviewFaces.set(key, `${safeName}, sans-serif`)
  if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
    try {
      const url =
        ref.kind === 'pack'
          ? (() => {
              const slash = ref.ref.indexOf('/')
              return slash > 0 ? api.packUrl(ref.ref.slice(0, slash), ref.ref.slice(slash + 1)) : ''
            })()
          : api.mediaUrl(ref.ref)
      if (url) {
        const ff = new FontFace(safeName, `url("${url}")`)
        void ff
          .load()
          .then((loaded) => {
            document.fonts?.add?.(loaded)
          })
          .catch(() => {})
      }
    } catch {
      // Ignore font load failures cleanly in headless/test DOM.
    }
  }
  return `${safeName}, sans-serif`
}

export function buildFontChoices(
  packs: readonly PackView[],
  imported: readonly ImportedMedia[],
  api?: ReelsApi,
): FontChoice[] {
  const out: FontChoice[] = [
    {
      key: 'builtin:Anton',
      label: 'Anton',
      ref: { kind: 'builtin', ref: 'Anton' },
      previewFamily: 'ReAnton, var(--fc-font-display), sans-serif',
    },
    {
      key: 'builtin:Mukta',
      label: 'Mukta',
      ref: { kind: 'builtin', ref: 'Mukta' },
      previewFamily: 'ReMukta, var(--fc-font-sans), sans-serif',
    },
  ]
  // A pack may bring a font the app has already: one row each.
  const known = new Set(out.map((c) => c.label))
  for (const p of packs) {
    if (p.state !== 'installed' && p.state !== 'update') continue
    for (const a of p.assets) {
      if (a.kind !== 'font' || known.has(a.family ?? a.title)) continue
      known.add(a.family ?? a.title)
      const ref: FontRef = { kind: 'pack', ref: `${p.id}/${a.path}` }
      const key = `pack:${ref.ref}`
      out.push({
        key,
        label: a.family ?? a.title,
        ref,
        previewFamily: ensurePreviewFont(api, key, ref),
      })
    }
  }
  for (const m of imported) {
    if (m.kind !== 'font') continue
    const ref: FontRef = { kind: 'import', ref: m.id }
    const key = `import:${m.id}`
    out.push({
      key,
      label: m.family ?? m.name,
      ref,
      previewFamily: ensurePreviewFont(api, key, ref),
    })
  }
  return out
}

export function SearchableFontPicker({
  id,
  label = 'Font',
  value,
  choices,
  onChange,
}: {
  id?: string
  label?: string
  value: FontRef
  choices: readonly FontChoice[]
  onChange: (next: FontRef) => void
}) {
  const [query, setQuery] = useState('')
  const curKey = `${value.kind}:${value.ref}`

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return choices
    return choices.filter((c) => c.label.toLowerCase().includes(q))
  }, [choices, query])

  return (
    <div className="re-font-wrap">
      <div className="re-pack-search-inline">
        <MagnifyingGlass size={13} aria-hidden="true" />
        <Input
          aria-label={`Search ${label.toLowerCase()}`}
          placeholder={`Search ${label.toLowerCase()}`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div id={id} role="listbox" aria-label={label} className="re-font-list">
        {filtered.length === 0 ? (
          <div className="re-font-empty">No matching fonts</div>
        ) : (
          filtered.map((c) => {
            const selected = c.key === curKey
            return (
              <button
                key={c.key}
                type="button"
                role="option"
                aria-selected={selected}
                className={cx('re-font-opt')}
                style={{ fontFamily: c.previewFamily }}
                onClick={() => onChange(c.ref)}
              >
                <span>{c.label}</span>
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
