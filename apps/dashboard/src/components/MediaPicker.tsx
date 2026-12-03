import { useLayoutEffect, useRef } from 'react'
import { Play, UploadSimple } from '@phosphor-icons/react'
import {
  BUILTIN_SOUND_PREFIX,
  SOUND_GROUPS,
  SOUND_LABEL,
  ruleBuiltinSound,
  type Media,
  type MediaKind,
} from '@ferrocast/api'
import { Button, Field, IconButton, Select, toast } from '@ferrocast/ui'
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
  if (raw) return FORMATS.find((x) => x.mime === raw) ?? null
  return formatByExt(extOf(f.name))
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
    return { message: fmt.tooLarge, hint: 'Trim or compress it, then try again.' }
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
): { message: string; hint: string } {
  if (restricted) {
    if (allowedExts.size === 1 && allowedExts.has('mp4')) {
      return {
        message: `${fieldLabel} needs an MP4 video.`,
        hint: 'Choose an MP4 file instead.',
      }
    }
    const labels = [...allowedExts].map((e) => e.toUpperCase()).join(', ')
    const dotExts = [...allowedExts].map((e) => `.${e}`).join(', ')
    return {
      message: `${fieldLabel} needs ${labels}.`,
      hint: `Choose a matching file (${dotExts}) instead.`,
    }
  }
  switch (kind) {
    case 'sound':
      return {
        message: `${fieldLabel} needs a sound.`,
        hint: 'Choose an MP3, OGG or WAV file instead.',
      }
    case 'video':
      return {
        message: `${fieldLabel} needs a video.`,
        hint: 'Choose a WebM or MP4 file instead.',
      }
    case 'imageOnly':
      return {
        message: `${fieldLabel} needs an image.`,
        hint: 'Choose a PNG, JPEG, GIF or WebP file instead.',
      }
    case 'image':
      return {
        message: `${fieldLabel} needs an image or video.`,
        hint: 'Choose a PNG, JPEG, GIF, WebP, WebM or MP4 file instead.',
      }
  }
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
}: MediaPickerProps) {
  const client = useClient()
  const file = useRef<HTMLInputElement>(null)
  const { run, busy } = useAction()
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
  const hasMissing = kind !== 'sound' && !!value && !list.some((m) => m.id === value)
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

  return (
    <Field
      label={fieldLabel}
      {...(hint !== undefined ? { hint } : {})}
      {...(optional !== undefined ? { optional } : {})}
    >
      {(p) => (
        <div className="flex gap-2">
          <Select
            {...p}
            value={value ?? ''}
            onChange={(e) => {
              selectionRevRef.current += 1
              onChange(e.target.value || null)
            }}
            className="min-w-0 flex-1"
          >
            <option value="">{noneLabel}</option>
            {value && hasMissing && (
              <option value={value}>
                {missingMedia?.name ?? (value.startsWith('asset:') ? 'Built-in file' : value)}
              </option>
            )}
            {kind === 'sound' ? (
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
          {kind === 'sound' && ruleBuiltinSound(value) && (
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
              if (!f) return
              const problem = checkUpload(f)
              if (problem) {
                toast({ tone: 'error', message: problem.message, hint: problem.hint })
                return
              }
              const fmt = formatForFile(f)
              const ext = extOf(f.name)
              const extFmt = formatByExt(ext)
              const knownMismatch =
                (fmt !== null && !fieldFormats.some((x) => x.mime === fmt.mime)) ||
                (restricted && extFmt !== null && !allowedExts.has(ext))
              if (knownMismatch) {
                const mismatch = mismatchProblem(kind, fieldLabel, restricted, allowedExts)
                toast({ tone: 'error', message: mismatch.message, hint: mismatch.hint })
                return
              }
              const startRev = ++selectionRevRef.current
              void run('upload', () => client.upload(f, f.name), {
                success: (m) => (latest.current?.matches(m) ? `${m.name} uploaded.` : null),
              }).then((m) => {
                const now = latest.current
                if (!m || !now) return
                // The file is in the library whatever the field takes now.
                now.onUploaded(m)
                now.onFile?.(f, m)
                if (!now.matches(m)) {
                  const mismatch = now.mismatch()
                  toast({ tone: 'error', message: mismatch.message, hint: mismatch.hint })
                  return
                }
                if (selectionRevRef.current !== startRev) return
                now.onChange(m.id)
              })
            }}
          />
          <Button
            type="button"
            icon={<UploadSimple size={16} />}
            busy={busy === 'upload'}
            title={limits}
            aria-label={`Upload ${uploadnoun} (${limits})`}
            onClick={() => file.current?.click()}
          >
            Upload
          </Button>
        </div>
      )}
    </Field>
  )
}
