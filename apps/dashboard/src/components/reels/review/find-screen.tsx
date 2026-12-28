// Before there are moments: the recording itself, one button, and the other recent ones. The
// picture stays put while finding runs, with the progress over it.

import { clipLength, type Clip, type ClipsApi } from '@ferrocast/api'
import { Button } from '@ferrocast/ui'
import { Thumb, useThumb } from '../../studio/clips/thumb'
import { recordingName } from './names'

const OTHERS = 4

function Picture({ api, clip }: { api: ClipsApi; clip: Clip }) {
  return <Thumb state={useThumb(api, clip)} />
}

const Blank = () => <Thumb state={{ status: 'none' }} />

export function FindScreen({
  clips,
  library,
  recordings,
  recording,
  length,
  progress,
  offline,
  problem,
  starting,
  onPick,
  onFind,
  onCancel,
}: {
  clips: ClipsApi
  library: Clip[]
  recordings: string[]
  recording: string
  length: number | null
  /** 0 to 1 while finding, else null. */
  progress: number | null
  offline: boolean
  problem: { message: string; hint: string | null } | null
  starting: boolean
  onPick: (id: string) => void
  onFind: () => void
  onCancel: () => void
}) {
  const clipOf = (id: string) => library.find((c) => c.id === id)
  const clip = clipOf(recording)
  const others = recordings.filter((r) => r !== recording).slice(0, OTHERS)
  const finding = progress !== null
  const pct = Math.round((progress ?? 0) * 100)
  return (
    <div className="rv-state">
      <div className="rv-source-card">
        <div className="rv-shot">
          {clip ? <Picture key={clip.id} api={clips} clip={clip} /> : <Blank />}
          {finding && (
            <div className="rv-finding">
              <p role="status">Finding moments</p>
              <div
                role="progressbar"
                aria-label="Finding moments"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="rv-bar"
              >
                <i style={{ transform: `scaleX(${pct / 100})` }} />
              </div>
            </div>
          )}
        </div>
        <h2>{recordingName(recording)}</h2>
        <p className="rv-length">{length === null ? '\u00a0' : clipLength(length)}</p>
        {problem && (
          <p role="alert" className="rv-problem">
            <strong>{problem.message}</strong> {problem.hint}
          </p>
        )}
        {offline && finding && (
          <p role="alert" className="rv-problem">
            Can’t reach Ferrocast. Make sure the app is running.
          </p>
        )}
        {finding ? (
          <Button variant="outline" className="rv-find" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button variant="primary" className="rv-find" busy={starting} onClick={onFind}>
            {problem ? 'Try again' : 'Find moments'}
          </Button>
        )}
      </div>
      {others.length > 0 && (
        <ul className="rv-others" aria-label="Other recordings">
          {others.map((id) => {
            const c = clipOf(id)
            return (
              <li key={id}>
                <button type="button" disabled={finding || starting} onClick={() => onPick(id)}>
                  {c ? <Picture api={clips} clip={c} /> : <Blank />}
                  <span>{recordingName(id)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
