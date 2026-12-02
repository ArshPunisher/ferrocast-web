import { describeError } from '@ferrocast/api'
import {
  dismissToast,
  dismissToastByKey,
  safeToastHref,
  toast,
  type ToastAction,
  type ToastTone,
} from '@ferrocast/ui'
import type { Connection } from './boot'
import type { NoticeItem } from './store'

export interface NoticeToastOpts {
  getConn: () => Connection | null
  onDismiss: (id: number) => void
}

const MAX_TRACKED_NOTICES = 32
const noticeToasts = new Map<number, number>()

const levelToTone: Record<NoticeItem['level'], ToastTone> = {
  info: 'info',
  warn: 'warn',
  error: 'error',
}

function trackToast(noticeId: number, toastId: number): void {
  noticeToasts.delete(noticeId)
  if (noticeToasts.size >= MAX_TRACKED_NOTICES) {
    const oldest = noticeToasts.keys().next().value
    if (oldest !== undefined) noticeToasts.delete(oldest)
  }
  noticeToasts.set(noticeId, toastId)
}

function buildAction(item: NoticeItem, opts: NoticeToastOpts): ToastAction | undefined {
  const action = item.action
  if (!action) return undefined
  if (action.post !== undefined) {
    const href = action.href.trim()
    if (!href.startsWith('/') || href.startsWith('//')) return undefined
    const post = action.post
    return {
      label: action.label,
      run: async () => {
        const conn = opts.getConn()
        if (!conn) {
          toast({
            tone: 'warn',
            message: 'Not connected to the engine.',
            hint: 'Wait for the connection to return and try again.',
          })
          return false
        }
        try {
          await conn.client.request('POST', href, post)
          noticeToasts.delete(item.id)
          opts.onDismiss(item.id)
          return true
        } catch (err) {
          const described = describeError(err)
          toast({
            tone: 'error',
            message: described.message,
            ...(described.hint ? { hint: described.hint } : {}),
          })
          return false
        }
      },
    }
  }
  if (!safeToastHref(action.href)) return undefined
  return {
    label: action.label,
    href: action.href,
    run: () => {
      noticeToasts.delete(item.id)
      opts.onDismiss(item.id)
    },
  }
}

/**
 * Mirrors an engine notice into `@ferrocast/ui` toasts.
 * `info` notices (including recovery notices) auto-close; `warn` and `error` persist until cleared
 * by the engine or dismissed by the user.
 */
export function showNoticeToast(item: NoticeItem, opts: NoticeToastOpts): number | null {
  const key = item.key?.trim() ? item.key : undefined
  if (!item.message.trim()) {
    dismissNoticeToast(item.id, key)
    return null
  }
  const tone = levelToTone[item.level]
  const detail = item.detail?.trim() ? item.detail : undefined
  const action = buildAction(item, opts)
  // `info` uses @ferrocast/ui's default auto-close timing; `warn` and `error` stay until cleared.
  const persistent = item.level === 'warn' || item.level === 'error'
  const id = toast({
    tone,
    message: item.message,
    ...(key ? { key } : {}),
    ...(detail ? { detail } : {}),
    ...(action ? { action } : {}),
    ...(persistent ? { duration: null } : {}),
    onDismiss: () => {
      noticeToasts.delete(item.id)
      opts.onDismiss(item.id)
    },
  })
  trackToast(item.id, id)
  return id
}

/** Dismisses the toast associated with a notice id (or key fallback). */
export function dismissNoticeToast(id: number, key?: string): void {
  const toastId = noticeToasts.get(id)
  if (toastId !== undefined) {
    noticeToasts.delete(id)
    dismissToast(toastId)
    return
  }
  if (key?.trim()) dismissToastByKey(key)
}
