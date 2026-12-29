// "See what's sent": a stream report as a readable list. Every field of the report is shown: one
// this list doesn't know (or that isn't what it expects) goes under "Other" as it is, and text
// that isn't a report at all is shown word for word. React escapes it all, nothing is HTML.

import { useMemo } from 'react'
import { cx } from '@ferrocast/ui'

type Fields = Record<string, unknown>
export type ReportRow = [label: string, value: string]

export interface ReportView {
  groups: { title: string; rows: ReportRow[] }[]
  destinations: { name: string; rows: ReportRow[] }[]
}

const NAMES: Record<string, Record<string, string>> = {
  via: { ferrocast: 'Ferrocast', obs: 'OBS' },
  end: { normal: 'Normally', failed_start: 'It didn’t start', unclean: 'Crash or power cut' },
  os: { macos: 'macOS', windows: 'Windows', linux: 'Linux' },
  encoder: { hardware: 'Hardware', software: 'Software' },
  codec: { h264: 'H.264', hevc: 'HEVC', av1: 'AV1' },
  platform: { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', custom: 'Other server' },
  result: { ok: 'Worked', gave_up: 'Gave up', refused: 'Refused' },
  gpu_vendor: {
    apple: 'Apple',
    nvidia: 'NVIDIA',
    amd: 'AMD',
    intel: 'Intel',
    other: 'Other',
    software: 'None',
  },
}

const ERRORS: Record<string, string> = {
  network_lost: 'Network lost',
  connect_failed: 'Couldn’t connect',
  timeout: 'No answer in time',
  dns: 'Address not found',
  tls: 'Secure connection failed',
  refused_key: 'Wrong stream key',
  refused_other: 'Refused by the server',
  server_closed: 'Closed by the server',
  slow_upload: 'Slow upload',
  other: 'Other',
}

/** The plain word for a value; one the list doesn't know stays as it is. */
const wordFor = (words: Record<string, string> | undefined, value: string): string =>
  words && Object.hasOwn(words, value) ? words[value]! : value

/** Hands out the fields of an object once each; what nobody took is what's left. */
function reader(from: Fields) {
  const left = new Map(Object.entries(from))
  const take = <T,>(key: string, is: (v: unknown) => v is T): T | null => {
    const v = left.get(key)
    if (!is(v)) return null
    left.delete(key)
    return v
  }
  const isNumber = (v: unknown): v is number => typeof v === 'number'
  const isText = (v: unknown): v is string => typeof v === 'string'
  const isYesNo = (v: unknown): v is boolean => typeof v === 'boolean'
  return {
    number: (key: string, unit = '') => {
      const n = take(key, isNumber)
      return n === null ? null : `${n.toLocaleString()}${unit}`
    },
    /** A number that isn't an amount: no thousands separator. */
    plain: (key: string) => take(key, isNumber)?.toString() ?? null,
    text: (key: string) => take(key, isText),
    named: (key: string) => {
      const v = take(key, isText)
      return v === null ? null : wordFor(NAMES[key], v)
    },
    yesNo: (key: string) => {
      const v = take(key, isYesNo)
      return v === null ? null : v ? 'Yes' : 'No'
    },
    errors: (key: string) => {
      const v = take(key, (x): x is string[] => Array.isArray(x) && x.every(isText))
      return v?.length ? v.map((e) => wordFor(ERRORS, e)).join(', ') : null
    },
    list: (key: string) =>
      take(
        key,
        (x): x is Fields[] =>
          Array.isArray(x) &&
          x.every((d) => typeof d === 'object' && d !== null && !Array.isArray(d)),
      ) ?? [],
    rest: (): ReportRow[] =>
      [...left].map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
  }
}

const join = (parts: (string | null)[], by: string) =>
  parts.filter((p) => p !== null).join(by) || null

const rows = (all: [string, string | null][]): ReportRow[] =>
  all.filter((r): r is ReportRow => r[1] !== null)

/** The report, sorted for reading; null when the text isn't a report. */
export function readStreamReport(text: string): ReportView | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = reader(raw as Fields)
  const load = (name: string) =>
    join([r.number(`${name}_avg`, '% average'), r.number(`${name}_peak`, '% highest')], ', ')

  const stream = rows([
    ['Length', r.number('minutes', ' min')],
    ['Sent with', r.named('via')],
    ['Ended', r.named('end')],
    ['Size', join([r.plain('width'), r.plain('height')], ' × ')],
    ['Frames per second', r.plain('fps')],
    ['Vertical', r.yesNo('vertical')],
    ['Encoder', join([r.named('encoder'), r.named('codec')], ', ')],
    ['Frames', r.number('frames')],
    ['Late frames', r.number('late')],
    ['Skipped frames', r.number('skipped')],
    ['Studio restarts', r.number('engine_restarts')],
    ['Source restarts', r.number('source_restarts')],
  ])
  const computer = rows([
    ['Ferrocast', r.text('version')],
    ['System', join([r.named('os'), r.text('os_version')], ' ')],
    ['Type', r.text('arch')],
    ['Processor cores', r.number('cpu_cores')],
    ['Processor use', load('cpu')],
    ['Graphics card', r.text('gpu')],
    ['Graphics maker', r.named('gpu_vendor')],
    ['Graphics use', load('gpu')],
    ['Memory', r.number('memory_gb', ' GB')],
    ['Most memory used', r.number('memory_peak_mb', ' MB')],
  ])
  const report = rows([
    ['Report ID', r.text('report_id')],
    ['Random ID', r.text('reporter')],
    ['Days waiting', r.number('age_days')],
    ['Format', r.plain('schema')],
  ])
  const destinations = r.list('destinations').map((d) => {
    const f = reader(d)
    return {
      name: f.named('platform') ?? 'Other server',
      rows: [
        ...rows([
          ['Result', f.named('result')],
          ['Connected', f.yesNo('reached')],
          ['Frames sent', f.number('sent')],
          ['Frames lost', f.number('dropped')],
          ['Reconnects', f.number('reconnects')],
          ['Average speed', f.number('kbps_avg', ' kbps')],
          ['Errors', f.errors('errors')],
        ]),
        ...f.rest(),
      ],
    }
  })
  const groups = [
    { title: 'Stream', rows: stream },
    { title: 'Computer', rows: computer },
    { title: 'Report', rows: report },
    { title: 'Other', rows: r.rest() },
  ].filter((g) => g.rows.length > 0)
  return { groups, destinations }
}

function Rows({ of }: { of: ReportRow[] }) {
  return (
    <dl className="m-0 flex flex-col gap-2">
      {of.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4">
          <dt className="shrink-0 text-text-2">{label}</dt>
          <dd className="m-0 min-w-0 text-right font-medium break-words text-text tabular-nums [overflow-wrap:anywhere]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const HEADING = 'm-0 mb-2.5 text-[14.5px] font-semibold text-text'

export function StreamReportView({
  text,
  id,
  className,
}: {
  text: string
  id?: string
  className?: string
}) {
  const view = useMemo(() => readStreamReport(text), [text])
  if (!view)
    return (
      <pre
        id={id}
        data-testid="stream-report-view"
        className={cx(
          'm-0 w-full font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-text-2',
          className,
        )}
      >
        {text}
      </pre>
    )
  const [stream, ...others] = view.groups
  return (
    <div
      id={id}
      data-testid="stream-report-view"
      className={cx('@container w-full text-[14px] leading-snug', className)}
    >
      <div className="grid gap-x-10 gap-y-6 @xl:grid-cols-2">
        {stream && (
          <section>
            <h3 className={HEADING}>{stream.title}</h3>
            <Rows of={stream.rows} />
          </section>
        )}
        {others.length > 0 && (
          <div className="flex min-w-0 flex-col gap-6">
            {others.map((g) => (
              <section key={g.title}>
                <h3 className={HEADING}>{g.title}</h3>
                <Rows of={g.rows} />
              </section>
            ))}
          </div>
        )}
      </div>
      {view.destinations.map((d, i) => (
        <section key={i} className="mt-6 border-t border-line pt-5">
          <h3 className={HEADING}>{d.name}</h3>
          <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 @xl:grid-cols-4">
            {d.rows.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[13px] text-text-2">{label}</dt>
                <dd className="m-0 mt-0.5 font-medium break-words text-text tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
