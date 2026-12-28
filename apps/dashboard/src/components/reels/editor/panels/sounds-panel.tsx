import { useEffect, useRef, useState } from 'react'
import { MusicNotes, Play, Plus, Stop, UploadSimple } from '@phosphor-icons/react'
import { useEditor } from '../context'
import { addAudioAt } from '../ops'
import type { PacksState } from '../use-packs'
import { useApply } from '../use-store'
import {
  PackInstallRow,
  PackSearchBar,
  PacksError,
  PacksLoading,
  usePackFilter,
} from './pack-browser'

export function SoundsPanel({
  packs,
  onUploadSound,
}: {
  packs: PacksState
  onUploadSound: (files: FileList | File[]) => Promise<void>
}) {
  const { api, clock, store } = useEditor()
  const apply = useApply()
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [playingKey, setPlayingKey] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const { installed, items, tags, uninstalled } = usePackFilter(packs, 'sound', query, tag)

  const stopPreview = () => {
    const a = audioRef.current
    if (a) {
      a.pause()
      a.removeAttribute?.('src')
      audioRef.current = null
    }
    setPlayingKey(null)
  }

  useEffect(() => stopPreview, [])

  const togglePreview = (key: string, url: string) => {
    if (playingKey === key) {
      stopPreview()
      return
    }
    stopPreview()
    const audio = new Audio(url)
    audioRef.current = audio
    setPlayingKey(key)
    audio.onended = () => setPlayingKey((cur) => (cur === key ? null : cur))
    audio.onerror = () => setPlayingKey((cur) => (cur === key ? null : cur))
    try {
      const p = audio.play()
      if (p && typeof p.catch === 'function') {
        p.catch(() => setPlayingKey((cur) => (cur === key ? null : cur)))
      }
    } catch {
      setPlayingKey(null)
    }
  }

  const addSound = (packId: string, path: string, title: string, dur?: number) => {
    let addedId: string | null = null
    const res = apply((cur) => {
      const out = addAudioAt(cur, { kind: 'pack', ref: `${packId}/${path}` }, clock.ms, {
        dur: dur ?? 1000,
        hint: title,
      })
      addedId = out.addedId
      return out.res
    })
    if (res.ok && addedId) store.getState().select({ kind: 'audio', id: addedId })
  }

  return (
    <section className="re-panel" data-panel="sounds" aria-labelledby="re-h-sounds">
      <header className="re-panel-head">
        <h2 id="re-h-sounds">Sounds</h2>
        <button
          type="button"
          className="re-ib"
          aria-label="Add your own sound"
          title="Add your own sound"
          onClick={() => fileRef.current?.click()}
        >
          <UploadSimple size={18} aria-hidden="true" />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
          multiple
          aria-label="Upload sound file"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            if (e.target.files?.length) void onUploadSound(e.target.files)
            e.target.value = ''
          }}
        />
      </header>

      {packs.loading && packs.packs.length === 0 ? (
        <PacksLoading />
      ) : packs.error && packs.packs.length === 0 ? (
        <PacksError error={packs.error} onRetry={packs.reload} />
      ) : (
        <>
          {installed.length > 0 && (
            <PackSearchBar
              query={query}
              onQuery={setQuery}
              tags={tags}
              activeTag={tag}
              onTag={setTag}
              placeholder="Search sounds"
            />
          )}

          {items.length > 0 ? (
            <div className="re-snd-list" role="list" aria-label="Sounds">
              {items.map(({ packId, asset }) => {
                const key = `${packId}/${asset.path}`
                const url = api.packUrl(packId, asset.path)
                const active = playingKey === key
                const secs = asset.dur ? (asset.dur / 1000).toFixed(1) : '--'
                return (
                  <div key={key} className="re-snd" role="listitem">
                    <button
                      type="button"
                      className="re-ib re-ib-sm"
                      aria-label={active ? `Stop ${asset.title}` : `Play ${asset.title}`}
                      aria-pressed={active}
                      onClick={() => togglePreview(key, url)}
                    >
                      {active ? (
                        <Stop size={15} weight="fill" aria-hidden="true" />
                      ) : (
                        <Play size={15} weight="fill" aria-hidden="true" />
                      )}
                    </button>
                    <span className="re-snd-title">{asset.title}</span>
                    <small>{secs}</small>
                    <button
                      type="button"
                      className="re-ib re-ib-sm"
                      aria-label={`Add ${asset.title}`}
                      onClick={() => addSound(packId, asset.path, asset.title, asset.dur)}
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                )
              })}
            </div>
          ) : installed.length > 0 ? (
            <p className="re-empty-msg">No matching sounds</p>
          ) : uninstalled.length === 0 ? (
            <div className="re-empty">
              <MusicNotes size={32} aria-hidden="true" />
              <p>No sounds</p>
            </div>
          ) : null}

          {uninstalled.length > 0 && (
            <div className="re-pack-list">
              {uninstalled.map((p) => (
                <PackInstallRow key={p.id} pack={p} kind="sound" packs={packs} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
