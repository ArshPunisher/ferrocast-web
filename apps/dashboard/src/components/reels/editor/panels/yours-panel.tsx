import { useEffect, useRef, useState } from 'react'
import {
  File as FileIcon,
  FilmStrip,
  Image as ImageIcon,
  MusicNote,
  Play,
  Plus,
  Stop,
  TextAa,
} from '@phosphor-icons/react'
import type { ImportedMedia } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { useEditor } from '../context'
import {
  addAudioAt,
  addOverlayAt,
  appendImportedVideoSegment,
  setFontRefForCaptions,
  setTextProps,
} from '../ops'
import { useApply, useReelSelector } from '../use-store'

const ACCEPT =
  'video/mp4,video/quicktime,.mp4,.mov,image/png,image/jpeg,image/webp,image/gif,audio/*,.mp3,.wav,.ogg,.m4a,.flac,.ttf,.otf'

const KIND_ICON: Record<ImportedMedia['kind'], typeof FileIcon> = {
  video: FilmStrip,
  image: ImageIcon,
  sound: MusicNote,
  font: TextAa,
}

export function YoursPanel({
  imported,
  uploading,
  mediaError,
  onUpload,
  onDismissError,
}: {
  imported: ImportedMedia[]
  uploading: { done: number; total: number } | null
  mediaError: string | null
  onUpload: (files: FileList | File[]) => Promise<void>
  onDismissError: () => void
}) {
  const { api, clock, sizes, store, say } = useEditor()
  const selection = useReelSelector((s) => s.selection)
  const apply = useApply()
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)

  const stopPreview = () => {
    const a = audioRef.current
    if (a) {
      a.pause()
      a.removeAttribute('src')
      audioRef.current = null
    }
    setPlayingId(null)
  }

  useEffect(() => stopPreview, [])

  const toggleSoundPreview = (m: ImportedMedia) => {
    if (playingId === m.id) {
      stopPreview()
      return
    }
    stopPreview()
    const url = api.mediaUrl(m.id)
    if (!url) return
    const audio = new Audio(url)
    audioRef.current = audio
    setPlayingId(m.id)
    audio.onended = () => setPlayingId((cur) => (cur === m.id ? null : cur))
    audio.onerror = () => setPlayingId((cur) => (cur === m.id ? null : cur))
    try {
      const p = audio.play()
      if (p && typeof p.catch === 'function') {
        p.catch(() => setPlayingId((cur) => (cur === m.id ? null : cur)))
      }
    } catch {
      setPlayingId(null)
    }
  }

  const addImportedMedia = (m: ImportedMedia) => {
    if (m.kind === 'image') {
      let addedId: string | null = null
      const res = apply((cur) => {
        const out = addOverlayAt(cur, { kind: 'import', ref: m.id }, clock.ms, {
          w: m.w ?? 320,
          h: m.h ?? 320,
          hint: m.name,
        })
        addedId = out.addedId
        return out.res
      })
      if (res.ok && addedId) store.getState().select({ kind: 'overlay', id: addedId })
    } else if (m.kind === 'sound') {
      let addedId: string | null = null
      const res = apply((cur) => {
        const out = addAudioAt(cur, { kind: 'import', ref: m.id }, clock.ms, {
          dur: m.dur ?? 1500,
          hint: m.name,
        })
        addedId = out.addedId
        return out.res
      })
      if (res.ok && addedId) store.getState().select({ kind: 'audio', id: addedId })
    } else if (m.kind === 'video') {
      apply((cur) => appendImportedVideoSegment(cur, m.id, m.dur ?? 5000, sizes))
    } else if (m.kind === 'font') {
      const textSel = selection.find((s) => s.kind === 'text')
      if (textSel && textSel.kind === 'text') {
        apply((cur) => {
          const item = cur.texts.find((t) => t.id === textSel.id)
          if (!item) return { ok: false, reason: "That text isn't in this reel." }
          return setTextProps(cur, item.id, {
            style: { ...item.style, font: { kind: 'import', ref: m.id } },
          })
        })
      } else {
        const res = apply((cur) => setFontRefForCaptions(cur, { kind: 'import', ref: m.id }))
        if (res.ok) say(`Applied ${m.family ?? m.name} to captions.`)
      }
    }
  }

  const pct = uploading ? Math.round((uploading.done / Math.max(1, uploading.total)) * 100) : 0

  return (
    <section className="re-panel" data-panel="yours" aria-labelledby="re-h-yours">
      <header className="re-panel-head">
        <h2 id="re-h-yours">Yours</h2>
        <Button
          variant="outline"
          size="sm"
          busy={!!uploading}
          icon={<Plus size={16} aria-hidden="true" />}
          onClick={() => {
            onDismissError()
            fileRef.current?.click()
          }}
        >
          Add files
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Add files"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.length) void onUpload(e.target.files)
            e.target.value = ''
          }}
        />
      </header>

      {uploading && (
        <div className="re-pack-prog">
          <div className="re-pack-prog-row">
            <span className="re-pct">
              {uploading.done}/{uploading.total}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Uploading files"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="re-bar"
          >
            <i style={{ transform: `scaleX(${Math.max(0.1, pct / 100)})` }} />
          </div>
        </div>
      )}

      {mediaError && (
        <p role="alert" className="re-err-inline">
          {mediaError}
        </p>
      )}

      {imported.length === 0 ? (
        <div className="re-empty">
          <FileIcon size={32} aria-hidden="true" />
          <p>Drop files anywhere</p>
        </div>
      ) : (
        <ul className="re-yours-list" aria-label="Your files">
          {imported.map((m) => {
            const IconComp = KIND_ICON[m.kind] ?? FileIcon
            const playing = playingId === m.id
            return (
              <li
                key={m.id}
                className="re-snd"
                draggable={m.kind === 'image'}
                onDragStart={(e) => {
                  if (m.kind !== 'image') return
                  e.dataTransfer.effectAllowed = 'copy'
                  e.dataTransfer.setData(
                    'application/x-ferrocast-reel-asset',
                    JSON.stringify({
                      kind: 'image',
                      refKind: 'import',
                      ref: m.id,
                      w: m.w ?? 320,
                      h: m.h ?? 320,
                      sprite: null,
                      hint: m.name,
                    }),
                  )
                }}
              >
                {m.kind === 'sound' ? (
                  <button
                    type="button"
                    className="re-ib re-ib-sm"
                    aria-label={playing ? `Stop ${m.name}` : `Play ${m.name}`}
                    onClick={() => toggleSoundPreview(m)}
                  >
                    {playing ? (
                      <Stop size={15} weight="fill" aria-hidden="true" />
                    ) : (
                      <Play size={15} weight="fill" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <IconComp size={18} aria-hidden="true" className="re-file-ic" />
                )}
                <span className="re-snd-title">{m.name}</span>
                <button
                  type="button"
                  className="re-ib re-ib-sm"
                  aria-label={`Use ${m.name}`}
                  onClick={() => addImportedMedia(m)}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
