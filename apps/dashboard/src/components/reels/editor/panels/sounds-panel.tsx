import { useEffect, useMemo, useRef, useState } from 'react'
import { Play, Plus, Stop, UploadSimple } from '@phosphor-icons/react'
import type { PackAsset } from '@ferrocast/api'
import { Button, cx } from '@ferrocast/ui'
import { useEditor } from '../context'
import { addAudioAt } from '../ops'
import { AssetBrowser, FavStarButton, type BrowserEntry } from '../ui/AssetBrowser'
import { useApply } from '../use-store'
import type { PacksState } from '../use-packs'

function soundBars(seed: string): number[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < 16; i++) {
    h = Math.imul(h ^ (i + 1), 16777619)
    bars.push(28 + (Math.abs(h) % 72))
  }
  return bars
}

export function SoundsPanel({
  packs,
  onUploadSound,
}: {
  packs: PacksState
  onUploadSound: (files: FileList) => Promise<void>
}) {
  const { api, store } = useEditor()
  const apply = useApply()
  const fileRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playingKey, setPlayingKey] = useState<string | null>(null)

  useEffect(
    () => () => {
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
    },
    [],
  )

  const entries = useMemo<BrowserEntry[]>(
    () =>
      packs.assetsOfKind('sound').map(({ packId, packName, asset }) => ({
        key: `${packId}/${asset.path}`,
        packId,
        packName,
        asset,
      })),
    [packs],
  )

  const togglePlay = (entry: BrowserEntry) => {
    const key = entry.key
    if (playingKey === key) {
      audioRef.current?.pause()
      setPlayingKey(null)
      return
    }
    audioRef.current?.pause()
    const src = api.packUrl(entry.packId, entry.asset.path)
    const audio = new Audio(src)
    audioRef.current = audio
    setPlayingKey(key)
    audio.onended = () => setPlayingKey((cur) => (cur === key ? null : cur))
    audio.onerror = () => setPlayingKey((cur) => (cur === key ? null : cur))
    void audio.play().catch(() => {
      setPlayingKey((cur) => (cur === key ? null : cur))
    })
  }

  const addSound = (packId: string, asset: PackAsset) => {
    const ref = `${packId}/${asset.path}`
    const playhead = store.getPlayhead()
    let createdId: string | null = null
    const res = apply(
      (cur) => {
        const r = addAudioAt(cur, { kind: 'pack', ref }, playhead, {
          dur: asset.dur ?? 1500,
          hint: asset.path.replace(/\W+/g, ''),
        })
        createdId = r.addedId
        return r.res
      },
      { group: `Add ${asset.title}` },
    )
    if (!res.ok) return
    if (createdId) store.getState().select({ kind: 'audio', id: createdId })
  }

  return (
    <section className="re-panel" data-panel="sounds" aria-label="Sounds">
      <div className="re-panel-head">
        <Button
          variant="outline"
          size="sm"
          icon={<UploadSimple size={14} aria-hidden="true" />}
          onClick={() => fileRef.current?.click()}
        >
          Add your sound
        </Button>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept="audio/*,.mp3,.wav,.ogg,.m4a"
          aria-label="Add your own sound"
          onChange={(e) => {
            if (e.target.files?.length) void onUploadSound(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      <AssetBrowser
        kind="sound"
        packs={packs}
        entries={entries}
        columns={1}
        rowEstimatePx={56}
        searchPlaceholder="Search sounds"
        filterLabel="Sound categories"
        emptyLabel="Install a sound pack or upload an audio file."
        onSelectEntry={(entry) => addSound(entry.packId, entry.asset)}
        renderItem={(entry, { favorite, onToggleFavorite, onInteract }) => {
          const playing = playingKey === entry.key
          const bars = soundBars(entry.key)
          const durSec = `${((entry.asset.dur ?? 1500) / 1000).toFixed(1)}s`
          return (
            <div className="re-snd">
              <button
                type="button"
                className="re-snd-play"
                aria-pressed={playing}
                aria-label={playing ? `Stop ${entry.asset.title}` : `Play ${entry.asset.title}`}
                onClick={() => togglePlay(entry)}
              >
                {playing ? (
                  <Stop size={13} weight="fill" aria-hidden="true" />
                ) : (
                  <Play size={13} weight="fill" aria-hidden="true" />
                )}
              </button>

              <div className="re-snd-mid">
                <div className="re-snd-meta">
                  <span className="re-snd-title">{entry.asset.title}</span>
                  <span className="re-snd-dur">{durSec}</span>
                </div>
                <div
                  className={cx('re-snd-wave')}
                  data-playing={playing ? 'true' : undefined}
                  aria-hidden="true"
                >
                  {bars.map((h, i) => (
                    <span
                      key={i}
                      className="re-snd-bar"
                      style={{ height: `${Math.max(20, h)}%` }}
                    />
                  ))}
                </div>
              </div>

              <div className="re-snd-actions">
                <FavStarButton
                  active={favorite}
                  title={entry.asset.title}
                  onToggle={onToggleFavorite}
                />
                <button
                  type="button"
                  className="re-ib re-ib-sm"
                  aria-label={`Add ${entry.asset.title}`}
                  onClick={onInteract}
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )
        }}
      />
    </section>
  )
}
