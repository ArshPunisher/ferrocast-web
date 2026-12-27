import {
  forwardRef,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react'
import { AnimatePresence, MotionConfigContext, motion, useReducedMotion } from 'motion/react'
import { X, CheckCircle, WarningCircle, Info } from '@phosphor-icons/react'
import { cx } from '../cx'
import { InfoLine } from './infotip'
import { notifyPreviewOverlays, usePreviewHole } from './preview-overlay-registry'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  /** `xl`: most of the screen (a big picker), its body filling the height. */
  /** `wide`: a settings window (wide, a steady height so pages don't jump). */
  size?: 'sm' | 'md' | 'lg' | 'wide' | 'xl' | 'gallery'
  /** The content lays itself out edge to edge and scrolls its own parts. */
  flush?: boolean
  /** Bottom sheet on phones, centred card above 640 px. */
  sheetOnMobile?: boolean
  /** No heading band and no Close button of its own: the content draws both (the Store's pack
   *  window). Escape, the backdrop and the focus trap still close it. Pair with `size="gallery"`. */
  bare?: boolean
  /** The Studio's compact look (owner's pick, design A, 10 Nov): a grey heading band, a
   *  smaller title, tighter padding, small corners. */
  compact?: boolean
  /** Optional class overrides for the dialog panel container. */
  panelClassName?: string | undefined
}

/** Open dialogs; the page under them doesn't scroll while any is open. */
let scrollLocks = 0

/** Stops the page behind a dialog scrolling (wheel and touch scroll chain to it otherwise). */
const RAISE_TOASTS = 'fc:raise-toasts'

/**
 * Opens and closes a native modal for `open`, and keeps what the page expects of one:
 * - focus goes where `focusInside` says, and comes back to whatever had it before the dialog
 *   opened when it closes (by Escape, a button or being removed), not to the page's start;
 * - the notifications are put above the new backdrop, so a toast already showing is not left
 *   dimmed and unclickable behind it.
 */
/**
 * Runs a focus move, then tries again on the next frames while focus is still
 * nowhere (on the page body). WebKit ignores focus() while a new stylesheet
 * loads (a screen's code fetched in the background), which lost keyboard
 * focus when a dialog opened or closed at that moment.
 */
function focusWithRetry(move: () => void, tries = 10) {
  move()
  if (tries <= 0 || typeof requestAnimationFrame !== 'function') return
  if (document.activeElement && document.activeElement !== document.body) return
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return
    focusWithRetry(move, tries - 1)
  })
}

/**
 * The last element that had focus. A field with React's autoFocus inside a
 * dialog that is about to open can knock focus to the page body first (WebKit,
 * while a stylesheet loads); the dialog then returns focus here instead.
 */
let lastFocused: HTMLElement | null = null
if (typeof document !== 'undefined') {
  document.addEventListener(
    'focusin',
    (e) => {
      if (e.target instanceof HTMLElement && !e.target.closest('dialog[open]'))
        lastFocused = e.target
    },
    true,
  )
}

function useModalLifecycle(
  ref: RefObject<HTMLDialogElement | null>,
  open: boolean,
  focusInside: (d: HTMLDialogElement) => void,
) {
  const opener = useRef<HTMLElement | null>(null)
  const shown = useRef(false)
  const restore = () => {
    const o = opener.current
    opener.current = null
    shown.current = false
    if (o && o.isConnected)
      focusWithRetry(() => {
        if (o.isConnected) o.focus({ preventScroll: true })
      })
  }
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      const a = document.activeElement
      opener.current =
        a instanceof HTMLElement && a !== document.body
          ? a
          : lastFocused?.isConnected
            ? lastFocused
            : null
      shown.current = true
      d.showModal()
      window.dispatchEvent(new Event(RAISE_TOASTS))
      focusWithRetry(() => {
        if (d.open) focusInside(d)
      })
    }
    if (!open && d.open) {
      d.close()
      restore()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // Removed while open (a parent that stops rendering it): the same way back.
  useEffect(
    () => () => {
      if (shown.current) restore()
    },
    [],
  )
}

export function lockPageScroll(): () => void {
  const root = document.documentElement
  if (scrollLocks++ === 0) {
    // Keeps the scrollbar's space, so the page doesn't shift sideways.
    if (root.scrollHeight > root.clientHeight) root.dataset.scrollGutter = 'stable'
    root.dataset.scrollLock = 'true'
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (--scrollLocks === 0) {
      delete root.dataset.scrollLock
      delete root.dataset.scrollGutter
    }
  }
}

/**
 * Effective reduced-motion preference: true when `<MotionConfig reducedMotion="always">`
 * (the dashboard's Accessibility toggle) or OS `prefers-reduced-motion: reduce` is active.
 */
function useMotionReduced(): boolean {
  const osReduce = useReducedMotion()
  const config = useContext(MotionConfigContext)
  if (config.reducedMotion === 'always') return true
  return Boolean(osReduce)
}

/**
 * Native <dialog> (focus trap, Escape, inert background for free) with a short scale-in.
 * Opens from the centre: dialogs are not anchored to a trigger.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  flush = false,
  sheetOnMobile = true,
  compact = false,
  bare = false,
  panelClassName,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const reduce = useMotionReduced()
  usePreviewHole(panel, { active: open, deps: [size, compact] })
  // Opening a dialog moves focus to its first button, which then shows a focus ring on Close
  // though nothing was typed. A field marked for it gets focus (React's autoFocus runs while the
  // dialog is still closed, so it can't); else the panel itself, so Tab starts at the top and
  // nothing is ringed.
  useModalLifecycle(ref, open, (d) => {
    const field = d.querySelector<HTMLElement>('[data-autofocus]')
    if (field) field.focus({ preventScroll: true })
    else panel.current?.focus({ preventScroll: true })
  })
  useEffect(() => (open ? lockPageScroll() : undefined), [open])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      onClose()
    }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [onClose])
  const width =
    size === 'sm'
      ? 'sm:max-w-md'
      : size === 'lg'
        ? 'sm:max-w-3xl'
        : size === 'wide'
          ? 'sm:max-w-[min(1080px,94vw)] sm:h-[min(780px,90dvh)]'
          : size === 'gallery'
            ? 'sm:max-w-[min(1240px,94vw)] min-[900px]:h-[min(780px,92dvh)]'
            : size === 'xl'
              ? 'sm:max-w-[min(1280px,92vw)] sm:h-[min(860px,88dvh)]'
              : 'sm:max-w-xl'
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      className={cx(
        'fc-dialog m-0 max-h-none max-w-none bg-transparent p-0 text-text backdrop:bg-[var(--fc-backdrop,rgb(4_5_8/0.62))]',
        'h-dvh w-screen',
      )}
    >
      {open && (
        <div
          className={cx(
            'pointer-events-none flex h-full w-full justify-center',
            sheetOnMobile ? 'items-end sm:items-center' : 'items-center',
            'p-0 sm:p-6',
          )}
        >
          <motion.div
            ref={panel}
            tabIndex={-1}
            // The Studio's live picture leaves itself out under this panel.
            data-over-preview
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduce ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={() => notifyPreviewOverlays()}
            className={cx(
              'pointer-events-auto flex max-h-[92dvh] w-full flex-col overflow-hidden bg-surface-1 outline-none',
              bare
                ? 'rounded-t-[20px] shadow-[0_30px_80px_rgb(0_0_0/0.35)] sm:rounded-[22px]'
                : 'border border-line-strong shadow-pop',
              bare
                ? undefined
                : compact
                  ? sheetOnMobile
                    ? 'rounded-t-[14px] sm:rounded-[7px]'
                    : 'mx-4 rounded-[7px]'
                  : sheetOnMobile
                    ? 'rounded-t-[20px] sm:rounded-panel'
                    : 'mx-4 rounded-panel',
              width,
              panelClassName,
            )}
          >
            {!bare && (
              <div
                className={cx(
                  'flex justify-between',
                  compact
                    ? 'min-h-11 flex-none items-center gap-3 border-b border-line-strong bg-dock-head py-2 pr-2 pl-4'
                    : 'items-start gap-4 px-5 pt-5 pb-3 sm:px-6',
                )}
              >
                <div className="min-w-0">
                  <h2
                    className={cx(
                      'font-display tracking-tight text-text',
                      compact ? 'text-[15px] font-bold' : 'text-lg font-semibold',
                    )}
                  >
                    {title}
                  </h2>
                  {description && (
                    <div
                      className={cx(
                        'text-text-2',
                        compact ? 'mt-0.5 text-[12.5px]' : 'mt-1 text-sm leading-relaxed',
                      )}
                    >
                      {description}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className={cx(
                    'fc-press inline-flex shrink-0 items-center justify-center text-icon hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    compact ? 'size-7 rounded-[5px]' : '-mt-1 -mr-2 size-9 rounded-control',
                  )}
                >
                  <X size={compact ? 15 : 18} />
                </button>
              </div>
            )}
            {children &&
              (flush || bare ? (
                <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>
              ) : (
                <div
                  className={cx(
                    'relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]',
                    compact ? 'px-4 py-3' : 'px-5 pb-5 sm:px-6',
                  )}
                >
                  {children}
                </div>
              ))}
            {footer && (
              <div
                className={cx(
                  'flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2',
                  compact
                    ? 'px-3 py-2 pb-[max(8px,env(safe-area-inset-bottom))] [&_button]:h-8 [&_button]:rounded-[6px] [&_button]:px-3 [&_button]:text-[13px]'
                    : 'px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6',
                )}
              >
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </dialog>
  )
}

export interface ConfirmProps {
  open: boolean
  onClose: () => void
  /** The question: "Remove Webcam from Main?" */
  title: string
  /** One short line under it. */
  description?: ReactNode
  /** The button that does it ("Remove"); red unless `danger` is false. */
  confirm: string
  /** The one that doesn't ("Keep"). */
  cancel?: string
  onConfirm: () => void
  danger?: boolean
  busy?: boolean
  closeOnConfirm?: boolean
}

/**
 * A small yes-or-no card in the middle of the window (owner's pick C3, 11 Nov): the question,
 * one line, and two buttons side by side. A native modal dialog, so the page and the Studio's
 * picture dim under it, Escape and a click outside keep things as they are.
 */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  confirm,
  cancel = 'Keep',
  onConfirm,
  danger = true,
  busy = false,
  closeOnConfirm = true,
}: ConfirmProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const reduce = useMotionReduced()
  const titleId = useId()
  usePreviewHole(panel, open)
  // The safe button first: Enter keeps it, as a slip shouldn't remove anything.
  useModalLifecycle(ref, open, (d) =>
    d.querySelector<HTMLButtonElement>('[data-cancel]')?.focus({ preventScroll: true }),
  )
  useEffect(() => (open ? lockPageScroll() : undefined), [open])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      if (!busy) onClose()
    }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [onClose, busy])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose()
      }}
      className="fc-dialog m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-text backdrop:bg-[var(--fc-backdrop,rgb(4_5_8/0.62))]"
    >
      {open && (
        <div className="pointer-events-none flex h-full w-full items-center justify-center p-4">
          <motion.div
            ref={panel}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            // The Studio's live picture leaves itself out under this card.
            data-over-preview
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduce ? 0 : 0.14, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={() => notifyPreviewOverlays()}
            className="pointer-events-auto w-full max-w-[300px] rounded-[12px] border border-line-strong bg-surface-1 p-4 shadow-pop"
          >
            <h2 id={titleId} className="text-[15px] font-bold text-balance text-text">
              {title}
            </h2>
            {description && <p className="mt-1 text-[13.5px] text-text-3">{description}</p>}
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                data-cancel
                disabled={busy}
                onClick={onClose}
                className="fc-press min-h-9 rounded-[8px] border border-line-strong bg-surface-1 px-3 py-1.5 text-[14px] leading-snug font-semibold text-text hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-50"
              >
                {cancel}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-busy={busy || undefined}
                onClick={() => {
                  if (closeOnConfirm) onClose()
                  onConfirm()
                }}
                className={cx(
                  'fc-press inline-flex min-h-9 items-center justify-center gap-2 rounded-[8px] px-3 py-1.5 text-[14px] leading-snug font-semibold focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-60',
                  danger
                    ? 'bg-danger-fill text-white hover:brightness-110'
                    : 'bg-[var(--fc-btn-primary)] text-[var(--fc-on-btn-primary)] hover:bg-[var(--fc-btn-primary-hover)]',
                )}
              >
                {busy && <span className="fc-busy" aria-hidden="true" />}
                {confirm}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </dialog>
  )
}

export interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  /** Stays put above the scrolling body (a search, filters). */
  tools?: ReactNode
  children?: ReactNode
  footer?: ReactNode
}

/**
 * A side panel from the right, full height: a long list to look through or a form to edit,
 * without leaving the page. Native <dialog> like Dialog (focus trap, Escape, inert page).
 */
export function Sheet({ open, onClose, title, tools, children, footer }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const reduce = useMotionReduced()
  usePreviewHole(panel, open)
  useEffect(() => (open ? lockPageScroll() : undefined), [open])
  // As Dialog: a marked field, else the panel (no ring on its first button).
  useModalLifecycle(ref, open, (d) => {
    const field = d.querySelector<HTMLElement>('[data-autofocus]')
    if (field) field.focus({ preventScroll: true })
    else panel.current?.focus({ preventScroll: true })
  })
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onCancel = (e: Event) => {
      e.preventDefault()
      onClose()
    }
    d.addEventListener('cancel', onCancel)
    return () => d.removeEventListener('cancel', onCancel)
  }, [onClose])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      className="fc-dialog m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-text backdrop:bg-[rgb(4_5_8/0.5)]"
    >
      {open && (
        <div className="pointer-events-none flex h-full w-full justify-end">
          <motion.div
            ref={panel}
            tabIndex={-1}
            // The Studio's live picture leaves itself out under this panel.
            data-over-preview
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduce ? 0 : 0.18, ease: [0.32, 0.72, 0, 1] }}
            onAnimationComplete={() => notifyPreviewOverlays()}
            className="pointer-events-auto flex h-full w-full max-w-[480px] flex-col border-l border-line-strong bg-surface-1 shadow-pop outline-none"
          >
            <div className="flex items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
              <h2
                title={title}
                className="min-w-0 flex-1 truncate font-display text-xl font-extrabold tracking-tight text-text"
              >
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="fc-press inline-flex size-9 shrink-0 items-center justify-center rounded-control border border-line-strong text-icon hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
              >
                <X size={18} />
              </button>
            </div>
            {tools && (
              <div className="flex-none border-b border-line px-5 py-3.5 sm:px-6">{tools}</div>
            )}
            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable] px-5 py-4 sm:px-6">
              {children}
            </div>
            {footer && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </dialog>
  )
}

// ------------------------------------------------------------------ toasts

export type ToastTone = 'info' | 'ok' | 'warn' | 'error'

export interface ToastAction {
  label: string
  /** Link action (`<a>`); closes the toast when followed. */
  href?: string | undefined
  /**
   * Button action (`<button>`). Returning a Promise disables the button while pending and
   * keeps the toast open if it rejects or resolves to `false`.
   */
  run?: (() => void | boolean | Promise<void | boolean>) | undefined
  disabled?: boolean | undefined
}

export interface Toast {
  id: number
  tone: ToastTone
  message: string
  hint?: string | null
  /** The rest, behind an (i) beside the line (a cause, the engine's own words). */
  detail?: string | undefined
  /** Other things like this one waiting behind it ("+2 more"). */
  more?: number | undefined
  action?: ToastAction | undefined
  /** A second button beside it ("Muted on purpose" next to "Unmute"). */
  action2?: ToastAction | undefined
  /** Called only when the user closes the toast via its `×` button. */
  onDismiss?: () => void
  /**
   * Toasts about the same thing share a key (`panic`, `obs`, `account:twitch`): a new one
   * replaces the old one instead of stacking, so switching panic on then off shows only
   * the latest state. Without a key, an identical toast (same tone and words) replaces
   * the one on screen instead of stacking a copy.
   */
  key?: string
}

/** Allows safe in-app links (#, ?, /) and http(s) URLs; rejects javascript:, data:, //. */
export function safeToastHref(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('#') || trimmed.startsWith('?') || trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed
  }
  try {
    const u = new URL(trimmed)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

let toasts: Toast[] = []
let nextId = 1
const timers = new Map<number, ReturnType<typeof setTimeout>>()
const durations = new Map<number, number>()
const pausedToasts = new Set<number>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** At most this many toasts at once; the oldest goes first. */
const MAX_TOASTS = 4

function clearToastTimer(id: number): void {
  clearTimeout(timers.get(id))
  timers.delete(id)
}

function cleanupToastState(id: number): void {
  clearToastTimer(id)
  durations.delete(id)
  pausedToasts.delete(id)
}

function scheduleToastTimer(id: number, ms: number): void {
  clearToastTimer(id)
  timers.set(
    id,
    setTimeout(() => dismissToast(id), ms),
  )
}

export function toast(t: Omit<Toast, 'id'> & { duration?: number | null | undefined }): number {
  const id = nextId++
  const { duration, ...rest } = t
  const key = t.key ?? `${t.tone}:${t.message}`
  const next: Toast = { ...rest, key, id }
  let list = toasts
  const old = list.find((x) => x.key === key)
  if (old) {
    cleanupToastState(old.id)
    // Same place in the stack, new content: no jump, no duplicate.
    list = list.map((x) => (x.id === old.id ? next : x))
  } else list = [...list, next]
  while (list.length > MAX_TOASTS) {
    const [first, ...others] = list
    if (first) cleanupToastState(first.id)
    list = others
  }
  toasts = list
  // `duration: null` (or non-positive / non-finite) stays until cleared or closed.
  const ms =
    duration === null
      ? null
      : duration !== undefined
        ? Number.isFinite(duration) && duration > 0
          ? duration
          : null
        : t.tone === 'error'
          ? 7000
          : 3800
  if (ms !== null) {
    durations.set(id, ms)
    scheduleToastTimer(id, ms)
  }
  emit()
  return id
}

export function dismissToast(id: number): void {
  cleanupToastState(id)
  const prevLen = toasts.length
  toasts = toasts.filter((t) => t.id !== id)
  if (toasts.length !== prevLen) emit()
}

/** Pauses a toast's expiry timer while an async action is pending. */
export function pauseToast(id: number): void {
  if (!toasts.some((t) => t.id === id)) return
  pausedToasts.add(id)
  clearToastTimer(id)
}

/** Resumes a paused toast with a fresh timeout, only if the toast originally had one. */
export function resumeToast(id: number): void {
  if (!pausedToasts.delete(id)) return
  if (!toasts.some((t) => t.id === id)) return
  const ms = durations.get(id)
  if (ms !== undefined) scheduleToastTimer(id, ms)
}

export function dismissToastByKey(key: string): void {
  const match = toasts.find((t) => t.key === key)
  if (match) dismissToast(match.id)
}

/** The toasts on screen now (tests). */
export function currentToasts(): readonly Toast[] {
  return toasts
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const snapshot = () => toasts

const icons: Record<ToastTone, ReactNode> = {
  info: <Info size={18} weight="fill" className="text-accent-text" />,
  ok: <CheckCircle size={18} weight="fill" className="text-ok" />,
  warn: <WarningCircle size={18} weight="fill" className="text-warn" />,
  error: <WarningCircle size={18} weight="fill" className="text-danger" />,
}

export interface ToastAvoidRect {
  top: number
  right: number
  bottom: number
  left: number
}

export interface ComputeToastAvoidInput {
  stackLeft: number
  stackRight: number
  stackHeight: number
  baselineBottom: number
  minTop: number
  obstacles: readonly ToastAvoidRect[]
  gap?: number
}

const DEFAULT_TOAST_AVOID_GAP = 12

/**
 * Computes extra bottom lift (px) so a bottom-anchored toast stack clears overlapping bottom or
 * bottom-right controls and focused inputs without overflowing above `minTop`.
 */
export function computeToastAvoidOffset({
  stackLeft,
  stackRight,
  stackHeight,
  baselineBottom,
  minTop,
  obstacles,
  gap = DEFAULT_TOAST_AVOID_GAP,
}: ComputeToastAvoidInput): number {
  if (
    !Number.isFinite(stackLeft) ||
    !Number.isFinite(stackRight) ||
    !Number.isFinite(stackHeight) ||
    !Number.isFinite(baselineBottom) ||
    !Number.isFinite(minTop) ||
    stackHeight <= 0 ||
    stackRight <= stackLeft ||
    baselineBottom <= minTop
  ) {
    return 0
  }
  const relevant: ToastAvoidRect[] = []
  for (const o of obstacles) {
    if (
      !Number.isFinite(o.top) ||
      !Number.isFinite(o.right) ||
      !Number.isFinite(o.bottom) ||
      !Number.isFinite(o.left) ||
      o.right <= o.left ||
      o.bottom <= o.top
    ) {
      continue
    }
    if (o.right > stackLeft && o.left < stackRight) relevant.push(o)
  }
  if (relevant.length === 0) return 0

  let candBottom = baselineBottom
  for (let iter = 0; iter <= relevant.length; iter++) {
    const candTop = candBottom - stackHeight
    let moved = false
    for (const o of relevant) {
      if (candBottom > o.top - gap && candTop < o.bottom + gap) {
        const nextBottom = Math.min(candBottom, o.top - gap)
        if (nextBottom < candBottom) {
          candBottom = nextBottom
          moved = true
        }
      }
    }
    if (!moved) break
  }

  const rawOffset = Math.max(0, Math.ceil(baselineBottom - candBottom))
  const maxOffset = Math.max(0, Math.floor(baselineBottom - stackHeight - minTop))
  return Math.min(rawOffset, maxOffset)
}

const toastAvoidElements = new Set<Element>()
const toastAvoidListeners = new Set<() => void>()

/** Re-evaluates toast obstacle avoidance (e.g. after a drawer width or chrome resize). */
export function notifyToastAvoid(): void {
  for (const listener of toastAvoidListeners) listener()
}

function isToastAvoidElementVisible(el: Element): boolean {
  if (!el.isConnected) return false
  if (typeof HTMLElement !== 'undefined' && el instanceof HTMLElement && el.inert) return false
  if (typeof el.closest === 'function' && el.closest('[aria-hidden="true"]')) return false
  if (typeof getComputedStyle === 'function') {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') return false
  }
  return true
}

type ToastAvoidState = { el: Element | null; deps: readonly unknown[] }

/**
 * Registers an element (chat composer, floating pill/card, dock footer, sticky action bar) that
 * the bottom toast stack should sit above whenever they share the same horizontal span.
 */
export function useToastAvoid(
  ref: RefObject<Element | null>,
  active = true,
  deps: readonly unknown[] = [],
): void {
  const stateRef = useRef<ToastAvoidState>({ el: null, deps: [] })
  useLayoutEffect(() => {
    const state = stateRef.current
    const nextEl = active ? ref.current : null
    const depsChanged =
      deps.length !== state.deps.length || deps.some((v, i) => !Object.is(v, state.deps[i]))
    state.deps = deps
    if (nextEl !== state.el) {
      if (state.el) toastAvoidElements.delete(state.el)
      state.el = nextEl
      if (nextEl) toastAvoidElements.add(nextEl)
      notifyToastAvoid()
    } else if (nextEl && depsChanged) {
      notifyToastAvoid()
    }
  })
  useLayoutEffect(() => {
    const state = stateRef.current
    return () => {
      if (state.el) {
        toastAvoidElements.delete(state.el)
        state.el = null
        notifyToastAvoid()
      }
    }
  }, [])
}

type ToastActionSlot = 'a1' | 'a2'

interface ToastPendingState {
  toastId: number
  slots: ReadonlySet<ToastActionSlot>
}

interface ToastPendingRun {
  toastId: number
  invocation: number
}

const EMPTY_PENDING_SLOTS: ReadonlySet<ToastActionSlot> = new Set()

function addPendingSlot(
  cur: ToastPendingState,
  toastId: number,
  slot: ToastActionSlot,
): ToastPendingState {
  const base = cur.toastId === toastId ? cur.slots : EMPTY_PENDING_SLOTS
  if (base.has(slot)) return cur.toastId === toastId ? cur : { toastId, slots: base }
  const next = new Set(base)
  next.add(slot)
  return { toastId, slots: next }
}

function removePendingSlot(
  cur: ToastPendingState,
  toastId: number,
  slot: ToastActionSlot,
): ToastPendingState {
  if (cur.toastId !== toastId || !cur.slots.has(slot)) return cur
  const next = new Set(cur.slots)
  next.delete(slot)
  return { toastId, slots: next }
}

function hasActiveRunForToast(
  runs: ReadonlyMap<ToastActionSlot, ToastPendingRun>,
  toastId: number,
): boolean {
  for (const run of runs.values()) {
    if (run.toastId === toastId) return true
  }
  return false
}

const ToastCard = forwardRef<
  HTMLDivElement,
  { t: Toast; reduce: boolean | null; index: number; total: number }
>(function ToastCard({ t, reduce, index, total }, forwardedRef) {
  const cardRef = useRef<HTMLDivElement>(null)
  const mountedRef = useRef(true)
  const [pending, setPending] = useState<ToastPendingState>(() => ({
    toastId: t.id,
    slots: EMPTY_PENDING_SLOTS,
  }))
  const activeRunsRef = useRef(new Map<ToastActionSlot, ToastPendingRun>())
  const nextInvocationRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    const activeRuns = activeRunsRef.current
    return () => {
      mountedRef.current = false
      const toastIds = new Set<number>()
      for (const run of activeRuns.values()) toastIds.add(run.toastId)
      activeRuns.clear()
      for (const toastId of toastIds) resumeToast(toastId)
    }
  }, [])
  useEffect(() => {
    const staleToastIds = new Set<number>()
    for (const [slot, run] of activeRunsRef.current) {
      if (run.toastId !== t.id) {
        staleToastIds.add(run.toastId)
        activeRunsRef.current.delete(slot)
      }
    }
    for (const toastId of staleToastIds) resumeToast(toastId)
    setPending((cur) =>
      cur.toastId === t.id ? cur : { toastId: t.id, slots: EMPTY_PENDING_SLOTS },
    )
  }, [t.id])
  usePreviewHole(cardRef, {
    active: true,
    deps: [index, total, t.message, t.hint, t.detail, t.action?.label, t.action2?.label],
  })

  const setRef = (el: HTMLDivElement | null) => {
    cardRef.current = el
    if (typeof forwardedRef === 'function') forwardedRef(el)
    else if (forwardedRef) forwardedRef.current = el
  }

  const renderAction = (a: ToastAction, slotKey: ToastActionSlot) => {
    if (a.href !== undefined) {
      const safeHref = safeToastHref(a.href)
      if (!safeHref) return null
      return (
        <a
          key={slotKey}
          href={safeHref}
          className="text-[14px] font-semibold text-accent-text hover:underline focus-visible:rounded-[4px] focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
          onClick={() => {
            void a.run?.()
            dismissToast(t.id)
          }}
        >
          {a.label}
        </a>
      )
    }
    const busy = pending.toastId === t.id && pending.slots.has(slotKey)
    return (
      <button
        key={slotKey}
        type="button"
        disabled={busy || a.disabled}
        aria-busy={busy || undefined}
        className="text-[14px] font-semibold text-accent-text hover:underline focus-visible:rounded-[4px] focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none disabled:opacity-60"
        onClick={async () => {
          if (!a.run || busy || a.disabled) return
          const toastId = t.id
          const existing = activeRunsRef.current.get(slotKey)
          if (existing && existing.toastId === toastId) return
          let res: void | boolean | Promise<void | boolean>
          try {
            res = a.run()
          } catch {
            return
          }
          if (!res || typeof (res as Promise<unknown>).then !== 'function') {
            if (res !== false) dismissToast(toastId)
            return
          }
          const invocation = ++nextInvocationRef.current
          activeRunsRef.current.set(slotKey, { toastId, invocation })
          pauseToast(toastId)
          setPending((cur) => addPendingSlot(cur, toastId, slotKey))
          try {
            const ok = await res
            if (ok !== false) dismissToast(toastId)
          } catch {
            // Keep toast open so async actions can be retried after failure.
          } finally {
            const current = activeRunsRef.current.get(slotKey)
            if (current?.toastId === toastId && current.invocation === invocation) {
              activeRunsRef.current.delete(slotKey)
              if (!hasActiveRunForToast(activeRunsRef.current, toastId)) resumeToast(toastId)
              if (mountedRef.current) {
                setPending((cur) => removePendingSlot(cur, toastId, slotKey))
              }
            }
          }
        }}
      >
        {a.label}
      </button>
    )
  }

  return (
    <motion.div
      ref={setRef}
      // The Studio's live picture leaves itself out under this panel.
      data-over-preview
      layout={!reduce}
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.14 } }}
      transition={{ duration: reduce ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
      onAnimationComplete={() => notifyPreviewOverlays()}
      role={t.tone === 'error' ? 'alert' : 'status'}
      className="pointer-events-auto flex w-full items-start gap-3 rounded-panel border border-line-strong bg-surface-1 p-3.5 pr-2 shadow-pop sm:max-w-sm"
    >
      <span className="mt-px">{icons[t.tone]}</span>
      <div className="min-w-0 flex-1">
        <InfoLine detail={t.detail} label="More about this message">
          <p className="text-sm font-medium break-words text-text">
            {t.message}
            {!!t.more && <span className="ml-1.5 font-normal text-text-3">+{t.more} more</span>}
          </p>
        </InfoLine>
        {t.hint && (
          <p className="mt-0.5 text-[14px] leading-snug break-words text-text-3">{t.hint}</p>
        )}
        {(t.action || t.action2) && (
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
            {t.action && renderAction(t.action, 'a1')}
            {t.action2 && renderAction(t.action2, 'a2')}
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label="Close notification"
        onClick={() => {
          t.onDismiss?.()
          dismissToast(t.id)
        }}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-[8px] text-icon hover:bg-surface-3 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
      >
        <X size={14} />
      </button>
    </motion.div>
  )
})

/** Bottom-right on desktop/tablet, full-width bottom on phones, newest on top. Errors are assertive. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, snapshot, snapshot)
  const reduce = useMotionReduced()
  // Ordered newest-first visually and in the DOM so new notifications stay prominent on top.
  // Sits inset bottom-right (left of an open drawer, above status/bottom nav bars, and above
  // bottom inputs/controls like the Studio chat box), and full-width bottom above nav on phones.
  // Kept in the top layer (manual popover) so dialog actions remain visible above backdrops.
  const ref = useRef<HTMLElement>(null)
  const pointerPressedRef = useRef(false)
  const pressedPointerIdRef = useRef<number | null>(null)
  const scheduleRef = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof el.showPopover !== 'function') return
    try {
      // With none left, stay open until the last one has faded out (see
      // onExitComplete); hiding now would cut its exit short.
      if (!list.length) return
      if (el.matches(':popover-open')) el.hidePopover()
      el.showPopover()
    } catch {
      // Not supported here: it stays a fixed layer under dialogs, as before.
    }
  }, [list])
  const hideWhenEmpty = () => {
    const el = ref.current
    if (!el || typeof el.hidePopover !== 'function' || currentToasts().length) return
    try {
      if (el.matches(':popover-open')) el.hidePopover()
    } catch {
      // Not supported here.
    }
  }
  // A dialog opened while a toast shows would sit above it: bring the toasts back on top.
  useEffect(() => {
    const raise = () => {
      const el = ref.current
      if (!el || typeof el.showPopover !== 'function') return
      try {
        if (el.childElementCount === 0) return
        if (el.matches(':popover-open')) el.hidePopover()
        el.showPopover()
      } catch {
        // Not supported here.
      }
    }
    window.addEventListener(RAISE_TOASTS, raise)
    return () => window.removeEventListener(RAISE_TOASTS, raise)
  }, [])
  useEffect(() => {
    const releaseHold = () => {
      if (!pointerPressedRef.current) return
      pointerPressedRef.current = false
      pressedPointerIdRef.current = null
      scheduleRef.current()
    }
    const matchesPressedPointer = (e: PointerEvent) => {
      const id = pressedPointerIdRef.current
      return id === null ? typeof e.pointerId !== 'number' : e.pointerId === id
    }
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      pointerPressedRef.current = true
      pressedPointerIdRef.current = typeof e.pointerId === 'number' ? e.pointerId : null
    }
    const onPointerRelease = (e: PointerEvent) => {
      if (!pointerPressedRef.current || !matchesPressedPointer(e)) return
      releaseHold()
    }
    const onPointerMove = (e: PointerEvent) => {
      if (pointerPressedRef.current && matchesPressedPointer(e) && e.buttons === 0) releaseHold()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointerup', onPointerRelease, true)
    window.addEventListener('pointercancel', onPointerRelease, true)
    window.addEventListener('pointermove', onPointerMove, true)
    window.addEventListener('contextmenu', releaseHold, true)
    window.addEventListener('dragstart', releaseHold, true)
    window.addEventListener('blur', releaseHold)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerup', onPointerRelease, true)
      window.removeEventListener('pointercancel', onPointerRelease, true)
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('contextmenu', releaseHold, true)
      window.removeEventListener('dragstart', releaseHold, true)
      window.removeEventListener('blur', releaseHold)
    }
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const applyAvoid = (nextOffset: number) => {
      const next = nextOffset > 0 ? `${nextOffset}px` : ''
      if (el.style.getPropertyValue('--fc-toast-avoid') === next) return
      if (next) el.style.setProperty('--fc-toast-avoid', next)
      else el.style.removeProperty('--fc-toast-avoid')
      notifyPreviewOverlays()
    }
    if (list.length === 0) {
      applyAvoid(0)
      scheduleRef.current = () => {}
      return
    }

    const measure = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) {
        applyAvoid(0)
        return
      }
      const avoidCur = parseFloat(el.style.getPropertyValue('--fc-toast-avoid') || '0') || 0
      const vh = typeof window !== 'undefined' ? window.innerHeight : 0
      const vw = typeof window !== 'undefined' ? window.innerWidth : 0
      const root = document.documentElement
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(root) : null
      const topCss = cs ? parseFloat(cs.getPropertyValue('--fc-top') || '0') || 0 : 0
      const bannersCss = cs ? parseFloat(cs.getPropertyValue('--fc-banners') || '0') || 0 : 0
      const minTop = Math.max(8, topCss + bannersCss + 8)

      const registeredEls: Element[] = []
      const obstacles: ToastAvoidRect[] = []
      for (const obs of toastAvoidElements) {
        if (obs === el || el.contains(obs)) continue
        if (!isToastAvoidElementVisible(obs)) continue
        const r = obs.getBoundingClientRect()
        if (r.width < 1 || r.height < 1) continue
        if (vh > 0 && (r.bottom <= 0 || r.top >= vh)) continue
        if (vw > 0 && (r.right <= 0 || r.left >= vw)) continue
        registeredEls.push(obs)
        obstacles.push({ top: r.top, right: r.right, bottom: r.bottom, left: r.left })
      }

      const activeEl = typeof document !== 'undefined' ? document.activeElement : null
      // Focus moved into the stack itself (a press on a notice's Close or action): keep the lift
      // as it is. Dropping it now would slide the button out from under the pointer before it is
      // released. It is worked out again when focus leaves the stack or the stack changes.
      if (activeEl instanceof HTMLElement && el.contains(activeEl)) return
      if (
        typeof HTMLElement !== 'undefined' &&
        activeEl instanceof HTMLElement &&
        !el.contains(activeEl) &&
        typeof activeEl.matches === 'function' &&
        activeEl.matches(
          // Anything the person is using: typing fields, and buttons and links too, so a notice
          // never sits over the control they just reached (a row's Uninstall, an Update).
          'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [contenteditable="true"], [contenteditable=""]',
        ) &&
        !activeEl.closest('dialog:not([open])') &&
        // An open menu is not something to lift over: its items take focus as the pointer passes,
        // and a stack that jumps up on that focus lands over the item about to be clicked (the
        // press then hits a notice and the item never fires).
        !activeEl.closest('[role="menu"], [role="listbox"]') &&
        isToastAvoidElementVisible(activeEl) &&
        !registeredEls.some((obs) => obs === activeEl || obs.contains(activeEl))
      ) {
        const r = activeEl.getBoundingClientRect()
        if (
          r.width >= 1 &&
          r.height >= 1 &&
          (vh <= 0 || (r.bottom > 0 && r.top < vh)) &&
          (vw <= 0 || (r.right > 0 && r.left < vw))
        ) {
          obstacles.push({ top: r.top, right: r.right, bottom: r.bottom, left: r.left })
        }
      }

      const nextOffset = computeToastAvoidOffset({
        stackLeft: rect.left,
        stackRight: rect.right,
        stackHeight: rect.height,
        baselineBottom: rect.bottom + avoidCur,
        minTop,
        obstacles,
      })
      // If focus left a lifted control mid-click (pointerdown -> blur -> pointerup), do not drop
      // the toast stack under the pointer until release completes.
      if (pointerPressedRef.current && nextOffset < avoidCur) return
      applyAvoid(nextOffset)
    }

    let raf = 0
    const schedule = () => {
      if (raf) return
      if (typeof requestAnimationFrame !== 'function') {
        measure()
        return
      }
      raf = requestAnimationFrame(() => {
        raf = 0
        measure()
      })
    }
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
    const observeAll = () => {
      if (!ro) return
      ro.disconnect()
      ro.observe(el)
      for (const obs of toastAvoidElements) {
        if (obs.isConnected) ro.observe(obs)
      }
    }
    const onRegistryChange = () => {
      observeAll()
      schedule()
    }

    observeAll()
    measure()
    scheduleRef.current = schedule
    toastAvoidListeners.add(onRegistryChange)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('fc:statusbar-change', schedule)
    window.addEventListener('fc:bottomnav-change', schedule)
    window.addEventListener('fc:nav-width-change', schedule)
    document.addEventListener('focusin', schedule)
    document.addEventListener('focusout', schedule)

    return () => {
      if (raf) cancelAnimationFrame(raf)
      ro?.disconnect()
      scheduleRef.current = () => {}
      toastAvoidListeners.delete(onRegistryChange)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('fc:statusbar-change', schedule)
      window.removeEventListener('fc:bottomnav-change', schedule)
      window.removeEventListener('fc:nav-width-change', schedule)
      document.removeEventListener('focusin', schedule)
      document.removeEventListener('focusout', schedule)
    }
  }, [list])
  const ordered = [...list].reverse()
  return (
    <section
      ref={ref}
      popover="manual"
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-0 top-auto bottom-[calc(0.75rem+max(env(safe-area-inset-bottom,0px),var(--fc-bottomnav,0px))+var(--fc-statusbar,0px)+var(--fc-toast-offset,0px)+var(--fc-toast-avoid,0px))] z-[70] m-0 flex h-fit w-full flex-col items-stretch gap-2 overflow-visible border-0 bg-transparent px-3 py-0 text-inherit sm:top-auto sm:right-[calc(max(1rem,env(safe-area-inset-right,0px))+min(var(--fc-drawer,0px),max(0px,100vw-25rem)))] sm:bottom-[calc(1rem+max(env(safe-area-inset-bottom,0px),var(--fc-bottomnav,0px))+var(--fc-statusbar,0px)+var(--fc-toast-offset,0px)+var(--fc-toast-avoid,0px))] sm:left-auto sm:w-[min(24rem,calc(100vw-2rem-min(var(--fc-drawer,0px),max(0px,100vw-25rem))))] sm:items-end sm:px-0"
    >
      <AnimatePresence initial={false} onExitComplete={hideWhenEmpty}>
        {ordered.map((t, index) => (
          <ToastCard
            key={t.key ?? t.id}
            t={t}
            reduce={reduce}
            index={index}
            total={ordered.length}
          />
        ))}
      </AnimatePresence>
    </section>
  )
}

/** Copies text and reports whether it worked (clipboard can be blocked in some webviews). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}

/** Shows content for a moment after an action (e.g. "Copied"). */
export function useFlash(ms = 1600): [boolean, () => void] {
  const [on, setOn] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  return [
    on,
    () => {
      setOn(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setOn(false), ms)
    },
  ]
}
