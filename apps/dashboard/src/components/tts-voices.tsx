// Settings › Text-to-speech › Voice (API.md §4 TTS, §9.4). One picker for every voice: this
// computer's own (free) and, with Pro, Ferrocast voices (Hindi and Indian English first),
// read on Ferrocast's servers. Picking a Ferrocast voice keeps the system voice as the
// backup, which reads whenever a Ferrocast voice can't. Preview plays a sample line through
// the same path alerts use. Not Pro but on sale: one calm line, no nagging.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Play, WarningCircle } from '@phosphor-icons/react'
import {
  cloudUsageLine,
  cloudUsageShare,
  isCloudVoice,
  isFerrocastVoice,
  isLocalNeuralVoice,
  proApi,
  proPanelState,
  splitVoices,
  ttsVoicesApi,
  type TtsCloudView,
  type TtsLocalModelStatus,
  type TtsPreview,
  type TtsVoice,
  type TtsVoiceItem,
} from '@ferrocast/api'
import { Badge, Button, Field, InfoTip, Select, cx, toast } from '@ferrocast/ui'
import { ProChip } from './pro/ProChip'
import { PRO_LINE } from './pro/ProPanel'
import { useAction, useClient, useResource } from '../lib/hooks'
import { href } from '../lib/router'

type Props = {
  /** The system voice saved in the TTS settings (the backup when a Ferrocast voice is picked). */
  systemVoice: string
  voices: TtsVoice[]
  disabled: boolean
  /** Saves the system voice in the TTS settings. */
  onSystemVoice: (id: string) => void
}

function label(v: TtsVoiceItem): string {
  return isFerrocastVoice(v.id) ? v.name : `${v.name}, ${v.language}`
}

export function TtsVoicePicker({ systemVoice, voices, disabled, onSystemVoice }: Props) {
  const client = useClient()
  const api = useMemo(() => ttsVoicesApi(client), [client])
  const pro = useResource((c) => proApi(c).status())
  const cloud = useResource((c) => ttsVoicesApi(c).cloud())
  const setCloud = cloud.set
  const { run, busy } = useAction()
  const [heard, setHeard] = useState<TtsPreview | null>(null)
  const [liveVoices, setLiveVoices] = useState<TtsVoice[] | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    setLiveVoices(null)
  }, [voices])

  const state = pro.error ? 'hidden' : proPanelState(pro.data, 'tts')
  const view: TtsCloudView | null = cloud.data
  const viewRef = useRef(view)
  viewRef.current = view
  const localModel = view?.local_model ?? null
  const activeVoices = liveVoices ?? voices
  const { system, cloud: cloudVoices, local: localVoices } = splitVoices(activeVoices)
  const open = state === 'open' && (!!view?.available || localVoices.length > 0 || !!localModel)
  const picked = open && view?.voice ? view.voice : systemVoice
  const usingCloud = isCloudVoice(picked)
  const usingFerrocast = isFerrocastVoice(picked)

  const refreshVoices = useCallback(async () => {
    try {
      const next = await client.ttsVoices()
      setLiveVoices(next)
    } catch {
      // Keep existing list if refresh fails transiently.
    }
  }, [client])

  useEffect(() => {
    if (localModel?.state !== 'downloading') return
    const timer = window.setInterval(() => {
      void api
        .localModel()
        .then((next) => {
          const fallback = viewRef.current
          if (fallback) setCloud((cur) => ({ ...(cur ?? fallback), local_model: next }))
          if (next.state !== 'downloading') {
            void refreshVoices()
          }
        })
        .catch(() => undefined)
    }, 800)
    return () => window.clearInterval(timer)
  }, [api, localModel?.state, refreshVoices, setCloud])

  const pick = async (id: string) => {
    setHeard(null)
    if (isFerrocastVoice(id)) {
      const next = await run('voice', () => api.setCloud(id))
      if (next) cloud.set(next)
      return
    }
    onSystemVoice(id)
    if (view?.voice) {
      const next = await run('voice', () => api.setCloud(null))
      if (next) cloud.set(next)
    }
  }

  const installLocal = async () => {
    const next = await run('install-local', () => api.installLocalModel())
    if (!next) return
    const curView = viewRef.current
    if (curView) cloud.set((cur) => ({ ...(cur ?? curView), local_model: next }))
    else cloud.reload()
    if (next.installed) await refreshVoices()
  }

  const removeLocal = async () => {
    const next = await run('remove-local', () => api.removeLocalModel())
    if (!next) return
    // Reflect the removed model immediately even if clearing the active voice fails next.
    const curView = viewRef.current
    if (curView) cloud.set((cur) => ({ ...(cur ?? curView), local_model: next }))
    else cloud.reload()
    if (isLocalNeuralVoice(curView?.voice)) {
      const cleared = await run('voice', () => api.setCloud(null))
      if (cleared) cloud.set({ ...cleared, local_model: next })
    }
    await refreshVoices()
  }

  const preview = async () => {
    const p = await run('preview', () => api.preview(picked || undefined))
    if (usingCloud) cloud.reload()
    if (!p) return
    setHeard(p)
    const url =
      p.url.startsWith('data:') || p.url.startsWith('blob:') ? p.url : client.mediaUrl(p.media_id)
    audio.current?.pause()
    const a = new Audio(url)
    audio.current = a
    a.play().catch(() =>
      toast({
        tone: 'error',
        message: 'Couldn’t play the preview here.',
        hint: 'Check this device’s sound output, then try again.',
      }),
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="tts-voice">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Voice" className="min-w-0 flex-1">
          {(p) => (
            <Select
              {...p}
              disabled={disabled || busy === 'voice'}
              value={picked}
              onChange={(e) => void pick(e.target.value)}
            >
              <option value="">This computer’s default</option>
              {open && localVoices.length > 0 && (
                <optgroup label="Local neural voices (Pro, Unlimited)">
                  {localVoices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {label(v)}
                    </option>
                  ))}
                </optgroup>
              )}
              {open && cloudVoices.length > 0 && (
                <optgroup label="Ferrocast voices (Pro)">
                  {cloudVoices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {label(v)}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="On this computer">
                {system.map((v) => (
                  <option key={v.id} value={v.id}>
                    {label(v)}
                  </option>
                ))}
              </optgroup>
            </Select>
          )}
        </Field>
        <Button
          variant="outline"
          icon={<Play size={16} weight="fill" />}
          busy={busy === 'preview'}
          disabled={disabled}
          onClick={() => void preview()}
          className="sm:w-auto"
        >
          Preview
        </Button>
      </div>

      {heard?.notice && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-control bg-warn-soft px-3 py-2 text-[15px] text-warn"
        >
          <WarningCircle size={18} weight="bold" className="mt-px shrink-0" aria-hidden="true" />
          <span>
            {heard.local ? heard.notice : `${heard.notice} You heard this PC’s voice instead.`}
          </span>
        </p>
      )}

      {open && usingFerrocast && (
        <Field
          label="Backup voice"
          hint="Reads when Ferrocast voices can’t."
          className="sm:max-w-[26rem]"
        >
          {(p) => (
            <Select
              {...p}
              disabled={disabled}
              value={systemVoice}
              onChange={(e) => onSystemVoice(e.target.value)}
            >
              <option value="">This computer’s default</option>
              {system.map((v) => (
                <option key={v.id} value={v.id}>
                  {label(v)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      {state === 'open' && view && (view.available || localModel) && (
        <CloudCard
          view={view}
          hideFallback={Boolean(heard?.notice)}
          busy={busy}
          onInstallLocal={() => void installLocal()}
          onRemoveLocal={() => void removeLocal()}
        />
      )}

      {state === 'locked' && (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-line bg-surface-2 px-4 py-3"
          data-testid="tts-pro-line"
        >
          <span className="text-[16px] font-semibold text-text">Ferrocast voices</span>
          <ProChip />
          <p className="basis-full text-sm text-text-2">
            Natural Hindi and Indian English voices. {PRO_LINE}{' '}
            <a
              href={href({ name: 'settings', section: 'pro' })}
              className="font-semibold text-accent-text underline-offset-2 hover:underline"
            >
              Settings › Pro
            </a>
          </p>
        </div>
      )}
    </div>
  )
}

function CloudCard({
  view,
  hideFallback = false,
  busy,
  onInstallLocal,
  onRemoveLocal,
}: {
  view: TtsCloudView
  hideFallback?: boolean
  busy: string | null
  onInstallLocal: () => void
  onRemoveLocal: () => void
}) {
  const u = view.usage
  const share = u ? cloudUsageShare(u) : 0
  const resetDay = u
    ? new Date(u.reset_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
    : null
  const lm: TtsLocalModelStatus | undefined = view.local_model

  return (
    <div
      className="flex flex-col gap-3 rounded-panel border border-line bg-surface-2 px-4 py-4 sm:px-5"
      data-testid="tts-cloud"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-display text-[18px] font-bold tracking-[-0.02em] text-text">
          Ferrocast voices
        </span>
        <ProChip />
      </div>
      <p className="max-w-[60ch] text-[15.5px] leading-relaxed text-text-2">
        Natural Hindi and Indian English voices. Only messages that pass your rules are sent.
      </p>
      {u && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[16px] font-semibold text-text tabular-nums" data-testid="tts-usage">
            {cloudUsageLine(u)}
          </p>
          <div
            role="meter"
            aria-label="Characters used this month"
            aria-valuemin={0}
            aria-valuemax={u.limit}
            aria-valuenow={Math.min(u.used, u.limit)}
            className="h-1.5 w-full max-w-[26rem] overflow-hidden rounded-full bg-surface-3"
          >
            <div
              className={cx('h-full rounded-full', share >= 1 ? 'bg-warn' : 'bg-accent')}
              style={{ width: `${Math.max(share * 100, share > 0 ? 2 : 0)}%` }}
            />
          </div>
          {resetDay && <p className="text-[14px] text-text-3">Starts again on {resetDay}.</p>}
        </div>
      )}

      {lm && (
        <div
          className="flex flex-col gap-2 border-t border-line pt-3"
          data-testid="tts-local-model"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[15.5px] font-semibold text-text">Unlimited local voices</span>
              <InfoTip label="About unlimited local voices">
                Downloads Kokoro neural voices to your PC (~{lm.mb} MB). Runs locally with zero
                monthly character limits and automatically takes over if cloud quota runs out.
              </InfoTip>
              {lm.installed && <Badge tone="ok">Installed</Badge>}
            </div>

            {lm.state === 'ready' ? (
              <Button
                variant="outline"
                size="sm"
                busy={busy === 'remove-local'}
                onClick={onRemoveLocal}
              >
                Remove
              </Button>
            ) : lm.state === 'downloading' ? (
              <span className="text-[14px] font-medium text-text-2 tabular-nums">
                Downloading {lm.percent}%
              </span>
            ) : lm.available === false ? (
              <Badge tone="neutral">Coming soon</Badge>
            ) : (
              <Button
                variant="outline"
                size="sm"
                busy={busy === 'install-local'}
                onClick={onInstallLocal}
              >
                {lm.state === 'failed' ? 'Retry install' : `Install (~${lm.mb} MB)`}
              </Button>
            )}
          </div>

          {lm.state === 'downloading' && (
            <div
              role="progressbar"
              aria-label="Local neural voices download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={lm.percent}
              className="h-1.5 w-full max-w-[26rem] overflow-hidden rounded-full bg-surface-3"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-200"
                style={{ width: `${Math.max(lm.percent, 2)}%` }}
              />
            </div>
          )}

          {lm.state === 'failed' && (
            <p role="alert" className="text-[14px] text-danger">
              {lm.reason}
            </p>
          )}

          {lm.installed && (
            <p className="text-[14px] text-text-2">
              Pick a local voice above for unlimited speech, or stay on cloud voices. Local takes
              over automatically if your monthly limit runs out.
            </p>
          )}
        </div>
      )}

      {(view.resting || (view.fallback && !hideFallback)) && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-control bg-warn-soft px-3 py-2 text-[15px] text-warn"
        >
          <WarningCircle size={18} weight="bold" className="mt-px shrink-0" aria-hidden="true" />
          <span>
            {view.resting
              ? lm?.installed && view.fallback_tier !== 'system'
                ? 'Ferrocast cloud voices are resting until next month. Your installed local Pro voice reads meanwhile.'
                : 'Ferrocast voices are resting until next month. This PC’s voice reads meanwhile.'
              : view.fallback_tier === 'local'
                ? view.fallback
                : `${view.fallback} This PC’s voice read it instead.`}
          </span>
        </p>
      )}
    </div>
  )
}

/**
 * "Test voice": speaks a sample line in the voice saved in Settings, through the same path
 * alerts use (the engine synthesises it, a Ferrocast voice counts its characters). Used in the
 * alert editor's Read aloud section, so the voice can be heard without leaving the page.
 */
export function TestVoiceButton({ className }: { className?: string }) {
  const client = useClient()
  const { run, busy } = useAction()
  const audio = useRef<HTMLAudioElement | null>(null)
  useEffect(() => () => audio.current?.pause(), [])

  const test = async () => {
    const p = await run('test-voice', () => ttsVoicesApi(client).preview())
    if (!p) return
    if (p.notice)
      toast({
        tone: 'warn',
        message: p.notice,
        ...(p.local ? {} : { hint: 'You heard this PC’s voice instead.' }),
      })
    const url =
      p.url.startsWith('data:') || p.url.startsWith('blob:') ? p.url : client.mediaUrl(p.media_id)
    audio.current?.pause()
    const a = new Audio(url)
    audio.current = a
    a.play().catch(() =>
      toast({
        tone: 'error',
        message: 'Couldn’t play the sample here.',
        hint: 'Check this device’s sound output, then try again.',
      }),
    )
  }

  return (
    <Button
      variant="outline"
      icon={<Play size={16} weight="fill" />}
      busy={busy === 'test-voice'}
      onClick={() => void test()}
      className={className}
      data-testid="test-voice"
    >
      Test voice
    </Button>
  )
}
