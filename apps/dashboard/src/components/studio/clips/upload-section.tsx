// Send the clip to your own YouTube channel, as a video or a Short, through the YouTube
// connection you already made. Private unless you pick otherwise.

import { useEffect, useRef, useState } from 'react'
import { YoutubeLogo } from '@phosphor-icons/react'
import {
  DAILY_UPLOADS,
  UPLOAD_MAX_DESCRIPTION,
  UPLOAD_MAX_TITLE,
  jobActive,
  shortsProblem,
  uploadProblem,
  type Clip,
  type ClipJob,
  type ClipProbe,
  type ClipsApi,
  type YoutubePrivacy,
} from '@ferrocast/api'
import { Button, Field, Input, InfoTip, Select, Switch, Textarea } from '@ferrocast/ui'
import { useAction } from '../../../lib/hooks'
import { go } from '../../../lib/router'
import { JobRow } from './jobs-panel'

const PRIVACY: [YoutubePrivacy, string][] = [
  ['private', 'Private'],
  ['unlisted', 'Unlisted'],
  ['public', 'Public'],
]

const num = (n: number) => new Intl.NumberFormat().format(n)

/** Tags typed as "a, b, c". */
export function parseTags(text: string): string[] {
  return text
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

export function UploadSection({
  api,
  clip,
  probe,
  jobs,
  connected,
  onStarted,
  defaultShort = false,
  pinnedLayout = false,
}: {
  api: ClipsApi
  clip: Clip
  probe: ClipProbe | null
  jobs: ClipJob[]
  connected: boolean
  onStarted: () => void
  /** A reel starts as a Short; a clip doesn't. */
  defaultShort?: boolean
  /** Splits scrollable fields (`.cw-pn`) and pinned bottom actions (`.cw-sd-act`) for Design A clip window. */
  pinnedLayout?: boolean
}) {
  const { busy, run } = useAction()
  const [title, setTitle] = useState(clip.name.slice(0, UPLOAD_MAX_TITLE))
  // A rename changes the title with it, until the title was typed over.
  const titleTyped = useRef(false)
  useEffect(() => {
    if (!titleTyped.current) setTitle(clip.name.slice(0, UPLOAD_MAX_TITLE))
  }, [clip.name])
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [privacy, setPrivacy] = useState<YoutubePrivacy>('private')
  const [kids, setKids] = useState(false)
  const [shorts, setShorts] = useState(defaultShort)
  const [sent, setSent] = useState<string | null>(null)
  const job = sent ? jobs.find((j) => j.id === sent) : undefined
  const sending = job ? jobActive(job) : false
  const input = { title, description, tags: parseTags(tags), privacy }
  const problem = uploadProblem(input)
  const shortsNote = shortsProblem(probe ?? undefined)
  const go2 = async () => {
    const j = await run('upload', () =>
      api.upload(clip.id, {
        title: title.trim(),
        ...(description.trim() ? { description } : {}),
        tags: input.tags,
        privacy,
        made_for_kids: kids,
        shorts: shorts && !shortsNote,
      }),
    )
    if (j) {
      setSent(j.id)
      onStarted()
    }
  }

  if (!connected) {
    const message = (
      <div className="flex flex-col items-start gap-3 py-2">
        <YoutubeLogo size={30} className="text-text-3" aria-hidden="true" />
        <p className="text-[16px] font-bold text-text">YouTube isn&apos;t connected</p>
        {!pinnedLayout && (
          <Button variant="outline" onClick={() => go({ name: 'settings', section: 'accounts' })}>
            Open Accounts
          </Button>
        )}
      </div>
    )
    if (!pinnedLayout) return message
    return (
      <>
        <div className="cw-pn">{message}</div>
        <div className="cw-sd-act">
          <Button
            variant="outline"
            className="cw-btn-q"
            onClick={() => go({ name: 'settings', section: 'accounts' })}
          >
            Open Accounts
          </Button>
        </div>
      </>
    )
  }

  const fields = (
    <div className="flex flex-col gap-3.5">
      <Field label="Title" error={problem && /title/i.test(problem) ? problem : null}>
        {(p) => (
          <Input
            {...p}
            value={title}
            maxLength={UPLOAD_MAX_TITLE}
            autoComplete="off"
            onChange={(e) => {
              titleTyped.current = true
              setTitle(e.target.value)
            }}
          />
        )}
      </Field>
      <Field label="Description" optional>
        {(p) => (
          <Textarea
            {...p}
            value={description}
            rows={3}
            maxLength={UPLOAD_MAX_DESCRIPTION}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      <div
        className={
          pinnedLayout
            ? 'grid grid-cols-1 gap-3 min-[320px]:grid-cols-2'
            : 'grid gap-4 sm:grid-cols-2'
        }
      >
        <Field
          label="Who can watch"
          hint="Private: only you. Unlisted: anyone with the link. Public: everyone. It starts private."
          className="min-w-0"
        >
          {(p) => (
            <Select
              {...p}
              value={privacy}
              onChange={(e) => setPrivacy(e.target.value as YoutubePrivacy)}
            >
              {PRIVACY.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Tags" optional hint="Separate with commas." className="min-w-0">
          {(p) => (
            <Input
              {...p}
              value={tags}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setTags(e.target.value)}
            />
          )}
        </Field>
      </div>
      <Switch
        checked={shorts && !shortsNote}
        onChange={setShorts}
        disabled={shortsNote !== null}
        label="Send as a Short"
        description={
          shortsNote ??
          'For a tall or square clip of up to 3 minutes. Ferrocast adds #Shorts to the description so YouTube treats it as one.'
        }
      />
      <Switch
        checked={kids}
        onChange={setKids}
        label="Made for kids"
        description="YouTube asks this of every video. Turn it on only if the video is made for children."
      />
      {problem && !/title/i.test(problem) && (
        <p aria-live="polite" role="alert" className="text-[14px] font-semibold text-danger">
          {problem}
        </p>
      )}
      {job && (
        <ul aria-label="This upload">
          <JobRow
            job={job}
            plainKind={pinnedLayout}
            onCancel={(id) => void api.cancelJob(id).then(onStarted)}
          />
        </ul>
      )}
    </div>
  )

  const actionRow = (
    <div className={pinnedLayout ? 'cw-act-row' : 'flex flex-wrap items-center gap-3'}>
      <Button
        variant={pinnedLayout ? 'outline' : 'primary'}
        className={pinnedLayout ? 'cw-btn-q' : undefined}
        icon={
          <YoutubeLogo size={17} weight={pinnedLayout ? 'regular' : 'fill'} aria-hidden="true" />
        }
        busy={busy === 'upload' || sending}
        disabled={problem !== null}
        onClick={() => void go2()}
      >
        Send to YouTube
      </Button>
      <span className="flex items-center gap-1 text-[13.5px] text-text-3">
        One of {num(DAILY_UPLOADS)} uploads a day
        <InfoTip label="About YouTube's daily upload limit" above={pinnedLayout}>
          YouTube lets an app send about {num(DAILY_UPLOADS)} videos a day by default, apart from
          the allowance other requests share. It resets after midnight Pacific time.
        </InfoTip>
      </span>
    </div>
  )

  if (!pinnedLayout) {
    return (
      <div className="flex flex-col gap-4">
        {fields}
        {actionRow}
      </div>
    )
  }

  return (
    <>
      <div className="cw-pn">{fields}</div>
      <div className="cw-sd-act">{actionRow}</div>
    </>
  )
}
