import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CheckCircle, Play, UploadSimple, WarningCircle } from '@phosphor-icons/react'
import {
  BUILTIN_SOUND_PREFIX,
  SOUND_GROUPS,
  SOUND_LABEL,
  describeError,
  ruleBuiltinSound,
  type Media,
  type MediaKind,
} from '@ferrocast/api'
import { Button, Field, IconButton, Select, cx, toast } from '@ferrocast/ui'
import { playBuiltin, unlockAudio } from '@ferrocast/overlays'
import { useAction, useClient } from '../lib/hooks'

const MB = 1024 * 1024

interface FormatSpec {
  kind: MediaKind
  mime: string
  exts: readonly string[]
  maxBytes: number
  tooLarge: string
}

const FORMATS: readonly FormatSpec[] = [
  {
    kind: 'image',
    mime: 'image/png',
    exts: ['png'],
    maxBytes: 10 * MB,
    tooLarge: 'Images can be up to 10 MB.',
  },
  {
    kind: 'image',
    mime: 'image/jpeg',
    exts: ['jpg', 'jpeg'],
    maxBytes: 10 * MB,
    tooLarge: 'Images can be up to 10 MB.',
  },
  {
    kind: 'image',
    mime: 'image/gif',
    exts: ['gif'],
    maxBytes: 10 * MB,
    tooLarge: 'Images can be up to 10 MB.',
  },
  {
    kind: 'image',
    mime: 'image/webp',
    exts: ['webp'],
    maxBytes: 10 * MB,
    tooLarge: 'Images can be up to 10 MB.',
  },
  {
    kind: 'sound',
    mime: 'audio/mpeg',
    exts: ['mp3'],
    maxBytes: 5 * MB,
    tooLarge: 'Sounds can be up to 5 MB.',
  },
  {
    kind: 'sound',
    mime: 'audio/ogg',
    exts: ['ogg'],
    maxBytes: 5 * MB,
    tooLarge: 'Sounds can be up to 5 MB.',
  },
  {
    kind: 'sound',
    mime: 'audio/wav',
    exts: ['wav'],
    maxBytes: 5 * MB,
    tooLarge: 'Sounds can be up to 5 MB.',
  },
  {
    kind: 'sound',
    mime: 'audio/x-wav',
    exts: ['wav'],
    maxBytes: 5 * MB,
    tooLarge: 'Sounds can be up to 5 MB.',
  },
  {
    kind: 'sound',
    mime: 'audio/wave',
    exts: ['wav'],
    maxBytes: 5 * MB,
    tooLarge: 'Sounds can be up to 5 MB.',
  },
  {
    kind: 'video',
    mime: 'video/webm',
    exts: ['webm'],
    maxBytes: 50 * MB,
    tooLarge: 'Videos can be up to 50 MB.',
  },
  {
    kind: 'video',
    mime: 'video/mp4',
    exts: ['mp4'],
    maxBytes: 50 * MB,
    tooLarge: 'Videos can be up to 50 MB.',
  },
]

function extOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim())
  return m?.[1] ? m[1].toLowerCase() : ''
}

function rawMimeOf(f: File): string {
  return (f.type || '').trim().toLowerCase().split(';')[0]?.trim() ?? ''
}

function formatByExt(ext: string): FormatSpec | null {
  if (!ext) return null
  return FORMATS.find((x) => x.exts.includes(ext)) ?? null
}

function formatForFile(f: File): FormatSpec | null {
  const raw = rawMimeOf(f)
  if (raw && raw !== 'application/octet-stream') {
    return FORMATS.find((x) => x.mime === raw) ?? null
  }
  return formatByExt(extOf(f.name))
}

function formatSize(bytes: number, roundUp = false): string {
  if (bytes >= MB) {
    const mb = roundUp ? Math.ceil((bytes / MB) * 10) / 10 : bytes / MB
    return `${mb.toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * The engine's limits (API.md, Media), checked before uploading so a big file gets the
 * same clear 413/415 message even if the connection would be cut mid-upload.
 */
export function checkUpload(f: File): { message: string; hint: string } | null {
  const raw = rawMimeOf(f)
  const ext = extOf(f.name)
  if (raw === 'image/svg+xml' || ext === 'svg')
    return {
      message: 'SVG images aren’t allowed, because they can carry scripts.',
      hint: 'Export it as PNG or WebP instead.',
    }
  const fmt = formatForFile(f)
  if (!fmt) return null // unknown type: let the engine decide and explain (415)
  if (f.size > fmt.maxBytes) {
    return {
      message: fmt.tooLarge,
      hint: `This file is ${formatSize(f.size, true)}. Trim or compress it, then try again.`,
    }
  }
  return null
}

const ALLOWED_KINDS: Record<MediaPickerProps['kind'], readonly MediaKind[]> = {
  sound: ['sound'],
  video: ['video'],
  imageOnly: ['image'],
  image: ['image', 'video'],
}

function matchesAcceptToken(fmt: FormatSpec, token: string): boolean {
  if (token === fmt.mime) return true
  if (token.startsWith('.')) return fmt.exts.includes(token.slice(1))
  if (token.endsWith('/*')) return fmt.mime.startsWith(token.slice(0, -1))
  return false
}

function resolveFieldFormats(kind: MediaPickerProps['kind'], acceptOverride?: string) {
  const allowedKinds = ALLOWED_KINDS[kind]
  const kindFormats = FORMATS.filter((f) => allowedKinds.includes(f.kind))
  if (!acceptOverride) {
    return { allowedKinds, fieldFormats: kindFormats, restricted: false }
  }
  const tokens = acceptOverride
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  const matched = kindFormats.filter((f) => tokens.some((tok) => matchesAcceptToken(f, tok)))
  if (matched.length === 0) {
    return { allowedKinds, fieldFormats: kindFormats, restricted: false }
  }
  return {
    allowedKinds,
    fieldFormats: matched,
    restricted: matched.length < kindFormats.length,
  }
}

function mismatchProblem(
  kind: MediaPickerProps['kind'],
  fieldLabel: string,
  restricted: boolean,
  allowedExts: Set<string>,
  file?: File,
): { message: string; hint: string } {
  const ext = file ? extOf(file.name) : ''
  const raw = file ? rawMimeOf(file) : ''
  const got = ext ? ` (.${ext})` : raw ? ` (${raw})` : ''
  const prefix = got ? `Wrong file type${got}. ` : 'Wrong file type. '
  if (restricted) {
    if (allowedExts.size === 1 && allowedExts.has('mp4')) {
      return {
        message: `${fieldLabel} needs an MP4 video.`,
        hint: `${prefix}Choose an MP4 file instead.`,
      }
    }
    const labels = [...allowedExts].map((e) => e.toUpperCase()).join(', ')
    const dotExts = [...allowedExts].map((e) => `.${e}`).join(', ')
    return {
      message: `${fieldLabel} needs ${labels}.`,
      hint: `${prefix}Choose a matching file (${dotExts}) instead.`,
    }
  }
  switch (kind) {
    case 'sound':
      return {
        message: `${fieldLabel} needs a sound.`,
        hint: `${prefix}Choose an MP3, OGG or WAV file instead.`,
      }
    case 'video':
      return {
        message: `${fieldLabel} needs a video.`,
        hint: `${prefix}Choose a WebM or MP4 file instead.`,
      }
    case 'imageOnly':
      return {
        message: `${fieldLabel} needs an image.`,
        hint: `${prefix}Choose a PNG, JPEG, GIF or WebP file instead.`,
      }
    case 'image':
      return {
        message: `${fieldLabel} needs an image or video.`,
        hint: `${prefix}Choose a PNG, JPEG, GIF, WebP, WebM or MP4 file instead.`,
      }
  }
}

type UploadFeedback =
  | { state: 'idle' }
  | { state: 'uploading'; fileName: string; pct: number }
  | { state: 'done'; fileName: string; detail: string }
  | { state: 'error'; message: string }

function hasDraggedFiles(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false
  if (dt.files && dt.files.length > 0) return true
  return Array.from(dt.types ?? []).includes('Files')
}

export interface MediaPickerProps {
  kind: 'sound' | 'image' | 'imageOnly' | 'video'
  value: string | null
  /** For the built-in sound preview. */
  volume?: number
  media: Media[]
  onChange: (id: string | null) => void
  onUploaded: (m: Media) => void
  /** The file that was just uploaded and its library entry, for a caller that inspects it. */
  onFile?: (file: File, m: Media) => void
  label?: string
  hint?: string
  optional?: boolean
  emptyLabel?: string
  accept?: string
  /** Include built-in sound groups on `kind="sound"` (default true). */
  builtins?: boolean
  /** Render the drop box directly without an outer Field label wrapper. */
  bare?: boolean
  /** Accessible label for the `<select>` when `bare` is true. */
  selectAriaLabel?: string
  /** Ignore in-flight upload responses if this picker unmounts before completion. */
  cancelOnUnmount?: boolean
  /** Reports transitions of upload busy state (and false on unmount while busy). */
  onUploadingChange?: ((busy: boolean) => void) | undefined
}

export function MediaPicker({
  kind,
  value,
  media,
  onChange,
  onUploaded,
  onFile,
  volume,
  label,
  hint,
  optional,
  emptyLabel,
  accept: acceptOverride,
  builtins = true,
  bare = false,
  selectAriaLabel,
  cancelOnUnmount = false,
  onUploadingChange,
}: MediaPickerProps) {
  const client = useClient()
  const file = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mountedRef = useRef(true)
  const uploadingRef = useRef(false)
  const expectedValueRef = useRef<string | null | undefined>(undefined)
  const [dragOver, setDragOver] = useState(false)
  const [feedback, setFeedback] = useState<UploadFeedback>({ state: 'idle' })
  const { run, busy } = useAction()
  const onUploadingChangeRef = useRef(onUploadingChange)
  onUploadingChangeRef.current = onUploadingChange
  const wasUploadingRef = useRef(false)
  useEffect(() => {
    const next = busy === 'upload'
    if (wasUploadingRef.current !== next) {
      wasUploadingRef.current = next
      onUploadingChangeRef.current?.(next)
    }
  }, [busy])
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (progressTimerRef.current !== null) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
      if (wasUploadingRef.current) {
        wasUploadingRef.current = false
        onUploadingChangeRef.current?.(false)
      }
    }
  }, [])
  // What an upload that finishes later must read: the latest callbacks and the field's current
  // restriction. Written after each commit (not while rendering, which can be thrown away).
  const latest = useRef<{
    onChange: typeof onChange
    onUploaded: typeof onUploaded
    onFile: typeof onFile
    matches: (m: Media) => boolean
    mismatch: () => { message: string; hint: string }
  } | null>(null)
  const selectionRevRef = useRef(0)
  const normalizedValue = value || null
  const prevValueRef = useRef(normalizedValue)
  useLayoutEffect(() => {
    if (prevValueRef.current !== normalizedValue) {
      prevValueRef.current = normalizedValue
      selectionRevRef.current += 1
      if (expectedValueRef.current !== undefined && normalizedValue === expectedValueRef.current) {
        expectedValueRef.current = undefined
      } else {
        expectedValueRef.current = undefined
        setFeedback((prev) =>
          prev.state === 'done' || prev.state === 'error' ? { state: 'idle' } : prev,
        )
      }
    }
  }, [normalizedValue])
  const { allowedKinds, fieldFormats, restricted } = resolveFieldFormats(kind, acceptOverride)
  const allowedExts = new Set(fieldFormats.flatMap((f) => f.exts))
  const matchesMedia = (m: Media): boolean =>
    allowedKinds.includes(m.kind) && (!restricted || allowedExts.has(extOf(m.name)))
  const list = media.filter(matchesMedia)
  const accept =
    acceptOverride ??
    (kind === 'sound'
      ? 'audio/mpeg,audio/ogg,audio/wav,.mp3,.ogg,.wav'
      : kind === 'video'
        ? 'video/webm,video/mp4,.webm,.mp4'
        : kind === 'imageOnly'
          ? 'image/png,image/jpeg,image/gif,image/webp'
          : 'image/png,image/jpeg,image/gif,image/webp,video/webm,video/mp4')
  const limits =
    restricted && allowedExts.size === 1 && allowedExts.has('mp4')
      ? 'MP4 up to 50 MB'
      : kind === 'sound'
        ? 'MP3, OGG or WAV, up to 5 MB'
        : kind === 'video'
          ? 'WebM or MP4 up to 50 MB'
          : kind === 'imageOnly'
            ? 'PNG, JPEG, GIF or WebP up to 10 MB'
            : 'PNG, JPEG, GIF or WebP up to 10 MB, WebM or MP4 up to 50 MB'
  const fieldLabel =
    label ??
    (kind === 'sound'
      ? 'Sound'
      : kind === 'video'
        ? 'Video'
        : kind === 'imageOnly'
          ? 'Poster'
          : 'Image or video')
  const noneLabel =
    emptyLabel ??
    (kind === 'sound'
      ? 'No sound'
      : kind === 'video'
        ? 'No video'
        : kind === 'imageOnly'
          ? 'No poster'
          : 'No image')
  const uploadnoun =
    kind === 'sound'
      ? 'a sound'
      : kind === 'video'
        ? 'a video'
        : kind === 'imageOnly'
          ? 'an image'
          : 'an image or video'
  const hasMissing = (kind !== 'sound' || !builtins) && !!value && !list.some((m) => m.id === value)
  const missingMedia = hasMissing ? media.find((m) => m.id === value) : undefined
  useLayoutEffect(() => {
    latest.current = {
      onChange,
      onUploaded,
      onFile,
      matches: matchesMedia,
      mismatch: () => mismatchProblem(kind, fieldLabel, restricted, allowedExts),
    }
  })

  const showError = (message: string, hint?: string) => {
    setFeedback({ state: 'error', message: hint ? `${message} ${hint}` : message })
  }

  const handleSelectedFile = (f: File | undefined) => {
    if (!f || uploadingRef.current || busy === 'upload') return
    const raw = rawMimeOf(f)
    const ext = extOf(f.name)
    if (raw === 'image/svg+xml' || ext === 'svg') {
      showError(
        'SVG images aren’t allowed, because they can carry scripts.',
        'Export it as PNG or WebP instead.',
      )
      return
    }
    const effectiveRaw = raw === 'application/octet-stream' ? '' : raw
    const fmt = formatForFile(f)
    const extFmt = formatByExt(ext)
    const knownMismatch =
      (effectiveRaw !== '' && (fmt === null || !fieldFormats.some((x) => x.mime === fmt.mime))) ||
      (effectiveRaw === '' &&
        extFmt !== null &&
        !fieldFormats.some((x) => x.mime === extFmt.mime)) ||
      (restricted && extFmt !== null && !allowedExts.has(ext))
    if (knownMismatch) {
      const mismatch = mismatchProblem(kind, fieldLabel, restricted, allowedExts, f)
      showError(mismatch.message, mismatch.hint)
      return
    }
    const problem = checkUpload(f)
    if (problem) {
      showError(problem.message, problem.hint)
      return
    }
    uploadingRef.current = true
    const startRev = ++selectionRevRef.current
    if (progressTimerRef.current !== null) clearInterval(progressTimerRef.current)
    setFeedback({ state: 'uploading', fileName: f.name, pct: 18 })
    progressTimerRef.current = setInterval(() => {
      setFeedback((prev) =>
        prev.state === 'uploading' && prev.pct < 90
          ? { ...prev, pct: Math.min(90, prev.pct + 18) }
          : prev,
      )
    }, 180)
    let uploadErr: unknown = null
    void run(
      'upload',
      async () => {
        try {
          return await client.upload(f, f.name)
        } catch (err) {
          uploadErr = err
          throw err
        }
      },
      {
        once: true,
        quiet: true,
        success: (m) =>
          (!cancelOnUnmount || mountedRef.current) && latest.current?.matches(m)
            ? `${m.name} uploaded.`
            : null,
      },
    ).then((m) => {
      uploadingRef.current = false
      if (progressTimerRef.current !== null) {
        clearInterval(progressTimerRef.current)
        progressTimerRef.current = null
      }
      if (cancelOnUnmount && !mountedRef.current) return
      const now = latest.current
      if (!m || !now) {
        if (!mountedRef.current) {
          if (uploadErr) {
            const desc = describeError(uploadErr)
            toast({ tone: 'error', message: desc.message, hint: desc.hint })
          }
          return
        }
        if (uploadErr) {
          const desc = describeError(uploadErr)
          setFeedback({
            state: 'error',
            message: desc.hint ? `${desc.message} ${desc.hint}` : desc.message,
          })
        } else {
          setFeedback((prev) => (prev.state === 'uploading' ? { state: 'idle' } : prev))
        }
        return
      }
      // The file is in the library whatever the field takes now.
      now.onUploaded(m)
      now.onFile?.(f, m)
      if (!now.matches(m)) {
        const mismatch = now.mismatch()
        if (mountedRef.current) {
          setFeedback({ state: 'error', message: `${mismatch.message} ${mismatch.hint}` })
        } else {
          toast({ tone: 'error', message: mismatch.message, hint: mismatch.hint })
        }
        return
      }
      if (mountedRef.current) {
        setFeedback({
          state: 'done',
          fileName: m.name,
          detail: formatSize(m.bytes || f.size),
        })
      }
      if (selectionRevRef.current !== startRev) return
      expectedValueRef.current = m.id
      now.onChange(m.id)
    })
  }

  const renderControl = (fieldProps?: {
    id?: string
    'aria-describedby'?: string
    'aria-invalid'?: boolean
  }) => (
    <div
      data-media-upload=""
      data-dragover={dragOver ? 'true' : undefined}
      data-upload-state={feedback.state !== 'idle' ? feedback.state : undefined}
      onDragEnter={(e) => {
        if (!hasDraggedFiles(e.dataTransfer)) return
        e.preventDefault()
        dragDepthRef.current += 1
        setDragOver(true)
      }}
      onDragOver={(e) => {
        if (!hasDraggedFiles(e.dataTransfer)) return
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
        setDragOver(true)
      }}
      onDragLeave={() => {
        if (dragDepthRef.current > 0) dragDepthRef.current -= 1
        if (dragDepthRef.current === 0) setDragOver(false)
      }}
      onDrop={(e) => {
        if (!hasDraggedFiles(e.dataTransfer)) return
        e.preventDefault()
        dragDepthRef.current = 0
        setDragOver(false)
        handleSelectedFile(e.dataTransfer.files?.[0])
      }}
      className={cx('fc-drop-box', dragOver && 'is-dragover')}
    >
      <div className="fc-upload-row flex flex-wrap items-center gap-2">
        <Select
          {...fieldProps}
          aria-label={selectAriaLabel ?? (bare ? fieldLabel : undefined)}
          value={value ?? ''}
          onChange={(e) => {
            selectionRevRef.current += 1
            if (feedback.state === 'done' || feedback.state === 'error') {
              setFeedback({ state: 'idle' })
            }
            onChange(e.target.value || null)
          }}
          className="min-w-[140px] flex-1"
        >
          <option value="">{noneLabel}</option>
          {value && hasMissing && (
            <option value={value}>
              {missingMedia?.name ?? (value.startsWith('asset:') ? 'Built-in file' : value)}
            </option>
          )}
          {kind === 'sound' && builtins ? (
            <>
              {SOUND_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.sounds.map((id) => (
                    <option key={id} value={`${BUILTIN_SOUND_PREFIX}${id}`}>
                      {SOUND_LABEL[id]}
                    </option>
                  ))}
                </optgroup>
              ))}
              {(list.length > 0 || (value && !ruleBuiltinSound(value))) && (
                <optgroup label="Your sounds">
                  {list.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </>
          ) : (
            list.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))
          )}
        </Select>
        {kind === 'sound' && builtins && ruleBuiltinSound(value) && (
          <IconButton
            variant="secondary"
            label={`Play ${SOUND_LABEL[ruleBuiltinSound(value) ?? 'none']}`}
            onClick={() => {
              unlockAudio()
              const b = ruleBuiltinSound(value)
              if (b) playBuiltin(b, volume ?? 70, true)
            }}
          >
            <Play size={16} />
          </IconButton>
        )}
        <input
          ref={file}
          type="file"
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            handleSelectedFile(f)
          }}
        />
        <Button
          type="button"
          variant="primary"
          size="md"
          icon={<UploadSimple size={16} />}
          busy={busy === 'upload'}
          title={limits}
          aria-label={`Upload ${uploadnoun} (${limits})`}
          onClick={() => file.current?.click()}
          className="shrink-0"
        >
          Upload
        </Button>
      </div>
      <p className="fc-spec-note m-0 mt-1.5 text-[13px] leading-[1.45] text-text-3">
        {dragOver ? `Drop ${uploadnoun} to upload.` : `Drop a file here or upload. ${limits}.`}
      </p>
      {feedback.state === 'uploading' && (
        <div className="fc-upload-feedback mt-2">
          <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-text">
            <span role="status" className="min-w-0 truncate">
              Uploading {feedback.fileName}…
            </span>
            <span aria-hidden="true" className="shrink-0 font-mono text-text-2 tabular-nums">
              {feedback.pct}%
            </span>
          </div>
          <div className="fc-upload-bar mt-1.5" aria-hidden="true">
            <span
              style={{
                transform: `scaleX(${Math.min(1, Math.max(0.05, feedback.pct / 100))})`,
              }}
            />
          </div>
        </div>
      )}
      {feedback.state === 'done' && (
        <div
          role="status"
          className="fc-upload-feedback is-done mt-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-text">
            <CheckCircle size={16} weight="fill" className="shrink-0 text-ok" aria-hidden="true" />
            <span className="min-w-0 truncate">
              {feedback.fileName} uploaded ({feedback.detail})
            </span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback({ state: 'idle' })}
            className="fc-press shrink-0 rounded-[6px] px-2 py-1 text-[13px] font-semibold text-text-2 hover:bg-surface-3 hover:text-text max-[479px]:min-h-10"
          >
            Dismiss
          </button>
        </div>
      )}
      {feedback.state === 'error' && (
        <div
          role="alert"
          className="fc-upload-feedback is-error mt-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="flex min-w-0 items-start gap-1.5 text-[13px] leading-snug font-medium text-danger">
            <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">{feedback.message}</span>
          </span>
          <button
            type="button"
            onClick={() => file.current?.click()}
            className="fc-press shrink-0 rounded-[6px] border border-line-strong bg-surface-1 px-2.5 py-1 text-[13px] font-semibold text-text hover:bg-surface-2 max-[479px]:min-h-10"
          >
            Pick another
          </button>
        </div>
      )}
    </div>
  )

  if (bare) return renderControl()

  return (
    <Field
      label={fieldLabel}
      {...(hint !== undefined ? { hint } : {})}
      {...(optional !== undefined ? { optional } : {})}
    >
      {(p) => renderControl(p)}
    </Field>
  )
}
