import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import {
  ArrowClockwise,
  ArrowSquareIn,
  CaretDown,
  CaretLeft,
  CaretRight,
  DownloadSimple,
  MagnifyingGlass,
  UploadSimple,
} from '@phosphor-icons/react'
import {
  describeError,
  streamReportsApi,
  type Backup,
  type ObsState,
  type PairLink,
  type PackImportReport,
  type CrashReportsSetting,
  type Settings as SettingsData,
  type StreamReportsDecision,
  type TtsSettings,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  Field,
  InfoTip,
  Input,
  Segmented,
  Select,
  Skeleton,
  Switch,
  copyText,
  cx,
  toast,
} from '@ferrocast/ui'
import { LoadError } from '../components/Panel'
import { Group, Row, SettingsHead, SwitchRow } from '../components/settings-kit'
import {
  PlanCard,
  PlatformList,
  SignInGroup,
  useConnectedCount,
  useIsPro,
} from '../components/settings-account'
import {
  ALL_PAGES,
  GROUPS,
  PAGES,
  resolvePage,
  searchSettings,
  type SearchEntry,
  type SettingsPage,
} from '../lib/settings-nav'
import { AppearanceGroups } from '../components/appearance-settings'
import { MyLinksCard } from '../components/my-links'
import { YoutubePrivacyGroup } from '../components/youtube-privacy'
import { stateCopy } from '../components/StatusStrip'
import { THEME_EVENT } from '../components/Shell'
import { ThemePicker } from '../components/theme-picker'
import {
  THEME_APPLIED_EVENT,
  applyThemePref,
  parseThemePref,
  prefersLight,
  resolvedTheme,
} from '../lib/themes'
import { done, useAction, useClient, useNow, useResource } from '../lib/hooks'
import { DOWNLOAD_PAGE, checkedLine, refreshUpdate, summarize } from '../lib/update'
import { openUpdateDialog } from '../components/update'
import { href } from '../lib/router'
import { externalLink } from '../lib/external'
import { DiscordSettingsForm } from '../components/discord'
import { DiscordPro } from '../components/discord-pro'
import { ObsAutoDetect } from '../components/obs-detect'
import { ProSettings } from '../components/pro'
import { CloudBackups } from '../components/cloud-backups'
import { CloudSyncSettings } from '../components/cloud-sync'
import { TtsVoicePicker } from '../components/tts-voices'
import { ChatTtsGroup } from '../components/chat-tts-settings'
import { RemoteDevices } from '../components/remote'
import { MusicSettings } from '../components/music-settings'
import { AutomationsSettings } from '../components/automations-settings'
import { PluginsSettings } from '../components/plugins-settings'
import { SupportReportSection } from '../components/support-report'
import { ApiKeysSection } from '../components/api-keys'
import { useLive } from '../lib/store'
import { isCloud } from '../lib/boot'
import { CRASH_REPORTS_EVENT } from '../lib/crash-prompt'
import { STREAM_REPORTS_EVENT, reportsUnavailable } from '../lib/stream-report-prompt'
import { useWidePage } from '../lib/wide'
import { OWNER_HIDDEN_SETTINGS } from '@ferrocast/api'

/** One page of settings: its anchor and its groups (the page's own head is drawn once, above). */
function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    // Inside, layouts follow the page's own width.
    <div id={`settings-${id}`} className="@container scroll-mt-20">
      <div id={`s-${id}`}>{children}</div>
    </div>
  )
}

function Platforms() {
  return (
    <Section id="accounts">
      <PlatformList title={null} />
      <YoutubePrivacyGroup />
      <MyLinksCard />
    </Section>
  )
}

/** One toast about OBS at a time, saying what really happened. */
function obsToast(o: ObsState): void {
  if (o.state === 'connected')
    toast({
      key: 'obs',
      tone: 'ok',
      message: 'OBS connected.',
      hint: o.scene ? `Current scene: ${o.scene}.` : null,
    })
  else
    toast({
      key: 'obs',
      tone: 'warn',
      message: 'Saved, but OBS isn’t connected yet.',
      hint: o.detail ?? 'Open OBS and Ferrocast will connect by itself.',
    })
}

function Obs() {
  const client = useClient()
  const obs = useResource((c) => c.obs())
  const conn = useLive((s) => s.connectors?.obs)
  const [host, setHost] = useState('127.0.0.1')
  // The port is text while it is typed: an empty box stays empty (it used to snap to 0).
  const [port, setPort] = useState('4455')
  const [password, setPassword] = useState('')
  // What the engine says is copied in only until you start typing: its live state changes
  // reload it, and that must not overwrite an address you are half way through.
  const edited = useRef(false)
  // A second press (Enter twice) while the first is still connecting does nothing.
  const saving = useRef(false)
  const [err, setErr] = useState<string | null>(null)
  const [hostErr, setHostErr] = useState<string | null>(null)
  const [portErr, setPortErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [detectKey, setDetectKey] = useState(0)
  useEffect(() => {
    if (edited.current) return
    if (obs.data?.host) setHost(obs.data.host)
    if (obs.data?.port) setPort(String(obs.data.port))
  }, [obs.data])
  // The engine connects by itself: when the live state changes, refresh the version and
  // scene shown here.
  const live = conn?.state
  const reload = obs.reload
  const seen = useRef(live)
  useEffect(() => {
    if (seen.current !== undefined && live !== seen.current) reload()
    seen.current = live
  }, [live, reload])
  const save = async () => {
    if (saving.current) return
    const portNum = Number(port)
    setHostErr(null)
    setPortErr(null)
    let bad = false
    if (!host.trim()) {
      setHostErr('Enter the address OBS is on. On this PC that is 127.0.0.1.')
      bad = true
    }
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setPortErr('The port is a number between 1 and 65535. OBS uses 4455 unless you changed it.')
      bad = true
    }
    if (bad) {
      setErr(null)
      return
    }
    saving.current = true
    setBusy(true)
    setErr(null)
    try {
      // A blank field keeps the saved password.
      const r = await client.saveObs({
        host: host.trim(),
        port: portNum,
        ...(password ? { password } : {}),
      })
      edited.current = false
      obs.set(r)
      setPassword('')
      setDetectKey((k) => k + 1)
      obsToast(r)
    } catch (e) {
      const d = describeError(e)
      const m = d.message
      const hint = d.hint
      setErr(hint ? `${m} ${hint}` : m)
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const auto = obs.data?.auto === true
  const saved = obs.data?.has_password === true
  return (
    <Section id="obs">
      {obs.error && !obs.data ? (
        <LoadError error={obs.error} onRetry={obs.reload} />
      ) : !obs.data ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <ObsAutoDetect
            key={detectKey}
            connected={conn?.state === 'connected'}
            onUsed={(o) => {
              edited.current = false
              obs.set(o)
              obsToast(o)
            }}
          />
          <Group
            title="Connection"
            note="In OBS: Tools, WebSocket Server Settings, tick “Enable WebSocket server”. OBS on another PC? Copy its “Show Connect Info” address and password here."
          >
            <Row
              label="Status"
              description={
                conn && conn.state !== 'connected' && conn.detail
                  ? conn.detail
                  : [
                      conn?.state === 'connected' && obs.data?.version
                        ? `OBS ${obs.data.version}`
                        : null,
                      auto ? 'Using OBS’s own settings' : null,
                    ]
                      .filter(Boolean)
                      .join('. ') || null
              }
              control={
                conn && (
                  <Badge tone={stateCopy(conn).tone === 'ok' ? 'ok' : 'warn'}>
                    {stateCopy(conn).label}
                  </Badge>
                )
              }
            />
            <Row>
              <form
                className="grid grid-cols-1 gap-3 @md:grid-cols-[1fr_120px]"
                onSubmit={(e) => {
                  e.preventDefault()
                  void save()
                }}
              >
                <Field label="Address" error={hostErr}>
                  {(p) => (
                    <Input
                      {...p}
                      value={host}
                      onChange={(e) => {
                        edited.current = true
                        setHost(e.target.value)
                      }}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <Field label="Port" error={portErr}>
                  {(p) => (
                    <Input
                      {...p}
                      type="number"
                      inputMode="numeric"
                      value={port}
                      onChange={(e) => {
                        edited.current = true
                        setPort(e.target.value)
                      }}
                    />
                  )}
                </Field>
                <Field
                  label="Password"
                  className="@md:col-span-2"
                  hint={
                    auto && saved
                      ? 'Read from OBS. Type one only to use a different password.'
                      : 'Stays on this computer, never shown or exported.'
                  }
                  error={err}
                >
                  {(p) => (
                    <Input
                      {...p}
                      type="password"
                      value={password}
                      placeholder={
                        saved ? (auto ? 'From OBS. Type to replace' : 'Saved. Type to replace') : ''
                      }
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <div className="@md:col-span-2">
                  <Button type="submit" variant="primary" busy={busy}>
                    Connect OBS
                  </Button>
                </div>
              </form>
            </Row>
          </Group>
        </>
      )}
    </Section>
  )
}

/**
 * Saves a whole settings object at once, showing it at once. If the save fails the screen goes
 * back to the last thing the engine confirmed (not just to the value before this tap: with two
 * quick taps that value was itself unsaved), once no save is still waiting.
 */
function useRollbackSave<T>(
  res: { data: T | null; set: (v: T | ((prev: T | null) => T)) => void },
  run: ReturnType<typeof useAction>['run'],
  key: string,
  send: (v: T) => Promise<unknown>,
): (next: T) => void {
  const confirmed = useRef<T | null>(null)
  const waiting = useRef(0)
  return (next) => {
    if (waiting.current === 0) confirmed.current = res.data
    waiting.current++
    res.set(next)
    void run(key, () => done(send(next)))
      .then((ok) => {
        if (ok) confirmed.current = next
      })
      .finally(() => {
        waiting.current--
        if (waiting.current === 0 && confirmed.current && confirmed.current !== next) {
          // Nothing is waiting any more: show what the engine really has.
          const good = confirmed.current
          res.set((now) => (now === good ? now : good))
        }
      })
  }
}

/**
 * A number box that may be empty while it is typed and is checked when you leave it: out of
 * range snaps to the nearest limit, empty goes back to what it was. (Snapping on every key
 * made "10" impossible to type from empty.)
 */
function NumberBox({
  value,
  min,
  max,
  decimals = false,
  onCommit,
  ...p
}: {
  value: number
  min: number
  max?: number
  /** Amounts of money may have cents; counts are whole numbers. */
  decimals?: boolean
  onCommit: (n: number) => void
} & Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur' | 'min' | 'max' | 'type'>) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  // The latest of everything, for the timer and for leaving the page.
  const latest = useRef({ text, value, onCommit })
  latest.current = { text, value, onCommit }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commit = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const { text: t, value: was, onCommit: save } = latest.current
    const n = Number(t)
    const v =
      t.trim() === '' || !Number.isFinite(n)
        ? was
        : Math.min(
            max ?? Infinity,
            Math.max(min, decimals ? Math.round(n * 100) / 100 : Math.round(n)),
          )
    setText(String(v))
    if (v !== was) save(v)
  }
  // Typed, or nudged with the arrows (which never leave the box): saved a moment after the
  // last change, on Enter, on leaving the box and on leaving the page.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current)
        const { text: t, value: was, onCommit: save } = latest.current
        const n = Number(t)
        if (
          t.trim() !== '' &&
          Number.isFinite(n) &&
          n >= min &&
          n <= (max ?? Infinity) &&
          n !== was
        )
          save(decimals ? Math.round(n * 100) / 100 : Math.round(n))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  return (
    <Input
      {...p}
      type="number"
      inputMode={decimals ? 'decimal' : 'numeric'}
      min={min}
      {...(max !== undefined ? { max } : {})}
      {...(decimals ? { step: 'any' } : {})}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(commit, 700)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        }
      }}
      onBlur={commit}
    />
  )
}

/** `currency`: the main currency from Settings, so the hint follows a change at once. */
function Tts({ currency }: { currency?: string | undefined }) {
  const client = useClient()
  const res = useResource((c) => c.tts())
  const voices = useResource((c) => c.ttsVoices())
  const overlays = useResource((c) => c.overlays())
  const { run } = useAction()
  const t = res.data
  const hasAlertsOverlay = overlays.data
    ? overlays.data.some((o) => o.widgets.some((w) => w.kind === 'alerts'))
    : true
  const save = useRollbackSave(res, run, 'tts', (v: TtsSettings) => client.saveTts(v))
  return (
    <Section id="tts">
      {res.error ? (
        <LoadError error={res.error} onRetry={res.reload} />
      ) : !t ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          <Group>
            <SwitchRow
              checked={t.enabled}
              onChange={(enabled) => save({ ...t, enabled })}
              label="Read messages aloud"
              description="Tips, Super Chats, Bits and subs, when the alert asks. Only messages that pass your rules."
            />
          </Group>
          {t.enabled ? (
            <>
              <Group title="How it reads">
                <SwitchRow
                  checked={t.hold_for_approval}
                  onChange={(hold_for_approval) => save({ ...t, hold_for_approval })}
                  label="Ask me first"
                  description="Messages wait on Home until you press “Read it”."
                />
                <SwitchRow
                  checked={t.read_names}
                  onChange={(read_names) => save({ ...t, read_names })}
                  label="Read the sender’s name"
                  description="Their name, then the message."
                />
                <Row>
                  <div className="grid grid-cols-1 gap-4 @md:grid-cols-2">
                    <Field
                      label="Minimum amount"
                      hint={
                        (currency ?? t.currency)
                          ? `In ${currency ?? t.currency} (set in Going live).`
                          : 'In your main currency (Appearance).'
                      }
                    >
                      {(p) => (
                        <NumberBox
                          {...p}
                          min={0}
                          decimals
                          value={t.min_amount}
                          onCommit={(min_amount) => save({ ...t, min_amount })}
                        />
                      )}
                    </Field>
                    <Field label="Longest message" hint="10 to 500 characters.">
                      {(p) => (
                        <NumberBox
                          {...p}
                          min={10}
                          max={500}
                          value={t.max_chars}
                          onCommit={(max_chars) => save({ ...t, max_chars })}
                        />
                      )}
                    </Field>
                  </div>
                </Row>
              </Group>
              <Group title="Voices">
                <Row>
                  <TtsVoicePicker
                    systemVoice={t.voice}
                    voices={voices.data ?? []}
                    disabled={false}
                    onSystemVoice={(voice) => save({ ...t, voice })}
                  />
                </Row>
              </Group>
              <ChatTtsGroup
                value={t.chat}
                hasAlertsOverlay={hasAlertsOverlay}
                onSave={(chat) => save({ ...t, chat })}
              />
            </>
          ) : (
            <p className="mx-1 text-[14px] text-text-3">
              The voice, names and amounts show here when it’s on.
            </p>
          )}
        </>
      )}
    </Section>
  )
}

/** Currencies streamers on Twitch, YouTube and Kick tip in most; INR first. */
const CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'BRL',
  'CAD',
  'AUD',
  'NZD',
  'JPY',
  'KRW',
  'MXN',
  'IDR',
  'PHP',
  'TRY',
  'PLN',
  'SEK',
  'NOK',
  'DKK',
  'CHF',
  'SGD',
  'AED',
  'ZAR',
  'PKR',
  'BDT',
]

/** How alerts look on stream (a Going live setting): light overlays and the main currency. */
function OnStream({ settings, save }: { settings: SettingsData; save: (s: SettingsData) => void }) {
  const currencyId = useId()
  return (
    <Group title="On stream">
      <SwitchRow
        checked={settings.low_motion_overlays}
        onChange={(low_motion_overlays) => save({ ...settings, low_motion_overlays })}
        label="Light overlays"
        description="Overlays fade instead of move. Helps if OBS stutters."
      />
      <Row
        label="Main currency"
        description="Tips in other currencies show as sent, never converted."
        htmlFor={currencyId}
        control={
          <Select
            id={currencyId}
            className="w-40"
            value={settings.currency}
            onChange={(e) => save({ ...settings, currency: e.target.value })}
          >
            {(CURRENCIES.includes(settings.currency)
              ? CURRENCIES
              : [settings.currency, ...CURRENCIES]
            ).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        }
      />
    </Group>
  )
}

function Appearance({
  settings,
  save,
}: {
  settings: SettingsData
  save: (s: SettingsData) => void
}) {
  const choose = (theme: SettingsData['theme']) => {
    applyThemePref(theme)
    save({ ...settings, theme })
  }
  // What the page shows now (not only what the engine remembers): the engine's copy catches
  // up, and another window may have changed it.
  const [applied, setApplied] = useState<SettingsData['theme']>(() =>
    parseThemePref(document.documentElement.dataset.theme),
  )
  useEffect(() => {
    const on = () => setApplied(parseThemePref(document.documentElement.dataset.theme))
    window.addEventListener(THEME_APPLIED_EVENT, on)
    return () => window.removeEventListener(THEME_APPLIED_EVENT, on)
  }, [])
  const following = applied === 'system'
  const picked = following ? null : resolvedTheme(applied, prefersLight())
  return (
    <Section id="appearance">
      <Group title="Dashboard">
        <SwitchRow
          checked={following}
          onChange={(on) => choose(on ? 'system' : resolvedTheme('system', prefersLight()))}
          label="Match system"
          description="Slate when your computer is dark, Daylight when it is light."
        />
        <Row child label="Theme" description="Six dark, four light. The change shows at once.">
          <ThemePicker value={picked} onChange={choose} />
        </Row>
      </Group>
      <AppearanceGroups />
    </Section>
  )
}

/** What a `.ferropack` holds (the engine's export tables), said the same way everywhere. */
const EXPORT_CONTENTS =
  'overlays with their media, alerts, commands, timers, goals, points and viewers'

const BACKUP_REASON: Record<Backup['reason'], string> = {
  daily: 'Daily',
  update: 'Before an update',
  migration: 'Before a data upgrade',
  import: 'Before an import',
  restore: 'Before a restore',
  manual: 'Taken by you',
  other: 'Backup',
}

/** "2.4 MB". */
function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function Data() {
  const client = useClient()
  const backups = useResource((c) => c.backups())
  const { run, busy } = useAction()
  const file = useRef<HTMLInputElement>(null)
  const [report, setReport] = useState<PackImportReport | null>(null)
  const [restore, setRestore] = useState<Backup | null>(null)
  const [allBackups, setAllBackups] = useState(false)
  const exportAll = () =>
    void run(
      'export',
      async () => {
        const blob = await client.exportPack()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `ferrocast-${new Date().toISOString().slice(0, 10)}.ferropack`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        return blob
      },
      {
        success: `Export saved. It has your ${EXPORT_CONTENTS}.`,
      },
    )
  return (
    <Section id="data">
      <Group title="Move your setup">
        <Row
          label="Export everything"
          description={`One file with your ${EXPORT_CONTENTS}.`}
          control={
            <Button
              variant="outline"
              icon={<DownloadSimple size={16} />}
              busy={busy === 'export'}
              onClick={exportAll}
            >
              Export
            </Button>
          }
        />
        <Row
          label="Bring your setup"
          description="Commands, timers, points and tips. You review it first."
          control={
            <>
              <a
                href={href({ name: 'import' })}
                className="fc-press inline-flex min-h-10 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface-1 px-4 py-1 text-center text-sm font-semibold text-text hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
              >
                <ArrowSquareIn size={16} aria-hidden="true" className="shrink-0" />
                From StreamElements or Streamlabs
              </a>
              <input
                ref={file}
                type="file"
                accept=".ferropack,application/zip"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f)
                    void run('import', () => client.importPack(f, f.name)).then((r) => {
                      if (!r) return
                      setReport(r)
                      backups.reload()
                    })
                }}
              />
              <Button
                variant="outline"
                icon={<UploadSimple size={16} />}
                busy={busy === 'import'}
                onClick={() => file.current?.click()}
              >
                Ferrocast file
              </Button>
            </>
          }
        />
      </Group>
      <Group
        title="Backups on this PC"
        note="Daily, and before every update or import. Keeps the last 7 daily backups and the last 10 others."
      >
        <Row
          label="Back up now"
          description="Takes one right away."
          control={
            <Button
              variant="outline"
              busy={busy === 'backup'}
              onClick={() =>
                void run('backup', () => client.backupNow(), { success: 'Backup taken.' }).then(
                  (list) => list && backups.set(list),
                )
              }
            >
              Back up now
            </Button>
          }
        />
        {backups.error ? (
          <Row>
            <LoadError error={backups.error} onRetry={backups.reload} />
          </Row>
        ) : !backups.data ? (
          <Row>
            <Skeleton className="h-20" />
          </Row>
        ) : backups.data.length === 0 ? (
          <Row description="No backups yet. The first one comes soon after start." />
        ) : (
          <>
            {(allBackups ? backups.data : backups.data.slice(0, 4)).map((b) => (
              <Row
                key={b.id}
                label={new Date(b.created_at).toLocaleString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                description={`${BACKUP_REASON[b.reason] ?? BACKUP_REASON.other}${b.version ? ` · v${b.version}` : ''} · ${formatBytes(b.bytes)}`}
                control={
                  <Button size="sm" variant="ghost" onClick={() => setRestore(b)}>
                    Restore
                  </Button>
                }
              />
            ))}
            {backups.data.length > 4 && (
              <Row>
                <Button size="sm" variant="ghost" onClick={() => setAllBackups((a) => !a)}>
                  {allBackups ? 'Show fewer' : `Show all ${backups.data.length}`}
                </Button>
              </Row>
            )}
          </>
        )}
      </Group>
      <Dialog
        open={report !== null}
        onClose={() => setReport(null)}
        title="Import finished"
        size="sm"
        footer={
          <Button variant="primary" onClick={() => setReport(null)}>
            Done
          </Button>
        }
      >
        {report && (
          <div className="flex flex-col gap-3">
            <ul className="flex flex-col gap-1">
              {Object.entries(report.imported)
                .filter(([, count]) => count > 0)
                .map(([table, count]) => (
                  <li
                    key={table}
                    className="flex justify-between rounded-control bg-surface-2 px-3 py-2 text-sm"
                  >
                    <span className="text-text-2 capitalize">{table.replace(/_/g, ' ')}</span>
                    <span className="font-mono text-text">{count}</span>
                  </li>
                ))}
              <li className="flex justify-between rounded-control bg-surface-2 px-3 py-2 text-sm">
                <span className="text-text-2">Media files</span>
                <span className="font-mono text-text">{report.media_files}</span>
              </li>
            </ul>
            <p className="text-[14.5px] text-text-2">
              To undo, restore the “Before an import” backup.
            </p>
          </div>
        )}
      </Dialog>
      <Dialog
        open={restore !== null}
        onClose={() => setRestore(null)}
        size="sm"
        title="Restore this backup?"
        description="It applies at the next start. Your current setup is backed up first."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestore(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              busy={busy === 'restore'}
              onClick={() =>
                restore &&
                void run(
                  'restore',
                  // An older engine answers 204 with no body: that's a success too.
                  async () =>
                    (await client.restoreBackup(restore.id)) ?? {
                      restart_needed: true,
                      message: '',
                    },
                  { success: (r) => r.message || 'Restart Ferrocast to finish restoring.' },
                ).then((r) => r && setRestore(null))
              }
            >
              Restore
            </Button>
          </>
        }
      />
    </Section>
  )
}

const CRASH_NAME: Record<CrashReportsSetting, string> = {
  ask: 'Ask',
  always: 'Always',
  never: 'Never',
}

const CRASH_HINT: Record<CrashReportsSetting, string> = {
  ask: 'Nothing is sent unless you say yes.',
  always: 'Sent without asking.',
  never: 'Nothing is sent.',
}

/** Privacy: whether a crash report may be sent. One line; what it holds is behind the (i). */
function Privacy({
  settings,
  saveConsent,
}: {
  settings: SettingsData
  saveConsent: (value: CrashReportsSetting) => void
}) {
  // An engine that doesn't send the setting asks first, like the default.
  const value = settings.crash_reports ?? 'ask'
  return (
    <Section id="privacy">
      <Group title="Crash reports">
        <Row
          label={
            <span className="inline-flex items-center gap-1">
              Send crash reports
              <InfoTip label="About crash reports">
                After a crash, Ferrocast can send a report to ClearCraft Labs’ Ferrocast server so
                the problem can be fixed. It has error details, the crash trace and recent logs.
                Stream keys, passwords, tokens, emails and IP addresses are removed before it is
                sent; memory dumps are never sent. Ask: you see exactly what would be sent and
                choose each time. Always: sent without asking. Never: nothing is sent. Reports are
                kept for 90 days.
              </InfoTip>
            </span>
          }
          description={CRASH_HINT[value]}
          control={
            <Segmented
              label="Send crash reports"
              value={value}
              onChange={saveConsent}
              options={(['ask', 'always', 'never'] as const).map((v) => ({
                value: v,
                label: CRASH_NAME[v],
              }))}
            />
          }
        />
      </Group>
      <StreamReportsGroup />
    </Section>
  )
}

function StreamReportsGroup() {
  const client = useClient()
  const conn = useLive((s) => s.conn)
  const remote = useLive((s) => s.remote)
  const streamReportsFrames = useLive((s) => s.streamReportsFrames)
  const enabled =
    !remote &&
    !isCloud(conn) &&
    client.may('GET', '/api/v1/stream-reports') &&
    client.may('PUT', '/api/v1/stream-reports/choice')
  const res = useResource((c) => streamReportsApi(c).get(), [enabled, streamReportsFrames], {
    enabled,
  })
  const switchId = useId()
  const previewId = useId()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [saveError, setSaveError] = useState<{
    choice: StreamReportsDecision
    message: string
    hint: string | null
  } | null>(null)

  const reload = res.reload
  useEffect(() => {
    if (!enabled) return
    window.addEventListener(STREAM_REPORTS_EVENT, reload)
    return () => window.removeEventListener(STREAM_REPORTS_EVENT, reload)
  }, [enabled, reload])

  if (!enabled) return null
  if (reportsUnavailable(res.error)) return null

  if (res.error && !res.data) {
    return (
      <Group title="Stream reports">
        <LoadError error={res.error} onRetry={res.reload} />
      </Group>
    )
  }

  const data = res.data
  if (!data) {
    return (
      <Group title="Stream reports">
        <Row
          label="Share how streams run"
          control={<Skeleton className="h-6 w-11 rounded-full" />}
        />
      </Group>
    )
  }

  const saveChoice = async (decision: StreamReportsDecision) => {
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await streamReportsApi(client).setChoice(decision, null)
      res.set(updated)
      // A read that began before this save must not put the old choice back.
      res.reload()
      if (updated.report === null) setPreviewOpen(false)
    } catch (e) {
      const d = describeError(e)
      setSaveError({ choice: decision, message: d.message, hint: d.hint })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const on = data.choice === 'on'
  const hasExtra = data.report !== null || saveError !== null

  return (
    <Group title="Stream reports">
      <Row
        label={
          <span className="inline-flex items-center gap-1">
            <label htmlFor={switchId} className="cursor-pointer">
              Share how streams run
            </label>
            <InfoTip label="About stream reports">
              One small report after each stream: app version, computer type, stream length,
              platforms, dropped frames, reconnects, how hard your computer worked and error codes.
              Never your name, channel, title, chat or stream keys. Reports are kept for 90 days.
              Switching this off deletes the ones you sent.
            </InfoTip>
          </span>
        }
        control={
          <>
            {data.forgetting && (
              <span role="status" className="text-[13.5px] font-medium text-text-3">
                Deleting sent reports
              </span>
            )}
            <Switch
              id={switchId}
              hideLabel
              label="Share how streams run"
              checked={on}
              disabled={saving}
              onChange={(next) => void saveChoice(next ? 'on' : 'off')}
            />
          </>
        }
        className={hasExtra ? '[&>:last-child]:min-w-0 [&>:last-child]:basis-full' : undefined}
      >
        {hasExtra && (
          <div className="flex flex-col items-start gap-2">
            {data.report && (
              <>
                <button
                  type="button"
                  aria-expanded={previewOpen}
                  aria-controls={previewId}
                  onClick={() => setPreviewOpen((o) => !o)}
                  className="fc-press inline-flex min-h-[32px] items-center gap-1.5 rounded-control px-1.5 py-1 text-[14px] font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  {previewOpen ? (
                    <CaretDown size={14} weight="bold" aria-hidden="true" />
                  ) : (
                    <CaretRight size={14} weight="bold" aria-hidden="true" />
                  )}
                  <span>See what’s sent</span>
                </button>
                {previewOpen && (
                  <pre
                    id={previewId}
                    tabIndex={0}
                    aria-label="The report, as plain text"
                    data-testid="stream-report-settings-text"
                    className="m-0 max-h-[40dvh] w-full overflow-auto rounded-control border border-line bg-inset px-3 py-2.5 font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-text-2 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                  >
                    {data.report.text}
                  </pre>
                )}
              </>
            )}
            {saveError && (
              <div
                role="alert"
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-control border border-danger/30 bg-danger-soft px-3 py-2 text-[14px]"
              >
                <div className="min-w-0">
                  <p className="m-0 font-semibold text-text">
                    Couldn’t save your choice. {saveError.message}
                  </p>
                  {saveError.hint && <p className="m-0 mt-0.5 text-text-2">{saveError.hint}</p>}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={saving}
                  onClick={() => void saveChoice(saveError.choice)}
                >
                  Try again
                </Button>
              </div>
            )}
          </div>
        )}
      </Row>
    </Group>
  )
}

function Updates({ settings, save }: { settings: SettingsData; save: (s: SettingsData) => void }) {
  const u = useLive((s) => s.update)
  const loadError = useLive((s) => s.updateLoadError)
  const setUpdate = useLive((s) => s.setUpdate)
  const client = useClient()
  const { run, busy } = useAction()
  const now = useNow(30_000)
  const s = summarize(u)
  // A phone can't check or install on the PC (the same rule the relay checks).
  const mayCheck = client.may('POST', '/api/v1/updates/check')
  const newer = !!u?.latest && u.latest !== u.current
  const check = () =>
    void run('check', () => client.checkUpdates(), {
      success: (r) => {
        setUpdate(r)
        if (r.error || r.checking) return null
        return r.latest && r.latest !== r.current
          ? `Version ${r.latest} is out.`
          : 'You’re on the newest version.'
      },
    })
  return (
    <Section id="updates">
      <Group title="This version">
        {u ? (
          <div className="flex flex-col gap-3 px-4 py-3.5 sm:px-5">
            <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
              <div className="min-w-0 flex-1 text-sm text-text-2">
                <p data-testid="update-status" aria-live="polite">
                  {newer || s.phase !== 'idle' ? (
                    <>
                      Version <span className="font-mono text-text">{s.version}</span>{' '}
                      {s.phase === 'ready' ? 'is ready' : 'is out'} (you have{' '}
                      <span className="font-mono text-text">{u.current}</span>).
                    </>
                  ) : u.checked_at && !u.error ? (
                    <>
                      You’re on the newest version,{' '}
                      <span className="font-mono text-text">{u.current}</span>.
                    </>
                  ) : (
                    <>
                      You have <span className="font-mono text-text">{u.current}</span>.
                    </>
                  )}
                </p>
                <p
                  className="mt-0.5 text-[14px] text-text-3"
                  title={u.checked_at ? new Date(u.checked_at).toLocaleString() : undefined}
                >
                  {u.checking ? 'Checking now…' : checkedLine(u.checked_at, now)}
                </p>
                {s.blocked && (newer || s.phase === 'ready') && (
                  <p className="mt-1 text-[14.5px] font-medium text-warn">
                    You’re live, so it waits until your stream ends.
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {(newer || s.phase !== 'idle') && (
                  <Button size="sm" variant="primary" onClick={openUpdateDialog}>
                    {s.phase === 'ready' && mayCheck ? 'Restart to finish' : 'See what’s new'}
                  </Button>
                )}
                {/* An engine before 1.1 has no check route (no `checking` field either). */}
                {mayCheck && u.can_install !== false && u.checking !== undefined && (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<ArrowClockwise size={15} />}
                    busy={busy === 'check' || !!u.checking}
                    onClick={check}
                  >
                    Check for updates
                  </Button>
                )}
              </div>
            </div>
            {u.error && (
              <div
                role="alert"
                className="rounded-[10px] border border-warn/30 bg-warn-soft p-3 text-sm"
              >
                <p className="font-semibold text-text">{u.error.message}</p>
                <p className="mt-0.5 text-text-2">{u.error.hint}</p>
              </div>
            )}
            {u.store ? (
              <p className="text-[14.5px] text-text-2">
                The Microsoft Store keeps Ferrocast up to date. To get a new version now, open the
                Store’s Downloads page and press Get updates.
              </p>
            ) : (
              u.can_install === false && (
                <p className="text-[14.5px] text-text-2">
                  This copy of Ferrocast doesn’t update itself. Get new versions from{' '}
                  <a
                    {...externalLink(DOWNLOAD_PAGE)}
                    className="font-semibold text-accent-text hover:underline"
                  >
                    the download page
                  </a>
                  .
                </p>
              )
            )}
            {!mayCheck && (
              <p className="text-[14.5px] text-text-2">
                Updates are installed on the streaming PC.
              </p>
            )}
          </div>
        ) : loadError ? (
          <Row>
            <LoadError error={loadError} onRetry={() => void refreshUpdate(client)} />
          </Row>
        ) : (
          <Row>
            <Skeleton className="h-16" />
          </Row>
        )}
        {u && (
          // The channel follows the installed build: no switch (a beta build also gets stable).
          <Row
            label={u.channel === 'beta' ? 'Beta version' : 'Stable version'}
            description={
              u.channel === 'beta'
                ? 'Updates include betas and stable releases.'
                : 'You get stable updates only.'
            }
          />
        )}
      </Group>
      <Group title="When to update">
        <SwitchRow
          checked={settings.never_update_while_live}
          onChange={(v) => {
            save({ ...settings, never_update_while_live: v })
            // Whether it's blocked follows the saved setting: read it again after the save.
            window.setTimeout(() => void refreshUpdate(client), 600)
          }}
          label="Never update while I’m live"
          description="A new version waits until your stream ends."
        />
      </Group>
    </Section>
  )
}

/** Starting and closing: this PC's own behaviour (a phone never gets it). */
function Startup({ settings, save }: { settings: SettingsData; save: (s: SettingsData) => void }) {
  return (
    <Group title="Starting and closing">
      <SwitchRow
        checked={settings.launch_at_login}
        onChange={(v) => save({ ...settings, launch_at_login: v })}
        label="Start Ferrocast when I log in"
      />
      <SwitchRow
        checked={settings.close_to_tray}
        onChange={(v) => save({ ...settings, close_to_tray: v })}
        label="Keep running in the tray when the window closes"
        description="Alerts and chat keep working."
      />
    </Group>
  )
}

/** Other devices: other computers and phones on the network, and a link for another browser. */
function Devices({
  settings,
  save,
  showLan,
  showRemote,
}: {
  settings: SettingsData
  save: (s: SettingsData) => void
  showLan: boolean
  showRemote: boolean
}) {
  const client = useClient()
  const { run, busy } = useAction()
  const [link, setLink] = useState<PairLink | null>(null)
  // What the switch was when this screen opened: the server applies it at the next start.
  const [startedWith] = useState(settings.lan_access)
  const lanPending = settings.lan_access !== startedWith
  const lanNote = link?.lan
    ? link.lan.active
      ? 'Open it on a device on the same Wi-Fi. It works once.'
      : link.lan.restart_needed
        ? 'Works on this computer only until you restart Ferrocast.'
        : 'Works on this computer only. For a phone, allow other devices and restart.'
    : null
  return (
    <Section id="devices">
      {showLan && (
        <Group title="Other devices">
          <SwitchRow
            checked={settings.lan_access}
            onChange={(v) => {
              save({ ...settings, lan_access: v })
              setLink(null)
              toast({
                key: 'lan',
                tone: 'info',
                message: v
                  ? 'Other devices can connect after you restart Ferrocast.'
                  : 'Only this computer can connect after you restart Ferrocast.',
                hint: v ? 'Then make a link below and open it on the other device.' : null,
              })
            }}
            label="Allow other devices on my network"
            description="A mod’s phone or second PC on your Wi-Fi can open this with a link. Applies after restart."
          />
          <SwitchRow
            checked={settings.api_keys_over_lan}
            onChange={(v) => save({ ...settings, api_keys_over_lan: v })}
            label="Allow API keys from other devices"
            description="Off: a key only works from this computer. On: a script on your network can use one, over plain HTTP that others on the network can read."
          />
          {lanPending && (
            <Row child>
              <p role="status" className="text-[14.5px] font-medium text-warn">
                Restart Ferrocast to{' '}
                {settings.lan_access ? 'let other devices in' : 'close it to other devices'}.
              </p>
            </Row>
          )}
          <Row
            label="Open in another browser"
            description="One-time link, 2 minutes."
            control={
              link ? undefined : (
                <Button
                  variant="outline"
                  busy={busy === 'pair'}
                  onClick={() =>
                    void run('pair', () => client.pairCode()).then((r) => r && setLink(r))
                  }
                >
                  Make a link
                </Button>
              )
            }
          >
            {link && (
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <code
                    title={link.url}
                    className="block h-10 min-w-0 flex-1 truncate rounded-control border border-line bg-inset px-3 font-mono text-[14.5px] leading-10 text-text-2"
                  >
                    {link.url}
                  </code>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void copyText(link.url).then(
                        (ok) => ok && toast({ tone: 'ok', message: 'Link copied. It works once.' }),
                      )
                    }
                  >
                    Copy
                  </Button>
                </div>
                {/* The link lasts 2 minutes and works once: a new one must be one tap away. */}
                <Button
                  variant="ghost"
                  className="self-start"
                  busy={busy === 'pair'}
                  onClick={() =>
                    void run('pair', () => client.pairCode()).then((r) => r && setLink(r))
                  }
                >
                  Make a new link
                </Button>
                {lanNote && (
                  <p
                    className={cx(
                      'text-[14.5px]',
                      link.lan?.active ? 'text-text-2' : 'font-medium text-warn',
                    )}
                  >
                    {lanNote}
                  </p>
                )}
              </div>
            )}
          </Row>
        </Group>
      )}
      {showRemote && <RemoteDevices />}
    </Section>
  )
}

/** Advanced: plugins, the support report and local API keys. */
function Advanced({ showAdvanced, showPlugins }: { showAdvanced: boolean; showPlugins: boolean }) {
  return (
    <Section id="advanced">
      {showAdvanced && (
        <>
          <SupportReportSection />
          <ApiKeysSection />
        </>
      )}
      {showPlugins && (
        <Section id="plugins">
          <Group title="Plugins" plain>
            <PluginsSettings />
          </Group>
        </Section>
      )}
    </Section>
  )
}

/** Whether the settings show as two panes (menu and page) or as a list that opens a page. */
function useTwoPanes(): boolean {
  const [two, setTwo] = useState(() =>
    typeof matchMedia === 'function' ? matchMedia('(min-width: 1024px)').matches : true,
  )
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia('(min-width: 1024px)')
    const on = () => setTwo(mq.matches)
    mq.addEventListener('change', on)
    on()
    return () => mq.removeEventListener('change', on)
  }, [])
  return two
}

/** Pro: the account page's badge (this PC's plan, or the account's). */
function ProBadge() {
  const pro = useIsPro()
  if (!pro) return null
  return (
    <span className="ml-auto inline-flex h-[26px] items-center rounded-full bg-ok/15 px-2.5 text-[12px] font-bold text-ok">
      Pro
    </span>
  )
}

/** How many platforms are connected. */
function ConnectedBadge() {
  const connected = useConnectedCount()
  return (
    <span
      className="ml-auto inline-flex h-[26px] min-w-[26px] items-center justify-center rounded-full bg-surface-3 px-2 text-[12px] font-bold text-text-2"
      aria-label={`${connected} connected`}
    >
      {connected}
    </span>
  )
}

/** The menu's right-hand badge for a page. Only pages a phone also gets read nothing the phone
 *  may not ask for (the Pro and account pages are not in a phone's menu). */
function MenuBadge({ page }: { page: SettingsPage }) {
  if (page === 'account') return <ProBadge />
  if (page === 'platforms') return <ConnectedBadge />
  return null
}

/** The search box and, while something is typed, what matches. */
function SearchBox({
  query,
  setQuery,
  inputRef,
  results,
  at,
}: {
  query: string
  setQuery: (q: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  results: SearchEntry[]
  at: SettingsPage | undefined
}) {
  const id = useId()
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <div role="search" className="relative">
      <label htmlFor={id} className="sr-only">
        Search settings
      </label>
      <MagnifyingGlass
        size={20}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-text-3"
      />
      <input
        id={id}
        ref={inputRef}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && query) {
            e.preventDefault()
            setQuery('')
          } else if (e.key === 'Enter' && results[0]) {
            e.preventDefault()
            location.hash = href({ name: 'settings', section: results[0].page }).replace(/^#/, '')
            setQuery('')
          }
        }}
        placeholder="Search settings"
        data-keep-placeholder
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${id}-count`}
        className="h-[46px] w-full rounded-[12px] border border-line bg-surface-1 pr-14 pl-11 text-[15px] font-medium text-text placeholder:text-text-3 focus-visible:border-accent-line focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {!query && (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-[6px] border border-line lg:block px-1.5 py-0.5 font-sans text-[12px] font-semibold text-text-3"
        >
          {mac ? '⌘K' : 'Ctrl K'}
        </kbd>
      )}
      <p id={`${id}-count`} role="status" className="sr-only">
        {query.trim() ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : ''}
      </p>
      {query.trim() && (
        <ul
          aria-label="Search results"
          className="m-0 mt-3 flex list-none flex-col gap-0.5 p-0"
          data-testid="settings-results"
        >
          {results.length === 0 ? (
            <li className="px-2.5 py-3 text-[14px] text-text-3">
              Nothing matches “{query.trim()}”. Try another word.
            </li>
          ) : (
            results.map((r) => (
              <li key={`${r.page}:${r.label}`}>
                <a
                  href={href({ name: 'settings', section: r.page })}
                  onClick={() => {
                    setQuery('')
                    // The link the keyboard was on goes with the results: the page it opened takes
                    // the focus (once it is drawn; on a phone the page does this itself).
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLElement>('[data-settings-page]')
                        ?.focus({ preventScroll: true }),
                    )
                  }}
                  aria-current={at === r.page ? 'page' : undefined}
                  className="flex flex-col rounded-[10px] px-2.5 py-2 text-text hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
                >
                  <span className="text-[14.5px] font-semibold">{r.label}</span>
                  <span className="text-[13px] text-text-3">{PAGES[r.page].label}</span>
                </a>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export function Settings({ section }: { section?: string | undefined }) {
  const client = useClient()
  const res = useResource((c) => c.settings())
  const { run } = useAction()
  // The window's full width, as the Studio and Community.
  useWidePage()
  const save = useRollbackSave(res, run, 'settings', (v: SettingsData) => client.saveSettings(v))
  // The consent for crash reports is saved on its own, with nothing else in the request: a
  // form that loaded an old value must never put it back (and `save` never sends it).
  const saveConsent = (crash_reports: CrashReportsSetting) => {
    if (res.data) res.set({ ...res.data, crash_reports })
    void run('settings', () => client.saveCrashReports(crash_reports))
  }
  // The sidebar theme toggle saves the theme itself; reload so Appearance isn't stale.
  const reload = res.reload
  useEffect(() => {
    window.addEventListener(THEME_EVENT, reload)
    // The crash-report prompt saved "Always": don't keep (and write back) the old choice.
    window.addEventListener(CRASH_REPORTS_EVENT, reload)
    return () => {
      window.removeEventListener(THEME_EVENT, reload)
      window.removeEventListener(CRASH_REPORTS_EVENT, reload)
    }
  }, [reload])
  // On a phone through Ferrocast's servers, the parts that need the PC itself are hidden
  // (by their old section names: that list is a contract with the relay).
  const remote = useLive((s) => s.remote)
  const current = useLive((s) => s.update?.current)
  const show = (id: string) => !remote || !OWNER_HIDDEN_SETTINGS.includes(id)
  const visible = (page: SettingsPage): boolean => {
    switch (page) {
      case 'account':
        return show('pro')
      case 'platforms':
        return show('accounts')
      case 'obs':
        return show('obs')
      case 'discord':
        return show('discord')
      case 'data':
        return show('data')
      case 'devices':
        return show('remote') || show('advanced')
      case 'advanced':
        return show('advanced') || show('plugins')
      default:
        return true
    }
  }
  const two = useTwoPanes()
  const first = ALL_PAGES.find(visible) ?? 'appearance'
  const asked = resolvePage(section)
  // Two panes always show a page; on a phone no page named means the list.
  const at: SettingsPage | undefined = asked && visible(asked) ? asked : two ? first : undefined
  // A page opens at its top, and (on a phone) focus moves to it; back returns to the list.
  const pageRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const seen = useRef<SettingsPage | undefined>(at)
  useEffect(() => {
    window.scrollTo?.({ top: 0 })
    if (two) return
    if (at) pageRef.current?.focus({ preventScroll: true })
    else if (seen.current)
      listRef.current
        ?.querySelector<HTMLElement>(`[data-page="${seen.current}"]`)
        ?.focus({ preventScroll: true })
    seen.current = at
  }, [at, two])
  // Search: the typed words, Esc clears, Cmd or Ctrl+K from anywhere on this screen focuses it.
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (searchRef.current) {
          searchRef.current.focus()
          searchRef.current.select()
        } else {
          // A phone's page has no search: open the menu, which focuses it once it is there.
          wantSearch.current = true
          location.hash = href({ name: 'settings' }).replace(/^#/, '')
        }
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
  const wantSearch = useRef(false)
  useEffect(() => {
    if (wantSearch.current && searchRef.current) {
      wantSearch.current = false
      searchRef.current.focus()
    }
  }, [at])
  const results = useMemo(() => searchSettings(query, visible, show), [query, remote]) // eslint-disable-line react-hooks/exhaustive-deps

  const menu = (
    <div
      ref={listRef}
      data-settings-frame
      data-settings-menu
      className="fc-focus-inset flex flex-col gap-0 px-4 pt-6 pb-8 lg:sticky lg:top-[var(--fc-top,56px)] lg:max-h-[calc(100dvh-var(--fc-top,56px)-var(--fc-banners,0px)-var(--fc-statusbar,0px))] lg:overflow-y-auto"
    >
      <h1 className="mx-2 mb-4 font-display text-[26px] leading-tight font-bold tracking-[-0.02em] text-text lg:text-[30px]">
        Settings
      </h1>
      <SearchBox query={query} setQuery={setQuery} inputRef={searchRef} results={results} at={at} />
      {!query.trim() && (
        <nav aria-label="Settings sections" className="flex flex-col">
          {GROUPS.map((g) => {
            const pages = g.pages.filter(visible)
            if (pages.length === 0) return null
            return (
              <div key={g.label} role="group" aria-label={g.label} className="flex flex-col">
                <span
                  aria-hidden="true"
                  className="mx-2.5 mt-5 mb-1.5 text-[12px] font-bold text-text-3"
                >
                  {g.label}
                </span>
                {pages.map((id) => {
                  const P = PAGES[id]
                  const Icon = P.icon
                  return (
                    <a
                      key={id}
                      data-page={id}
                      href={href({ name: 'settings', section: id })}
                      aria-current={at === id ? 'page' : undefined}
                      className={cx(
                        'flex h-[42px] items-center gap-3 rounded-[10px] px-2.5 text-[15px] font-semibold text-text-2 hover:text-text focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                        at === id
                          ? 'bg-surface-1 text-text shadow-[0_1px_3px_rgb(0_0_0/0.08)]'
                          : 'hover:bg-surface-1/60',
                      )}
                    >
                      <Icon
                        size={20}
                        weight={at === id ? 'fill' : 'regular'}
                        className={at === id ? 'text-accent-text' : 'text-icon'}
                      />
                      <span className="min-w-0 flex-1 truncate">{P.label}</span>
                      <MenuBadge page={id} />
                    </a>
                  )
                })}
              </div>
            )
          })}
          {current && (
            <a
              href={href({ name: 'settings', section: 'updates' })}
              data-testid="app-version"
              className="mx-2.5 mt-5 rounded-control py-1 text-[13px] text-text-3 hover:text-text"
            >
              Version <span className="font-mono tabular-nums">{current}</span>
            </a>
          )}
        </nav>
      )}
    </div>
  )

  const settingsReady = (render: (s: SettingsData) => ReactNode) =>
    res.error ? (
      <LoadError error={res.error} onRetry={res.reload} />
    ) : !res.data ? (
      <Skeleton className="h-48" />
    ) : (
      render(res.data)
    )

  const body = (page: SettingsPage): ReactNode => {
    switch (page) {
      case 'account':
        return (
          <div className="flex flex-col gap-6">
            <PlanCard />
            <PlatformList />
            <SignInGroup />
            <Section id="pro">
              <Group title="Plan and billing" plain>
                <ProSettings />
              </Group>
            </Section>
            {!remote && (
              <Group title="Cloud mode" plain>
                <CloudSyncSettings bare />
              </Group>
            )}
          </div>
        )
      case 'platforms':
        return <Platforms />
      case 'obs':
        return (
          <>
            <Obs />
            {settingsReady((d) => (
              <OnStream settings={d} save={save} />
            ))}
          </>
        )
      case 'tts':
        return <Tts currency={res.data?.currency} />
      case 'music':
        return (
          <Section id="music">
            <MusicSettings />
          </Section>
        )
      case 'automations':
        return (
          <Section id="automations">
            <AutomationsSettings />
          </Section>
        )
      case 'discord':
        return (
          <>
            <Section id="discord">
              <Group title="Go-live post">
                <Row>
                  <DiscordSettingsForm />
                </Row>
              </Group>
            </Section>
            <DiscordPro />
          </>
        )
      case 'appearance':
        return settingsReady((d) => <Appearance settings={d} save={save} />)
      case 'updates':
        return settingsReady((d) => (
          <>
            <Updates settings={d} save={save} />
            {show('advanced') && <Startup settings={d} save={save} />}
          </>
        ))
      case 'devices':
        return settingsReady((d) => (
          <Devices
            settings={d}
            save={save}
            showLan={show('advanced')}
            showRemote={show('remote')}
          />
        ))
      case 'data':
        return settingsReady((d) => (
          <>
            <Data />
            <div className="mt-2">
              <CloudBackups />
            </div>
            {show('privacy') && <Privacy settings={d} saveConsent={saveConsent} />}
          </>
        ))
      case 'advanced':
        return <Advanced showAdvanced={show('advanced')} showPlugins={show('plugins')} />
    }
  }

  const back = (
    <a
      href={href({ name: 'settings' })}
      className="mb-4 inline-flex h-10 items-center gap-1.5 rounded-[10px] pr-3 text-[15px] font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
    >
      <CaretLeft size={18} weight="bold" aria-hidden="true" />
      Settings
    </a>
  )

  const page = at && (
    <div
      ref={pageRef}
      tabIndex={-1}
      aria-labelledby="settings-page-title"
      className="flex max-w-[920px] min-w-0 flex-col outline-none"
      data-settings-page={at}
    >
      {!two && (
        <>
          <h1 className="sr-only">Settings</h1>
          {back}
        </>
      )}
      <SettingsHead
        title={PAGES[at].label}
        description={PAGES[at].about}
        titleId="settings-page-title"
      />
      <div className="flex min-w-0 flex-col gap-6">{body(at)}</div>
    </div>
  )

  if (!two)
    return <div className="@container">{at ? <div className="px-0 pb-4">{page}</div> : menu}</div>
  return (
    <div className="-mx-4 -mt-5 -mb-5 grid grid-cols-[280px_minmax(0,1fr)] sm:-mx-6 sm:-mt-7">
      <div className="border-r border-line bg-surface-2 lg:min-h-[calc(100dvh-var(--fc-top,56px)-var(--fc-banners,0px)-var(--fc-statusbar,0px))]">
        {menu}
      </div>
      <div className="@container px-12 py-8">{page}</div>
    </div>
  )
}
