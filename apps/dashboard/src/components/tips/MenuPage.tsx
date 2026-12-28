import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChatCircleText, DotsSixVertical, Plus, SpeakerHigh } from '@phosphor-icons/react'
import { AnimatePresence, Reorder, motion, useDragControls, useReducedMotion } from 'motion/react'
import {
  TIP_MENU_CURRENCIES,
  TIP_MENU_LIMITS,
  cleanTipText,
  currencyDigits,
  describeError,
  formatMoney,
  majorToMinor,
  minorToMajorInput,
  normaliseTipMenuCurrency,
  razorpayMenuPageOk,
  razorpayMenuPageWarning,
  stripeMenuPageOk,
  stripeMenuPageWarning,
  tipMenuApi,
  tipMenuItemAvailable,
  tipMenuItemProblem,
  tipMenuThreeDecimalOk,
  type Media,
  type TipMenuItem,
  type TipMenuItemInput,
  type TipMenuKind,
  type TipMenuView,
  type TipSettings,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Field,
  InfoTip,
  Input,
  Segmented,
  Select,
  Skeleton,
  Switch,
  dismissToastByKey,
  toast,
} from '@ferrocast/ui'
import { MediaPicker } from '../MediaPicker'
import { LoadError } from '../Panel'
import { useClient, useResource } from '../../lib/hooks'
import {
  createMenuQueue,
  snapshotToView,
  type MenuQueue,
  type MenuRow,
  type MenuSnapshot,
} from './menu-queue'

const EASE = [0.22, 1, 0.36, 1] as const

interface EditorDraft {
  key: string
  isNew: boolean
  code?: string
  kind: TipMenuKind
  title: string
  price: string
  currency: string
  ask: string
  sound: string | null
  on: boolean
}

interface DraftErrors {
  title?: string
  price?: string
  ask?: string
  sound?: string
}

const RAZORPAY_INFO =
  'On your Razorpay Payment Page, add a text box named "Item" and name the amount box "Amount". Only pages.razorpay.com links work.'
const STRIPE_INFO =
  'Your link must be set to "Customers choose what to pay". Pick the currency it charges in.'

function currencyOptionsFor(current: string | null | undefined): string[] {
  const norm = current ? normaliseTipMenuCurrency(current) : ''
  const base = [...TIP_MENU_CURRENCIES]
  if (norm && !base.includes(norm as (typeof TIP_MENU_CURRENCIES)[number])) {
    return [norm, ...base]
  }
  return base
}

function emptyDraft(key: string, currency: string): EditorDraft {
  return {
    key,
    isNew: true,
    kind: 'ask',
    title: '',
    price: '',
    currency: normaliseTipMenuCurrency(currency) || 'INR',
    ask: '',
    sound: null,
    on: true,
  }
}

function draftFromItem(row: MenuRow): EditorDraft {
  return {
    key: row.key,
    isNew: false,
    code: row.item.code,
    kind: row.item.kind,
    title: row.item.title,
    price: minorToMajorInput(row.item.amount, row.item.currency),
    currency: row.item.currency,
    ask: row.item.ask ?? '',
    sound: row.item.sound,
    on: row.item.on,
  }
}

function previewItemFromDraft(draft: EditorDraft, fallback?: TipMenuItem): TipMenuItem | null {
  const title = cleanTipText(draft.title)
  if (!title || !draft.on) return null
  const cur = normaliseTipMenuCurrency(draft.currency) || fallback?.currency || 'INR'
  const parsed = majorToMinor(draft.price, cur)
  const amount =
    parsed !== null &&
    Number.isSafeInteger(parsed) &&
    parsed >= TIP_MENU_LIMITS.amountMin &&
    parsed <= TIP_MENU_LIMITS.amountMax
      ? parsed
      : fallback && fallback.currency === cur
        ? fallback.amount
        : 10 ** currencyDigits(cur)
  return {
    code: draft.code ?? fallback?.code ?? draft.key,
    kind: draft.kind,
    title,
    amount,
    currency: cur,
    ask: draft.kind === 'ask' ? cleanTipText(draft.ask) : null,
    on: draft.on,
    sound: draft.kind === 'sound' ? draft.sound : null,
  }
}

function MenuReorderItem({
  row,
  idx,
  total,
  editing,
  available,
  readOnly,
  reduce,
  reorderHintId,
  onSelect,
  onToggle,
  onMoveKey,
  onDragStart,
  onDragEnd,
  rowBtnRef,
  handleRef,
  children,
}: {
  row: MenuRow
  idx: number
  total: number
  editing: boolean
  available: boolean
  readOnly: boolean
  reduce: boolean
  reorderHintId: string
  onSelect: () => void
  onToggle: (on: boolean) => void
  onMoveKey: (delta: -1 | 1) => void
  onDragStart: () => void
  onDragEnd: () => void
  rowBtnRef: (el: HTMLButtonElement | null) => void
  handleRef: (el: HTMLButtonElement | null) => void
  children?: React.ReactNode
}) {
  const controls = useDragControls()
  const KindIcon = row.item.kind === 'ask' ? ChatCircleText : SpeakerHigh
  const kindLabel = row.item.kind === 'ask' ? 'Ask' : 'Sound'
  const priceText = formatMoney({ minor: row.item.amount, currency: row.item.currency })

  if (readOnly) {
    return (
      <li className="rounded-[12px] border border-line bg-surface-2 px-3 py-2.5">
        <div className="flex min-h-[44px] items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-text">
              {row.item.title}
              {!row.item.on && (
                <>
                  <span className="sr-only">, </span>
                  <span className="ml-2 text-[12px] font-normal text-text-3">Off</span>
                </>
              )}
            </p>
            {!available && (
              <div className="mt-1">
                <span className="sr-only">, </span>
                <Badge tone="warn" className="max-w-full truncate">
                  No page takes {row.item.currency}
                </Badge>
              </div>
            )}
          </div>
          <span className="sr-only">, </span>
          <div className="flex shrink-0 items-center gap-2 text-text-2">
            <span className="font-mono text-[13.5px] font-semibold text-text tabular-nums">
              {priceText}
            </span>
            <span className="sr-only">, </span>
            <KindIcon size={16} aria-hidden="true" className="text-icon" />
            <span className="sr-only">{kindLabel}</span>
          </div>
        </div>
      </li>
    )
  }

  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={controls}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      initial={reduce ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0 } }}
      transition={reduce ? { duration: 0 } : { duration: 0.2, ease: EASE }}
      className="rounded-[12px] border border-line bg-surface-2"
    >
      <div className="flex items-center gap-1 pr-3 pl-1">
        <button
          ref={handleRef}
          type="button"
          onPointerDown={(e) => controls.start(e)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              if (idx > 0) onMoveKey(-1)
            } else if (e.key === 'ArrowDown') {
              e.preventDefault()
              if (idx < total - 1) onMoveKey(1)
            }
          }}
          aria-label={`Reorder ${row.item.title}`}
          aria-describedby={reorderHintId}
          title="Drag or use arrow keys to reorder"
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-grab touch-none items-center justify-center rounded-[8px] text-icon hover:bg-surface-3 hover:text-text active:cursor-grabbing focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
        >
          <DotsSixVertical size={18} aria-hidden="true" />
        </button>

        <button
          ref={rowBtnRef}
          type="button"
          aria-expanded={editing}
          onClick={onSelect}
          className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2.5 rounded-[8px] px-1.5 py-2 text-left transition-colors duration-150 hover:bg-surface-3/60 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none"
        >
          <span className="block min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold text-text">
              {row.item.title}
            </span>
            {!available && (
              <span className="mt-1 block">
                <span className="sr-only">, </span>
                <Badge tone="warn" className="max-w-full truncate">
                  No page takes {row.item.currency}
                </Badge>
              </span>
            )}
          </span>
          <span className="sr-only">, </span>
          <span className="flex shrink-0 items-center gap-2 text-text-2">
            <span className="font-mono text-[13.5px] font-semibold text-text tabular-nums">
              {priceText}
            </span>
            <span className="sr-only">, </span>
            <KindIcon size={16} aria-hidden="true" className="text-icon" />
            <span className="sr-only">{kindLabel}</span>
          </span>
        </button>

        <div className="shrink-0 pl-1">
          <Switch
            checked={row.item.on}
            onChange={onToggle}
            hideLabel
            label={`${row.item.on ? 'Turn off' : 'Turn on'} ${row.item.title}`}
          />
        </div>
      </div>

      {children}
    </Reorder.Item>
  )
}

export function MenuPage({
  menu,
  loadVersion,
  loaded,
  error,
  hasPage,
  tips,
  defaultCurrency,
  readOnly,
  onRetry,
  onMenuChange,
  onPreviewChange,
  onProRequired,
}: {
  menu: TipMenuView | null
  /** Increments on each initial load / manual retry (so confirmed snapshot resets without clobbering optimistic saves). */
  loadVersion: number
  loaded: boolean
  error: unknown
  hasPage: boolean
  tips: TipSettings
  defaultCurrency: string
  readOnly: boolean
  onRetry: () => void
  onMenuChange: (next: TipMenuView) => void
  onPreviewChange: (next: TipMenuView) => void
  onProRequired?: () => void
}) {
  const client = useClient()
  const reduce = useReducedMotion() ?? false
  const reorderHintId = useId()
  const rzpWarnId = useId()
  const stripeWarnId = useId()

  const mediaRes = useResource((c) => c.media(), [], {
    enabled: hasPage && !readOnly,
  })
  const [uploadedMedia, setUploadedMedia] = useState<Media[]>([])
  const mediaList = useMemo(() => {
    const base = mediaRes.data ?? []
    const byId = new Map<string, Media>()
    for (const m of uploadedMedia) byId.set(m.id, m)
    for (const m of base) if (!byId.has(m.id)) byId.set(m.id, m)
    return Array.from(byId.values())
  }, [mediaRes.data, uploadedMedia])

  const mountedRef = useRef(true)
  const clientRef = useRef(client)
  clientRef.current = client
  const menuRef = useRef(menu)
  menuRef.current = menu
  const onMenuChangeRef = useRef(onMenuChange)
  onMenuChangeRef.current = onMenuChange
  const onProRequiredRef = useRef(onProRequired)
  onProRequiredRef.current = onProRequired

  const [editing, setEditing] = useState<EditorDraft | null>(null)
  const editingRef = useRef<EditorDraft | null>(null)
  editingRef.current = editing
  const [draftErrors, setDraftErrors] = useState<DraftErrors>({})
  const [announcement, setAnnouncement] = useState('')
  const lastDraftSaveRef = useRef<{ seq: number; draft: EditorDraft } | null>(null)

  const rowBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const handleRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const addBtnRef = useRef<HTMLButtonElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const priceInputRef = useRef<HTMLInputElement>(null)
  const askInputRef = useRef<HTMLInputElement>(null)
  const soundWrapRef = useRef<HTMLDivElement>(null)
  const pendingFocusRef = useRef<
    | { kind: 'title' }
    | { kind: 'row'; key: string }
    | { kind: 'handle'; key: string }
    | { kind: 'add' }
    | null
  >(null)

  const queueRef = useRef<MenuQueue | null>(null)
  const createQueueInstance = useCallback(
    (initial: TipMenuView | null) =>
      createMenuQueue(
        {
          save: (body) => tipMenuApi(clientRef.current).saveMenu(body),
          onChange: (snap) => {
            if (!mountedRef.current) return
            setSnapshot(snap)
          },
          onCommit: (view) => {
            if (!mountedRef.current) return
            onMenuChangeRef.current(view)
          },
          onAck: (confirmedSeq) => {
            if (!mountedRef.current) return
            if (lastDraftSaveRef.current && confirmedSeq >= lastDraftSaveRef.current.seq) {
              lastDraftSaveRef.current = null
            }
          },
          onRollback: ({ confirmed, confirmedSeq, dismissToastKeys, error: saveErr }) => {
            if (!mountedRef.current) return
            for (const k of dismissToastKeys) dismissToastByKey(k)
            const curEditing = editingRef.current
            if (curEditing && !curEditing.isNew) {
              const rolledRow = confirmed.rows.find((r) => r.key === curEditing.key)
              if (rolledRow && rolledRow.item.on !== curEditing.on) {
                setEditing((d) =>
                  d && !d.isNew && d.key === curEditing.key ? { ...d, on: rolledRow.item.on } : d,
                )
              }
            }
            const pendingDraft = lastDraftSaveRef.current
            if (pendingDraft && pendingDraft.seq > confirmedSeq) {
              lastDraftSaveRef.current = null
              if (!editingRef.current) {
                setDraftErrors({})
                setEditing(pendingDraft.draft)
                pendingFocusRef.current = { kind: 'title' }
              }
            }
            toast({
              tone: 'error',
              message: describeError(saveErr).message,
            })
          },
          onProRequired: () => {
            if (!mountedRef.current) return
            lastDraftSaveRef.current = null
            editingRef.current = null
            setEditing(null)
            setDraftErrors({})
            onProRequiredRef.current?.()
          },
          onDismissToasts: (keys) => {
            for (const k of keys) dismissToastByKey(k)
          },
          onLateError: (saveErr) => {
            toast({
              tone: 'error',
              message: `Your last menu change wasn't saved. ${describeError(saveErr).message}`,
            })
          },
        },
        initial,
      ),
    [],
  )

  if (!queueRef.current) {
    queueRef.current = createQueueInstance(menu)
  }

  const [snapshot, setSnapshot] = useState<MenuSnapshot>(() => queueRef.current!.snapshot())
  const rows = snapshot.rows
  const pages = snapshot.pages

  // With no page set up at all, one line says so: the same badge on every row would only repeat it.
  const anyPage =
    (razorpayMenuPageOk(tips.razorpay) && Boolean(pages.razorpay)) ||
    (stripeMenuPageOk(tips.stripe) && Boolean(pages.stripe))

  useEffect(() => {
    mountedRef.current = true
    if (queueRef.current?.isDisposed()) {
      queueRef.current = createQueueInstance(menuRef.current)
      setSnapshot(queueRef.current.snapshot())
    }
    return () => {
      mountedRef.current = false
      queueRef.current?.dispose()
    }
  }, [createQueueInstance])

  const prevClientRef = useRef(client)
  useEffect(() => {
    if (prevClientRef.current === client) return
    prevClientRef.current = client
    lastDraftSaveRef.current = null
    editingRef.current = null
    setEditing(null)
    setDraftErrors({})
    queueRef.current?.resetTransport((body) => tipMenuApi(client).saveMenu(body))
  }, [client])

  useEffect(() => {
    if (readOnly) {
      editingRef.current = null
      setEditing(null)
      setDraftErrors({})
    }
  }, [readOnly])

  // Sync only when parent finishes a fresh GET reload (not on optimistic parent echoes).
  const lastLoadVersionRef = useRef(loadVersion)
  const wasLoadedRef = useRef(loaded && menu !== null)
  useEffect(() => {
    if (!loaded || !menu) {
      wasLoadedRef.current = false
      return
    }
    const isFreshLoad = lastLoadVersionRef.current !== loadVersion || !wasLoadedRef.current
    lastLoadVersionRef.current = loadVersion
    wasLoadedRef.current = true
    if (!isFreshLoad) return
    lastDraftSaveRef.current = null
    editingRef.current = null
    setEditing(null)
    setDraftErrors({})
    queueRef.current?.load(menu)
  }, [loaded, loadVersion, menu])

  // Apply queued focus transitions cleanly after render.
  useEffect(() => {
    const target = pendingFocusRef.current
    if (!target) return
    pendingFocusRef.current = null
    if (target.kind === 'title') {
      titleInputRef.current?.focus()
    } else if (target.kind === 'row') {
      rowBtnRefs.current.get(target.key)?.focus()
    } else if (target.kind === 'handle') {
      handleRefs.current.get(target.key)?.focus()
    } else if (target.kind === 'add') {
      addBtnRef.current?.focus()
    }
  })

  // Emit live preview whenever rows, pages, or the inline editor draft changes.
  useEffect(() => {
    if (!loaded) return
    let previewItems = rows.map((r) => r.item)
    if (editing) {
      if (editing.isNew) {
        const candidate = previewItemFromDraft(editing)
        if (candidate) previewItems = [...previewItems, candidate]
      } else {
        previewItems = rows.map((r) => {
          if (r.key !== editing.key) return r.item
          const candidate = previewItemFromDraft(editing, r.item)
          if (candidate) return candidate
          // Editing an existing item turned off or with invalid draft still reflects on/off state.
          return { ...r.item, on: editing.on }
        })
      }
    }
    onPreviewChange({
      ...snapshotToView(snapshot),
      items: previewItems,
    })
  }, [editing, loaded, onPreviewChange, rows, snapshot])

  const handleToggle = (key: string, nextOn: boolean) => {
    queueRef.current?.toggle(key, nextOn)
    setEditing((d) => (d && !d.isNew && d.key === key ? { ...d, on: nextOn } : d))
  }

  const handleReorder = (nextOrder: MenuRow[]) => {
    queueRef.current?.stageReorder(nextOrder)
  }

  const handleMoveByKey = (idx: number, delta: -1 | 1) => {
    const moved = rows[idx]
    const nextIdx = idx + delta
    if (!moved || nextIdx < 0 || nextIdx >= rows.length) return
    pendingFocusRef.current = { kind: 'handle', key: moved.key }
    setAnnouncement(`Moved ${moved.item.title} to position ${nextIdx + 1} of ${rows.length}.`)
    queueRef.current?.moveRow(idx, delta)
  }

  const handleOpenRow = (row: MenuRow) => {
    if (editing && !editing.isNew && editing.key === row.key) {
      editingRef.current = null
      setEditing(null)
      setDraftErrors({})
      return
    }
    setDraftErrors({})
    const nextDraft = draftFromItem(row)
    editingRef.current = nextDraft
    setEditing(nextDraft)
  }

  const handleStartAdd = () => {
    const queue = queueRef.current
    if (!queue) return
    if (rows.length >= TIP_MENU_LIMITS.itemsMax) {
      toast({
        tone: 'error',
        message: `A menu can hold up to ${TIP_MENU_LIMITS.itemsMax} items.`,
      })
      return
    }
    const newKey = queue.nextKey()
    const inheritedCurrency = rows.at(-1)?.item.currency ?? defaultCurrency ?? 'INR'
    setDraftErrors({})
    const nextDraft = emptyDraft(newKey, inheritedCurrency)
    editingRef.current = nextDraft
    setEditing(nextDraft)
    pendingFocusRef.current = { kind: 'title' }
  }

  const handleSaveDraft = () => {
    const queue = queueRef.current
    if (!editing || !queue) return
    const cur = normaliseTipMenuCurrency(editing.currency)
    const digits = currencyDigits(cur)
    const trimmedTitle = cleanTipText(editing.title)
    const trimmedAsk = cleanTipText(editing.ask)
    const minor = majorToMinor(editing.price, cur)

    const rawPrice = editing.price.trim().replace(/,/g, '')
    const priceParts = /^(\d+)(?:\.(\d+))?$/.exec(rawPrice)
    const priceOverflowedSafeInt =
      minor === null &&
      priceParts !== null &&
      (priceParts[2]?.length ?? 0) <= digits &&
      /[1-9]/.test(rawPrice)

    const errors: DraftErrors = {}
    const titleLen = [...trimmedTitle].length
    if (titleLen < TIP_MENU_LIMITS.titleMin || titleLen > TIP_MENU_LIMITS.titleMax) {
      errors.title = `Title must be 1 to ${TIP_MENU_LIMITS.titleMax} characters.`
    }

    if (priceOverflowedSafeInt) {
      errors.price = 'Price is too high.'
    } else if (minor === null || minor < TIP_MENU_LIMITS.amountMin) {
      errors.price =
        digits === 0 ? 'Enter a whole number above zero.' : 'Enter a valid price above zero.'
    } else if (!Number.isSafeInteger(minor) || minor > TIP_MENU_LIMITS.amountMax) {
      errors.price = 'Price is too high.'
    } else if (!tipMenuThreeDecimalOk(minor, cur)) {
      errors.price = `${cur} amounts must end in 0 (multiples of 0.010).`
    }

    if (editing.kind === 'ask') {
      if ([...trimmedAsk].length > TIP_MENU_LIMITS.askMax) {
        errors.ask = `Ask prompt can be up to ${TIP_MENU_LIMITS.askMax} characters.`
      }
    } else if (!editing.sound || !editing.sound.trim()) {
      errors.sound = 'Pick an uploaded sound.'
    }

    const candidate: TipMenuItemInput = {
      kind: editing.kind,
      title: trimmedTitle,
      amount: minor ?? -1,
      currency: cur,
      ...(editing.kind === 'ask' ? { ask: trimmedAsk } : { sound: editing.sound }),
      on: editing.on,
    }
    const fallbackProblem = tipMenuItemProblem(candidate)
    if (fallbackProblem) {
      if (fallbackProblem.field === 'title' && !errors.title) {
        errors.title = fallbackProblem.message
      } else if (
        (fallbackProblem.field === 'amount' || fallbackProblem.field === 'currency') &&
        !errors.price
      ) {
        errors.price = fallbackProblem.message
      } else if (fallbackProblem.field === 'ask' && !errors.ask) {
        errors.ask = fallbackProblem.message
      } else if (fallbackProblem.field === 'sound' && !errors.sound) {
        errors.sound = fallbackProblem.message
      }
    }

    if (errors.title || errors.price || errors.ask || errors.sound) {
      setDraftErrors(errors)
      if (errors.title) titleInputRef.current?.focus()
      else if (errors.price) priceInputRef.current?.focus()
      else if (errors.ask) askInputRef.current?.focus()
      else if (errors.sound) soundWrapRef.current?.querySelector('select')?.focus()
      return
    }

    const liveRow = !editing.isNew ? queue.getRow(editing.key) : undefined
    const currentCode = liveRow?.item.code ?? editing.code ?? ''
    const currentOn = liveRow ? liveRow.item.on : editing.on
    const committedItem: TipMenuItem = {
      code: currentCode,
      kind: editing.kind,
      title: trimmedTitle,
      amount: minor!,
      currency: cur,
      ask: editing.kind === 'ask' ? trimmedAsk : null,
      on: currentOn,
      sound: editing.kind === 'sound' ? editing.sound : null,
    }
    const submittedDraft: EditorDraft = {
      ...editing,
      on: currentOn,
      ...(currentCode ? { code: currentCode } : {}),
    }

    pendingFocusRef.current = { kind: 'row', key: editing.key }
    editingRef.current = null
    setEditing(null)
    setDraftErrors({})

    const seq = queue.saveItem(editing.key, committedItem, { isNew: editing.isNew })
    lastDraftSaveRef.current = { seq, draft: submittedDraft }
  }

  const handleDelete = (row: MenuRow, idx: number) => {
    const queue = queueRef.current
    if (!queue) return
    const remainingRows = rows.filter((r) => r.key !== row.key)
    const nextFocusRow = remainingRows[idx] ?? remainingRows[idx - 1] ?? null
    pendingFocusRef.current = nextFocusRow
      ? { kind: 'row', key: nextFocusRow.key }
      : { kind: 'add' }

    if (lastDraftSaveRef.current?.draft.key === row.key) {
      lastDraftSaveRef.current = null
    }
    editingRef.current = null
    setEditing(null)
    setDraftErrors({})

    const { deleted } = queue.deleteRow(row.key)
    if (!deleted) return

    const deletedTitle = row.item.title
    toast({
      tone: 'info',
      message: `Removed "${deletedTitle}"`,
      key: deleted.toastKey,
      action: {
        label: 'Undo',
        run: () => {
          if (!mountedRef.current) return
          const res = queue.undoDelete(deleted)
          if (!res.ok && res.reason === 'limit') {
            toast({
              tone: 'error',
              message: `A menu can hold up to ${TIP_MENU_LIMITS.itemsMax} items.`,
            })
          }
        },
      },
    })
  }

  const handlePageCurrency = (provider: 'razorpay' | 'stripe', value: string) => {
    queueRef.current?.setPageCurrency(provider, value ? normaliseTipMenuCurrency(value) : null)
  }

  if (error) {
    return <LoadError error={error} onRetry={onRetry} />
  }

  if (!loaded) {
    return (
      <div className="space-y-2.5" aria-busy="true" aria-label="Loading menu">
        <Skeleton className="h-[60px] w-full rounded-[12px]" />
        <Skeleton className="h-[60px] w-full rounded-[12px]" />
        <Skeleton className="h-[60px] w-full rounded-[12px]" />
      </div>
    )
  }

  if (!hasPage) {
    return (
      <p className="text-sm text-text-2" data-testid="menu-no-page">
        Create your tip page first.
      </p>
    )
  }

  const rzpWarning = tips.razorpay ? razorpayMenuPageWarning(tips.razorpay) : null
  const stripeWarning = tips.stripe ? stripeMenuPageWarning(tips.stripe) : null

  return (
    <div className="space-y-5">
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
      <span id={reorderHintId} className="sr-only">
        Drag or use up and down arrow keys to reorder.
      </span>

      {rows.length > 0 && !anyPage && (
        <p className="text-[13px] font-medium text-warn-text" data-testid="menu-no-usable-page">
          Viewers can't use the menu until a page below is set up.
        </p>
      )}

      {rows.length === 0 && !editing?.isNew ? (
        readOnly ? (
          <p className="text-sm text-text-2">No menu items yet.</p>
        ) : (
          <Button
            ref={addBtnRef}
            variant="secondary"
            onClick={handleStartAdd}
            className="min-h-[44px] w-full"
          >
            <Plus size={15} weight="bold" aria-hidden="true" />
            Add item
          </Button>
        )
      ) : (
        <div className="space-y-2.5">
          {readOnly ? (
            <ul className="space-y-2.5">
              {rows.map((row, idx) => (
                <MenuReorderItem
                  key={row.key}
                  row={row}
                  idx={idx}
                  total={rows.length}
                  editing={false}
                  available={!anyPage || tipMenuItemAvailable(row.item, pages, tips)}
                  readOnly
                  reduce={reduce}
                  reorderHintId={reorderHintId}
                  onSelect={() => {}}
                  onToggle={() => {}}
                  onMoveKey={() => {}}
                  onDragStart={() => {}}
                  onDragEnd={() => {}}
                  rowBtnRef={() => {}}
                  handleRef={() => {}}
                />
              ))}
            </ul>
          ) : (
            <Reorder.Group axis="y" values={rows} onReorder={handleReorder} className="space-y-2.5">
              <AnimatePresence initial={false}>
                {rows.map((row, idx) => {
                  const isOpen = editing !== null && !editing.isNew && editing.key === row.key
                  return (
                    <MenuReorderItem
                      key={row.key}
                      row={row}
                      idx={idx}
                      total={rows.length}
                      editing={isOpen}
                      available={!anyPage || tipMenuItemAvailable(row.item, pages, tips)}
                      readOnly={false}
                      reduce={reduce}
                      reorderHintId={reorderHintId}
                      onSelect={() => handleOpenRow(row)}
                      onToggle={(on) => handleToggle(row.key, on)}
                      onMoveKey={(delta) => handleMoveByKey(idx, delta)}
                      onDragStart={() => queueRef.current?.beginDrag()}
                      onDragEnd={() => queueRef.current?.endDrag()}
                      rowBtnRef={(el) => {
                        if (el) rowBtnRefs.current.set(row.key, el)
                        else rowBtnRefs.current.delete(row.key)
                      }}
                      handleRef={(el) => {
                        if (el) handleRefs.current.set(row.key, el)
                        else handleRefs.current.delete(row.key)
                      }}
                    >
                      <AnimatePresence initial={false}>
                        {isOpen && editing && (
                          <motion.div
                            key="editor"
                            initial={reduce ? false : { opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, transition: { duration: 0 } }}
                            transition={reduce ? { duration: 0 } : { duration: 0.18, ease: EASE }}
                            className="border-t border-line px-3.5 py-3.5"
                          >
                            <ItemEditorFields
                              draft={editing}
                              errors={draftErrors}
                              mediaList={mediaList}
                              titleInputRef={titleInputRef}
                              priceInputRef={priceInputRef}
                              askInputRef={askInputRef}
                              soundWrapRef={soundWrapRef}
                              onChange={(next) => {
                                editingRef.current = next
                                setEditing(next)
                                setDraftErrors({})
                              }}
                              onMediaUploaded={(m) =>
                                setUploadedMedia((prev) => [
                                  m,
                                  ...prev.filter((x) => x.id !== m.id),
                                ])
                              }
                              onSave={handleSaveDraft}
                              onDelete={() => handleDelete(row, idx)}
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </MenuReorderItem>
                  )
                })}
              </AnimatePresence>
            </Reorder.Group>
          )}

          <AnimatePresence initial={false}>
            {editing?.isNew && !readOnly && (
              <motion.div
                key={editing.key}
                initial={reduce ? false : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0 } }}
                transition={reduce ? { duration: 0 } : { duration: 0.18, ease: EASE }}
                className="rounded-[12px] border border-line bg-surface-2 px-3.5 py-3.5"
              >
                <ItemEditorFields
                  draft={editing}
                  errors={draftErrors}
                  mediaList={mediaList}
                  titleInputRef={titleInputRef}
                  priceInputRef={priceInputRef}
                  askInputRef={askInputRef}
                  soundWrapRef={soundWrapRef}
                  onChange={(next) => {
                    editingRef.current = next
                    setEditing(next)
                    setDraftErrors({})
                  }}
                  onMediaUploaded={(m) =>
                    setUploadedMedia((prev) => [m, ...prev.filter((x) => x.id !== m.id)])
                  }
                  onSave={handleSaveDraft}
                  onDelete={() => {
                    editingRef.current = null
                    setEditing(null)
                    setDraftErrors({})
                    pendingFocusRef.current = { kind: 'add' }
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {!readOnly && !editing?.isNew && (
            <Button
              ref={addBtnRef}
              variant="secondary"
              onClick={handleStartAdd}
              disabled={rows.length >= TIP_MENU_LIMITS.itemsMax}
              className="min-h-[44px] w-full"
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              Add item
            </Button>
          )}
        </div>
      )}

      {(tips.razorpay || tips.stripe) && (
        <section
          aria-labelledby="menu-pages-heading"
          className="space-y-3 border-t border-line pt-4"
        >
          <h3 id="menu-pages-heading" className="text-[14px] font-semibold text-text">
            Pages
          </h3>

          {tips.razorpay && (
            <div className="space-y-1.5 rounded-[12px] border border-line bg-surface-2 px-3 py-2.5">
              <div className="flex min-h-[44px] items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-1">
                  <span className="text-[14px] font-medium text-text">Razorpay</span>
                  <InfoTip label="About Razorpay menu page">{RAZORPAY_INFO}</InfoTip>
                </div>
                {readOnly ? (
                  <span className="font-mono text-[13.5px] font-medium text-text-2">
                    {pages.razorpay ?? 'Not set'}
                  </span>
                ) : (
                  <div className="w-[108px] shrink-0">
                    <Select
                      aria-label="Razorpay currency"
                      aria-describedby={rzpWarning ? rzpWarnId : undefined}
                      value={pages.razorpay ?? ''}
                      onChange={(e) => handlePageCurrency('razorpay', e.target.value)}
                      className="h-11"
                    >
                      <option value="">Off</option>
                      {currencyOptionsFor(pages.razorpay).map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
              {rzpWarning && (
                <p id={rzpWarnId} className="text-[12.5px] font-medium text-warn-text">
                  {rzpWarning}
                </p>
              )}
            </div>
          )}

          {tips.stripe && (
            <div className="space-y-1.5 rounded-[12px] border border-line bg-surface-2 px-3 py-2.5">
              <div className="flex min-h-[44px] items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-1">
                  <span className="text-[14px] font-medium text-text">Stripe</span>
                  <InfoTip label="About Stripe menu link">{STRIPE_INFO}</InfoTip>
                </div>
                {readOnly ? (
                  <span className="font-mono text-[13.5px] font-medium text-text-2">
                    {pages.stripe ?? 'Not set'}
                  </span>
                ) : (
                  <div className="w-[108px] shrink-0">
                    <Select
                      aria-label="Stripe currency"
                      aria-describedby={stripeWarning ? stripeWarnId : undefined}
                      value={pages.stripe ?? ''}
                      onChange={(e) => handlePageCurrency('stripe', e.target.value)}
                      className="h-11"
                    >
                      <option value="">Off</option>
                      {currencyOptionsFor(pages.stripe).map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
              {stripeWarning && (
                <p id={stripeWarnId} className="text-[12.5px] font-medium text-warn-text">
                  {stripeWarning}
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

function ItemEditorFields({
  draft,
  errors,
  mediaList,
  titleInputRef,
  priceInputRef,
  askInputRef,
  soundWrapRef,
  onChange,
  onMediaUploaded,
  onSave,
  onDelete,
}: {
  draft: EditorDraft
  errors: DraftErrors
  mediaList: Media[]
  titleInputRef: React.RefObject<HTMLInputElement | null>
  priceInputRef: React.RefObject<HTMLInputElement | null>
  askInputRef: React.RefObject<HTMLInputElement | null>
  soundWrapRef: React.RefObject<HTMLDivElement | null>
  onChange: (next: EditorDraft) => void
  onMediaUploaded: (m: Media) => void
  onSave: () => void
  onDelete: () => void
}) {
  const digits = currencyDigits(normaliseTipMenuCurrency(draft.currency))
  const currencies = currencyOptionsFor(draft.currency)
  const soundErrId = useId()

  useLayoutEffect(() => {
    const sel = soundWrapRef.current?.querySelector('select')
    if (!sel) return
    if (errors.sound) {
      sel.setAttribute('aria-invalid', 'true')
      sel.setAttribute('aria-describedby', soundErrId)
    } else {
      sel.removeAttribute('aria-invalid')
      if (sel.getAttribute('aria-describedby') === soundErrId) {
        sel.removeAttribute('aria-describedby')
      }
    }
  }, [errors.sound, soundErrId, draft.kind, draft.sound, soundWrapRef])

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
      className="space-y-3.5"
    >
      <Segmented<TipMenuKind>
        label="Item type"
        even
        value={draft.kind}
        onChange={(kind) => onChange({ ...draft, kind })}
        options={[
          { value: 'ask', label: 'Ask' },
          { value: 'sound', label: 'Sound' },
        ]}
        className="[&>label]:min-h-[44px]"
      />

      <Field label="Title" error={errors.title ?? null}>
        {(p) => (
          <Input
            {...p}
            ref={titleInputRef}
            value={draft.title}
            maxLength={TIP_MENU_LIMITS.titleMax}
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
            placeholder="Pick the next game"
            className="h-11"
          />
        )}
      </Field>

      <Field label="Price" error={errors.price ?? null}>
        {(p) => (
          <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
            <Input
              {...p}
              ref={priceInputRef}
              value={draft.price}
              inputMode={digits > 0 ? 'decimal' : 'numeric'}
              onChange={(e) => onChange({ ...draft, price: e.target.value })}
              placeholder={digits === 0 ? '500' : digits === 3 ? '1.500' : '150'}
              aria-label="Price"
              className="h-11"
            />
            <Select
              aria-label="Currency"
              value={normaliseTipMenuCurrency(draft.currency)}
              onChange={(e) => onChange({ ...draft, currency: e.target.value })}
              className="h-11"
            >
              {currencies.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </Select>
          </div>
        )}
      </Field>

      {draft.kind === 'ask' ? (
        <Field label="What to ask for" error={errors.ask ?? null}>
          {(p) => (
            <Input
              {...p}
              ref={askInputRef}
              value={draft.ask}
              maxLength={TIP_MENU_LIMITS.askMax}
              onChange={(e) => onChange({ ...draft, ask: e.target.value })}
              placeholder="Your game ID"
              className="h-11"
            />
          )}
        </Field>
      ) : (
        <div ref={soundWrapRef} className="space-y-1">
          <MediaPicker
            kind="sound"
            builtins={false}
            label="Sound"
            value={draft.sound}
            media={mediaList}
            onChange={(sound) => onChange({ ...draft, sound })}
            onUploaded={onMediaUploaded}
          />
          {errors.sound && (
            <p id={soundErrId} className="text-[12.5px] font-medium text-danger-text" role="alert">
              {errors.sound}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <Button type="submit" className="min-h-[44px]">
          Save
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onDelete}
          className="min-h-[44px] text-text-3 hover:text-danger-text"
        >
          Delete
        </Button>
      </div>
    </form>
  )
}
